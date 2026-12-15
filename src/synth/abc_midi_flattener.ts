//    abc_midi_flattener.js: Turn a linear series of events into a series of MIDI commands.

// We input a set of voices, but the notes are still complex. This pass changes the logical definitions
// of the grace notes, decorations, ties, triplets, rests, transpositions, keys, and accidentals into actual note durations.
// It also extracts guitar chords to a separate voice and resolves their rhythm.

import ChordTrack from './chord-track.ts';
import pitchesToPerc from './pitches-to-perc.ts';
import type { MidiGracePitch, MidiPitch, MidiDirectives, MidiParams, PercMapEntry, GraceNote, VoiceItemNote } from '../data/model.ts';
import type { SequenceElement, SequenceVoice, SequencePitch, SequenceDrumParams, SequenceNote, SequenceKey, SequenceMeter } from './abc_midi_sequencer.ts';
import type { NoteSource } from './note-source.ts';
import type { NoteMapItem } from './create-note-map.ts';

/** A note one of the audio tracks, for the MIDI file and for the synth. */
export interface AudioTrackNote {
	cmd: 'note';
	pitch: number;
	volume: number;
	start: number;
	duration: number;
	gap: number;
	instrument: number | undefined;
	cents?: number;
	style?: string;
	startChar?: number | undefined;
	endChar?: number | undefined;
	endType?: string;
}

export interface AudioTrackProgram {
	cmd: 'program';
	channel: number;
	instrument: number;
}

export interface AudioTrackText {
	cmd: 'text';
	type: string;
	text: string;
}

export type AudioTrackEvent = AudioTrackProgram | AudioTrackText | AudioTrackNote;

/** The events of one track, in order. */
export type AudioTrack = AudioTrackEvent[];

/** What the flattener produces: the tracks to play or to write as MIDI. */
export interface AudioTracks {
	tempo: number;
	instrument: number | undefined;
	tracks: AudioTrack[];
	totalDuration: number;
}

/** The options of the synth, the MIDI file and `setUpAudio`. */
export interface SynthOptions {
	/** Where to load the mp3 files of the notes from: `<soundFontUrl><instrument>-mp3/<note>.mp3`. */
	soundFontUrl?: string;
	/** Gives the sound of each note instead of `soundFontUrl`. */
	noteSource?: NoteSource;
	soundFontVolumeMultiplier?: number;
	programOffsets?: Record<string, number>;
	fadeLength?: number;
	sequenceCallback?: (sequence: NoteMapTrack[], context: unknown) => NoteMapTrack[] | undefined;
	callbackContext?: unknown;
	onEnded?: (context: unknown) => void;
	pan?: number[];
	voicesOff?: boolean | number[];
	drum?: string;
	drumBars?: number;
	drumIntro?: number;
	drumOff?: boolean;
	program?: number;
	midiTranspose?: number;
	channel?: number;
	qpm?: number;
	defaultQpm?: number;
	chordsOff?: boolean;
	detuneOctave?: number | string;
	swing?: number;
	bassprog?: number;
	bassvol?: number;
	chordprog?: number;
	chordvol?: number;
	gchord?: string;
}

type NoteMapTrack = NoteMapItem[];

interface DrumPatternEvent {
	len: number;
	pitch: number | null;
	velocity?: number;
}

interface DrumDefinition {
	on?: boolean;
	bars?: number | undefined;
	pattern?: DrumPatternEvent[];
}

interface NoteModifications {
	thisBreakBetweenNotes?: string;
	velocity?: number;
	noteModification?: string;
}

/** A grace note with its duration resolved. */
interface GracePitch {
	pitch: number;
	duration: number;
	cents?: number;
}

export interface Meter { num?: number | undefined; den?: number | string | undefined }

let flatten: (voices: SequenceVoice[], options?: SynthOptions, percmap?: Record<string, PercMapEntry>, midiOptions?: MidiDirectives) => AudioTracks;

(function() {
	"use strict";

	let barAccidentals: number[];
	let accidentals: number[];
	let transpose: number;
	let tracks: AudioTrack[];
	let startingTempo: number | undefined;
	let startingMeter: SequenceMeter | undefined;
	let tempoChangeFactor = 1;
	let instrument: number | undefined;
	let currentInstrument: number | undefined;
	// var channel;
	let currentTrack: AudioTrack;
	let currentTrackName: AudioTrackText | undefined;
	let lastEventTime: number;
	let chordTrack: ChordTrack;

	let meter: Meter = { num: 4, den: 4 };
	const drumInstrument = 128;
	let lastBarTime: number;
	let doBeatAccents = true;
	let stressBeat1 = 105;
	let stressBeatDown = 95;
	let stressBeatUp = 85;
	let volumesPerNotePitch: number[][] = [[stressBeat1, stressBeatDown, stressBeatUp]];
	let beatFraction = 0.25;
	let nextVolume: number | undefined;
	let nextVolumeDelta: number | undefined;
	let slurCount = 0;

	let drumTrack: AudioTrack;
	let drumDefinition: DrumDefinition = {};
	let drumBars: number;

	let pickupLength = 0;
	let percmap: Record<string, PercMapEntry> | undefined;

	// The gaps per beat. The first two are in seconds, the third is in fraction of a duration.
	const normalBreakBetweenNotes = 0; //0.000520833333325*1.5; // for articulation (matches muse score value)
	const slurredBreakBetweenNotes = -0.001; // make the slurred notes actually overlap
	const staccatoBreakBetweenNotes = 0.4; // some people say staccato is half duration, some say 3/4 so this splits it

	flatten = function(voices, options, percmap_, midiOptions): AudioTracks {
		if (!options) options = {};
		if (!midiOptions) midiOptions = {};
		barAccidentals = [];
		accidentals = [0,0,0,0,0,0,0];
		tracks = [];
		startingTempo = options.qpm;
		startingMeter = undefined;
		tempoChangeFactor = 1;
		instrument = undefined;
		currentInstrument = undefined;
		// channel = undefined;
		currentTrack = [];
		currentTrackName = undefined;
		lastEventTime = 0;
		percmap = percmap_;

		meter = { num: 4, den: 4 };

		doBeatAccents = true;
		stressBeat1 = 105;
		stressBeatDown = 95;
		stressBeatUp = 85;
		volumesPerNotePitch = [];
		beatFraction = 0.25;
		nextVolume = undefined;
		nextVolumeDelta = undefined;
		slurCount = 0;

		// For the drum/metronome track.
		drumTrack = [];
		drumDefinition = {};
		drumBars = 1;

		const firstVoice = voices[0];
		if (firstVoice && firstVoice.length > 0)
			pickupLength = (firstVoice[0] as SequenceElement).pickupLength as number;

		// For resolving chords.
		if (options.bassprog !== undefined && !midiOptions.bassprog)
			midiOptions.bassprog = [options.bassprog]
		if (options.bassvol !== undefined && !midiOptions.bassvol)
			midiOptions.bassvol = [options.bassvol]
		if (options.chordprog !== undefined && !midiOptions.chordprog)
			midiOptions.chordprog = [options.chordprog]
		if (options.chordvol !== undefined && !midiOptions.chordvol)
			midiOptions.chordvol = [options.chordvol]
		if (options.gchord !== undefined && !midiOptions.gchord)
			midiOptions.gchord = [options.gchord]
		chordTrack = new ChordTrack(voices.length, options.chordsOff, midiOptions, meter)

		// First adjust the input to resolve ties, set the starting time for each note, etc. That will make the rest of the logic easier
		preProcess(voices, options);

		for (let i = 0; i < voices.length; i++) {
			transpose = 0;
			chordTrack.setTranspose(transpose)
			const voice = voices[i] as SequenceVoice;
			// The instrument is set below, once the voice has been read, if it is still unset.
			currentTrack = [{ cmd: 'program', channel: i, instrument: instrument as number }];
			currentTrackName = undefined;
			lastBarTime = 0;
			chordTrack.setLastBarTime(0)
			let voiceOff = false;
			if (options.voicesOff === true)
				voiceOff = true;
			else if (options.voicesOff && (options.voicesOff).length && (options.voicesOff).indexOf(i) >= 0)
				voiceOff = true;
			for (let j = 0; j < voice.length; j++) {
				const element = voice[j] as SequenceElement;
				switch (element.el_type) {
					case "name":
						currentTrackName = {cmd: 'text', type: "name", text: element.trackName };
						break;
					case "note":
						writeNote(element, voiceOff);
						break;
					case "key":
						accidentals = setKeySignature(element);
						break;
					case "meter":
						if (!startingMeter)
							startingMeter = element;
						meter = element;
						chordTrack.setMeter(meter)
						beatFraction = getBeatFraction(meter);
						alignDrumToMeter();
						break;
					case "tempo":
						if (!startingTempo)
							startingTempo = element.qpm;
						else
							tempoChangeFactor = element.qpm ? startingTempo / element.qpm : 1;
						chordTrack.setTempoChangeFactor(tempoChangeFactor)
						break;
					case "transpose":
						transpose = element.transpose;
						chordTrack.setTranspose(transpose)
						break;
					case "bar":
						chordTrack.barEnd(element)

						barAccidentals = [];
						if (i === 0) // Only write the drum part on the first voice so that it is not duplicated.
							writeDrum(voices.length+1);
							chordTrack.setRhythmHead(false) // decide whether there are rhythm heads each measure.
						lastBarTime = timeToRealTime(element.time as number);
						chordTrack.setLastBarTime(lastBarTime)
						break;
					case "bagpipes":
						// Nothing to do: the flattener plays bagpipe tunes like any other.
						break;
					case "instrument": {
						if (instrument === undefined)
							instrument = element.program;
						currentInstrument = element.program;
						const lastEvent = currentTrack[currentTrack.length-1];
						if (lastEvent && lastEvent.cmd === 'program')
							lastEvent.instrument = element.program;
						else {
							let ii;
							for (ii = currentTrack.length-1; ii >= 0 && (currentTrack[ii] as AudioTrackEvent).cmd !== 'program'; ii--)
								;
							if (ii < 0 || (currentTrack[ii] as AudioTrackProgram).instrument !== element.program)
								currentTrack.push({cmd: 'program', channel: 0, instrument: element.program});
						}
						break;
					}
					case "channel":
						setChannel(element.channel);
						break;
					case "drum":
						drumDefinition = normalizeDrumDefinition(element.params);
						alignDrumToMeter();
						break;
					case "gchordOn":
						chordTrack.gChordOn(element)
						break;
					case "beat":
						stressBeat1 = element.beats[0] as number;
						stressBeatDown = element.beats[1] as number;
						stressBeatUp = element.beats[2] as number;
						if (!element.volumesPerNotePitch)
							volumesPerNotePitch = []
						else
							volumesPerNotePitch = element.volumesPerNotePitch;
						// TODO-PER: also use the last parameter - which changes which beats are strong.
						break;
					case "vol":
						nextVolume = element.volume;
						break;
					case "volinc":
						nextVolumeDelta = element.volume;
						break;
					case "beataccents":
						doBeatAccents = element.value;
						break;
					case "gchord":
					case "bassprog":
					case "chordprog":
					case "bassvol":
					case "chordvol":
					case "gchordbars":
						chordTrack.paramChange(element)
						break
					default:
						// This should never happen
						console.log("MIDI creation. Unknown el_type: " + (element as SequenceElement).el_type + "\n");
						break;
				}
			}
			const firstEvent = currentTrack[0] as AudioTrackProgram;
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- see where the track is created
			if (firstEvent.instrument === undefined)
				firstEvent.instrument = instrument ? instrument : 0;
			if (currentTrackName)
				currentTrack.unshift(currentTrackName);
			tracks.push(currentTrack);
			chordTrack.finish()
		}
		// See if any notes are octaves played at the same time. If so, raise the pitch of the higher one.
		if (options.detuneOctave)
			findOctaves(tracks, parseInt(options.detuneOctave as string, 10));

		chordTrack.addTrack(tracks)
		if (drumTrack.length > 0)
			tracks.push(drumTrack);

		return { tempo: startingTempo as number, instrument: instrument, tracks: tracks, totalDuration: lastEventTime };
	};

	function setChannel(channel: number) {
		for (let i = currentTrack.length-1; i>=0; i--) {
			const event = currentTrack[i] as AudioTrackEvent;
			if (event.cmd === "program") {
				event.channel = channel;
				return;
			}
		}
	}

	function timeToRealTime(time: number): number {
		return time/1000000;
	}

	function durationRounded(duration: number): number {
		return Math.round(duration*tempoChangeFactor*1000000)/1000000;
	}

	function preProcess(voices: SequenceVoice[], options: SynthOptions) {
		for (let i = 0; i < voices.length; i++) {
			const voice = voices[i] as SequenceVoice;
			// Where the pitch that starts a tie is: the element and the pitch in it.
			const ties: Record<number, {el: number, pitch: number}> = {};
			let startingTempo = options.qpm;
			let timeCounter = 0;
			let tempoMultiplier = 1;
			// The pitch at a position found through the ties. It is there because the tie recorded it.
			const tiedPitch = function(tie: {el: number, pitch: number}): SequencePitch {
				return ((voice[tie.el] as SequenceNote).pitches as Array<SequencePitch | null>)[tie.pitch] as SequencePitch;
			};
			for (let j = 0; j < voice.length; j++) {
				const element = voice[j] as SequenceElement;

				if (element.el_type === 'tempo') {
					if (!startingTempo)
						startingTempo = element.qpm;
					else
						tempoMultiplier = element.qpm ? startingTempo / element.qpm : 1;
					continue;
				}

				// For convenience, put the current time in each event so that it doesn't have to be calculated in the complicated stuff that follows.
				element.time = timeCounter;
				const thisDuration = element.el_type === 'note' && element.duration ? element.duration : 0;
				timeCounter += Math.round(thisDuration*tempoMultiplier*1000000); // To compensate for JS rounding problems, do all intermediate calcs on integers.

				// If there are pitches then put the duration in the pitch object and if there are ties then change the duration of the first note in the tie.
				if (element.el_type === 'note' && element.pitches) {
					for (let k = 0; k < element.pitches.length; k++) {
						const pitch = element.pitches[k];
						if (pitch) {
							pitch.duration = element.duration as number;
							if (pitch.startTie) {
								//console.log(element)
								const started = ties[pitch.pitch];
								if (started === undefined) // We might have three notes tied together - if so just add this duration.
									ties[pitch.pitch] = {el: j, pitch: k};
								else {
									tiedPitch(started).duration = (tiedPitch(started).duration as number) + pitch.duration;
									element.pitches[k] = null;
								}
								//console.log(">>> START", JSON.stringify(ties));
							} else if (pitch.endTie) {
								//console.log(element)
								const tie = ties[pitch.pitch];
								//console.log(">>> END", pitch.pitch, tie, JSON.stringify(ties));
								if (tie) {
									const dur = pitch.duration;
									delete tiedPitch(tie).startTie;
									tiedPitch(tie).duration = (tiedPitch(tie).duration as number) + dur;
									element.pitches[k] = null;
									// eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- ties is keyed by pitch
									delete ties[pitch.pitch];
								} else {
									delete pitch.endTie;
								}
							}
						}
					}
					delete element.duration;
				}
			}
			for (const key in ties) {
				if (Object.hasOwn(ties, key)) {
					const item = ties[key] as {el: number, pitch: number};
					delete tiedPitch(item).startTie;
				}
			}
			// voices[0].forEach(v => delete v.elem)
			// voices[1].forEach(v => delete v.elem)
			// console.log(JSON.stringify(voices))
		}
	}

	function getBeatFraction(meter: Meter): number {
		switch (parseInt(meter.den as string,10)) {
			case 2: return 0.5;
			case 4: return 0.25;
			case 8:
				if ((meter.num as number) % 3 === 0)
					return 0.375;
				else
					return 0.125;
			case 16: return 0.125;
		}
		return 0.25;
	}

	function calcBeat(measureStart: number, beatLength: number, currTime: number): number {
		const distanceFromStart = currTime - measureStart;
		return distanceFromStart / beatLength;
	}

	function processVolume(beat: number, voiceOff: boolean, pitchIndexOfNote?: number): number {
		if (voiceOff)
			return 0;
		let pitchStressBeat1 = stressBeat1;
		let pitchStressBeatDown = stressBeatDown;
		let pitchStressBeatUp = stressBeatUp;
		if(pitchIndexOfNote !== undefined && volumesPerNotePitch.length >= pitchIndexOfNote+1){
			const perPitch = volumesPerNotePitch[pitchIndexOfNote] as number[];
			pitchStressBeat1 = perPitch[0] as number;
			pitchStressBeatDown = perPitch[1] as number;
			pitchStressBeatUp = perPitch[2] as number;
		}
		let volume: number;
    	// MAE 21 Jun 2024 - This previously wasn't allowing zero volume to be applied
		if (nextVolume !== undefined) {
			volume = nextVolume;
			nextVolume = undefined;
		} else if (!doBeatAccents) {
			volume = pitchStressBeatDown;
		} else if (pickupLength > beat) {
			volume = pitchStressBeatUp;
		} else {
			//var barLength = meter.num / meter.den;
			const barBeat = calcBeat(lastBarTime, getBeatFraction(meter), beat);
			if (barBeat === 0)
				volume = pitchStressBeat1;
			else if (parseInt(barBeat as unknown as string,10) === barBeat)
				volume = pitchStressBeatDown;
			else
				volume = pitchStressBeatUp;
		}
		if (nextVolumeDelta) {
			volume += nextVolumeDelta;
			nextVolumeDelta = undefined;
		}
		if (volume < 0)
			volume = 0;
		if (volume > 127)
			volume = 127;
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; voiceOff has returned above
		return voiceOff ? 0 : volume;
	}


	function findNoteModifications(elem: SequenceNote, velocity: number): NoteModifications {
		const ret: NoteModifications = { };
		if (elem.decoration) {
			for (let d = 0; d < elem.decoration.length; d++) {
				if (elem.decoration[d] === 'staccato')
					ret.thisBreakBetweenNotes = 'staccato';
				else if (elem.decoration[d] === 'tenuto')
					ret.thisBreakBetweenNotes = 'tenuto';
				else if (elem.decoration[d] === 'accent')
					ret.velocity = Math.min(127, velocity * 1.5);
				else if (elem.decoration[d] === 'trill')
					ret.noteModification = "trill";
				else if (elem.decoration[d] === 'lowermordent')
					ret.noteModification = "lowermordent";
				else if (elem.decoration[d] === 'uppermordent')
					ret.noteModification = "pralltriller";
				else if (elem.decoration[d] === 'mordent')
					ret.noteModification = "mordent";
				else if (elem.decoration[d] === 'turn')
					ret.noteModification = "turn";
				else if (elem.decoration[d] === 'roll')
					ret.noteModification = "roll";
				else if (elem.decoration[d] === 'pralltriller')
					ret.noteModification = "pralltriller";
				else if (elem.decoration[d] === 'trillh') 
					ret.noteModification = "trillh";
			}
		}
		return ret;
	}

	function doModifiedNotes(noteModification: string, p: AudioTrackNote) {
		let start = p.start;
		let note: number;
		let runningDuration = p.duration;
		let shortestNote = durationRounded(1.0 / 32);

		switch (noteModification) {
			case "trill":
				note = 2;
				while (runningDuration > 0) {
					currentTrack.push({ cmd: 'note', pitch: p.pitch+note, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
					note = (note === 2) ? 0 : 2;
					runningDuration -= shortestNote;
					start += shortestNote;
				}
				break;
		      case "trillh":
			        note = 1;
			        while (runningDuration > 0) {
			          currentTrack.push({
			            cmd: 'note',
			            pitch: p.pitch + note,
			            volume: p.volume,
			            start: start,
			            duration: shortestNote,
			            gap: 0,
			            instrument: currentInstrument,
			            style: 'decoration'
			          });
			          note = note === 1 ? 0 : 1;
			          runningDuration -= shortestNote;
			          start += shortestNote;
			        }
			        break;
			case "pralltriller":
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				runningDuration -= shortestNote;
				start += shortestNote;
				currentTrack.push({ cmd: 'note', pitch: p.pitch+2, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				runningDuration -= shortestNote;
				start += shortestNote;
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start, duration: runningDuration, gap: 0, instrument: currentInstrument });
				break;
			case "mordent":
			case "lowermordent":
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				runningDuration -= shortestNote;
				start += shortestNote;
				currentTrack.push({ cmd: 'note', pitch: p.pitch-2, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				runningDuration -= shortestNote;
				start += shortestNote;
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start, duration: runningDuration, gap: 0, instrument: currentInstrument });
				break;
			case "turn":
				shortestNote = p.duration / 4;
				currentTrack.push({ cmd: 'note', pitch: p.pitch+2, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start+shortestNote, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				currentTrack.push({ cmd: 'note', pitch: p.pitch-1, volume: p.volume, start: start+shortestNote*2, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start+shortestNote*3, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
				break;
			case "roll":
				while (runningDuration > 0) {
					currentTrack.push({ cmd: 'note', pitch: p.pitch, volume: p.volume, start: start, duration: shortestNote, gap: 0, instrument: currentInstrument, style: 'decoration' });
					runningDuration -= shortestNote*2;
					start += shortestNote*2;
				}
				break;
		}
	}

	function writeNote(elem: SequenceNote, voiceOff: boolean) {
		//
		// Create a series of note events to append to the current track.
		// The output event is one of: { pitchStart: pitch_in_abc_units, volume: from_1_to_64 }
		// { pitchStop: pitch_in_abc_units }
		// { moveTime: duration_in_abc_units }
		// If there are guitar chords, then they are put in a separate track, but they have the same format.
		//

		//var trackStartingIndex = currentTrack.length;

		let velocity = processVolume(timeToRealTime(elem.time as number), voiceOff);
		chordTrack.processChord(elem)

		// if there are grace notes, then also play them.
		// I'm not sure there is an exact rule for the length of the notes. My rule, unless I find
		// a better one is: the grace notes cannot take more than 1/2 of the main note's value.
		// A grace note (of 1/8 note duration) takes 1/8 of the main note's value.
		let graces: GracePitch[];
		if (elem.gracenotes && elem.pitches && elem.pitches.length > 0 && elem.pitches[0]) {
			graces = processGraceNotes(elem.gracenotes, elem.pitches[0].duration as number);
			if (elem.elem)
				elem.elem.midiGraceNotePitches = writeGraceNotes(graces, timeToRealTime(elem.time as number), velocity*2/3, currentInstrument); // make the graces a little quieter.
		}

		// The beat fraction is the note that gets a beat (.25 is a quarter note)
		// The tempo is in minutes and we want to get to milliseconds.
		// If the element is inside a repeat, there may be more than one value. If there is one value,
		// then just store that as a number. If there are more than one value, then change that to
		// an array and return all of them.
		if (elem.elem) {
			const rt = timeToRealTime(elem.time as number);
			const ms = rt / beatFraction / (startingTempo as number) * 60 * 1000;
			const noteElem = elem.elem;
			if (noteElem.currentTrackMilliseconds === undefined) {
				noteElem.currentTrackMilliseconds = ms;
				noteElem.currentTrackWholeNotes = rt;
			} else {
				// An array when the note is played more than once.
				if (typeof noteElem.currentTrackMilliseconds === 'number') {
					if (noteElem.currentTrackMilliseconds !== ms) {
						noteElem.currentTrackMilliseconds = [noteElem.currentTrackMilliseconds, ms];
						noteElem.currentTrackWholeNotes = [noteElem.currentTrackWholeNotes as number, rt];
					}
				} else {
					// There can be duplicates if there are multiple voices
					let found = false;
					for (let j = 0; j < noteElem.currentTrackMilliseconds.length; j++) {
						if (noteElem.currentTrackMilliseconds[j] === ms)
							found = true;
					}
					if (!found) {
						noteElem.currentTrackMilliseconds.push(ms);
						(noteElem.currentTrackWholeNotes as number[]).push(rt);
					}
				}
			}
		}
		//var tieAdjustment = 0;
		if (elem.pitches) {
			let thisBreakBetweenNotes = '';
			const ret = findNoteModifications(elem, velocity);
			if (ret.thisBreakBetweenNotes)
				thisBreakBetweenNotes = ret.thisBreakBetweenNotes;
			if (ret.velocity)
				velocity = ret.velocity;

			// TODO-PER: Can also make a different sound on style=x and style=harmonic
			let ePitches: Array<SequencePitch | null> = elem.pitches;
			if (elem.style === "rhythm") {
				ePitches = chordTrack.setRhythmHead(true, elem)
			}

			if (elem.elem)
				elem.elem.midiPitches = [];
			const midiPitches = elem.elem ? elem.elem.midiPitches : undefined;
			for (let i=0; i<ePitches.length; i++) {
				//here we can set the volume for each note in a chord, if specified
				let pitchVelocity = velocity;
				if(!ret.velocity && Array.isArray(elem.decoration) && elem.decoration.length > i){
					pitchVelocity = processVolume(timeToRealTime(elem.time as number), voiceOff, i)
				}
				const note = ePitches[i];
				if (!note)
					continue;
				if (note.startSlur)
					slurCount += note.startSlur.length;
				if (note.endSlur)
					slurCount -= note.endSlur.length;
				let actualPitch = note.actualPitch ? note.actualPitch : adjustPitch(note);
				if (currentInstrument === drumInstrument && percmap) {
					const name = pitchesToPerc(note)
					if (name && percmap[name])
						actualPitch = (percmap[name]).sound;
				}
				// The gap is set below, before the note is added to the track.
				let p = { cmd: 'note', pitch: actualPitch, volume: pitchVelocity, start: timeToRealTime(elem.time as number), duration: durationRounded(note.duration as number), instrument: currentInstrument, startChar: (elem.elem as VoiceItemNote).startChar, endChar: (elem.elem as VoiceItemNote).endChar} as AudioTrackNote;
				p = adjustForMicroTone(p);
				if (elem.gracenotes) {
					p.duration = p.duration / 2;
					p.start = p.start + p.duration;
				}
				// The same object goes in the track and in the note. The note's `instrument` is a number there, so the type is narrowed.
				if (midiPitches)
					midiPitches.push(p as MidiPitch);
				if (ret.noteModification) {
					doModifiedNotes(ret.noteModification, p);
				} else {
					if (slurCount > 0)
						p.endType = 'tenuto';
					else if (thisBreakBetweenNotes)
						p.endType = thisBreakBetweenNotes;

					switch (p.endType) {
						case "tenuto":
							p.gap = slurredBreakBetweenNotes;
							break;
						case "staccato": {
							const d = p.duration * staccatoBreakBetweenNotes;
							p.gap = (startingTempo as number) / 60 * d;
							break;
						}
						default:
							p.gap = normalBreakBetweenNotes;
							break;
					}
					currentTrack.push(p);
				}
			}
		}
		const realDur = getRealDuration(elem);
		lastEventTime = Math.max(lastEventTime, timeToRealTime(elem.time as number)+durationRounded(realDur));
	}
	function getRealDuration(elem: SequenceNote): number {
		if (elem.pitches && elem.pitches.length > 0 && elem.pitches[0])
			return elem.pitches[0].duration as number;
		if (elem.elem)
			return elem.elem.duration;
		return elem.duration as number;
	}

	const scale = [0,2,4,5,7,9,11];
	function adjustPitch(note: SequencePitch | GraceNote): number {
		if (note.midipitch !== undefined)
			return note.midipitch; // The pitch might already be known, for instance if there is a drummap.
		const pitch = note.pitch;
		if (note.accidental) {
			switch(note.accidental) { // change that pitch (not other octaves) for the rest of the bar
				case "sharp":
					barAccidentals[pitch]=1; break;
				case "flat":
					barAccidentals[pitch]=-1; break;
				case "natural":
					barAccidentals[pitch]=0; break;
				case "dblsharp":
					barAccidentals[pitch]=2; break;
				case "dblflat":
					barAccidentals[pitch]=-2; break;
				case "quartersharp":
					barAccidentals[pitch]=0.25; break;
				case "quarterflat":
					barAccidentals[pitch]=-0.25; break;
			}
		}

		let actualPitch = extractOctave(pitch) *12 + (scale[extractNote(pitch)] as number) + 60;

		if ( barAccidentals[pitch]!==undefined) {
			// An accidental is always taken at face value and supersedes the key signature.
			actualPitch += barAccidentals[pitch];
		} else { // use normal accidentals
			actualPitch +=  accidentals[extractNote(pitch)] as number;
		}
		actualPitch += transpose;
		return actualPitch;
	}

	function setKeySignature(elem: SequenceKey): number[] {
		const accidentals = [0,0,0,0,0,0,0];
		if (!elem.accidentals) return accidentals;
		for (let i = 0; i < elem.accidentals.length; i++) {
			const acc = elem.accidentals[i] as NonNullable<SequenceKey['accidentals']>[number];
			let d: number;
			switch (acc.acc) {
				case "flat": d = -1; break;
				case "quarterflat": d = -0.25; break;
				case "sharp": d = 1; break;
				case "quartersharp": d = 0.25; break;
				default: d = 0; break;
			}

			const lowercase = acc.note.toLowerCase();
			const note = extractNote(lowercase.charCodeAt(0)-'c'.charCodeAt(0));
			accidentals[note] = (accidentals[note] as number) + d;
		}
		return accidentals;
	}

	function processGraceNotes(graces: GraceNote[], companionDuration: number): GracePitch[] {
		// Grace notes take up half of the note value. So if there are many of them they are all real short.
		let graceDuration = 0;
		const ret: GracePitch[] = [];
		let grace: GraceNote;
		for (let g = 0; g < graces.length; g++) {
			grace = graces[g] as GraceNote;
			graceDuration += grace.duration;
		}
		const multiplier = companionDuration/2 / graceDuration;

		for (let g = 0; g < graces.length; g++) {
			grace = graces[g] as GraceNote;
			let actualPitch = adjustPitch(grace);
			if (currentInstrument === drumInstrument && percmap) {
				const name = pitchesToPerc(grace)
				if (name && percmap[name])
					actualPitch = (percmap[name]).sound;
			}
			let pitch: GracePitch = { pitch: actualPitch, duration: grace.duration*multiplier };
			pitch = adjustForMicroTone(pitch);
			ret.push(pitch);
		}
		return ret;
	}

	function writeGraceNotes(graces: GracePitch[], start: number, velocity: number, currentInstrument: number | undefined): MidiGracePitch[] {
		const midiGrace: MidiGracePitch[] = [];
		velocity = Math.round(velocity)
		for (let g = 0; g < graces.length; g++) {
			const gp = graces[g] as GracePitch;
			currentTrack.push({cmd: 'note', pitch: gp.pitch, volume: velocity, start: start, duration: gp.duration, gap: 0, instrument:currentInstrument, style: 'grace'});
			midiGrace.push({
				pitch: gp.pitch,
				durationInMeasures: gp.duration,
				volume: velocity,
				// The grace notes are written to the audio tracks with the same instrument, which can be unset in a tune without one.
				instrument: currentInstrument as number
			});
			start += gp.duration;
		}
		return midiGrace;
	}

	function adjustForMicroTone<T extends {pitch: number, cents?: number}>(description: T): T {
		// if the pitch is not a whole number then make it a whole number and add a tuning factor
		const pitch = ''+description.pitch;
		if (pitch.indexOf(".75") >= 0) {
			description.pitch = Math.round(description.pitch);
			description.cents = -50;
		} else if (pitch.indexOf(".25") >= 0) {
			description.pitch = Math.round(description.pitch);
			description.cents = 50;
		}

		return description;
	}

	function extractOctave(pitch: number): number {
		return Math.floor(pitch/7);
	}

	function extractNote(pitch: number): number {
		pitch = pitch%7;
		if (pitch<0) pitch+=7;
		return pitch;
	}


	function normalizeDrumDefinition(params: SequenceDrumParams): DrumDefinition {
		// Be very strict with the drum definition. If anything is not perfect,
		// just turn the drums off.
		// Perhaps all of this logic belongs in the parser instead.
		if (params.pattern.length === 0 || params.on === false)
			return { on: false };

		const pattern = params.pattern as MidiParams;
		const str = pattern[0] as string;
		const events: string[] = [];
		let event = "";
		let totalPlay = 0;
		for (let i = 0; i < str.length; i++) {
			if (str[i] === 'd')
				totalPlay++;
			if (str[i] === 'd' || str[i] === 'z') {
				if (event.length !== 0) {
					events.push(event);
					event = str[i] as string;
				} else
					event = event + str[i];
			} else {
				if (event.length === 0) {
					// there was an error: the string should have started with d or z
					return {on: false};
				}
				event = event + str[i];
			}
		}

		if (event.length !== 0)
			events.push(event);

		// Now the events array should have one item per event.
		// There should be two more params for each event: the volume and the pitch.
		if (pattern.length !== totalPlay*2 + 1)
			return { on: false };

		const ret: DrumDefinition & {pattern: DrumPatternEvent[]} = { on: true, bars: params.bars, pattern: []};
		const beatLength = getBeatFraction(meter);
		let playCount = 0;
		for (let j = 0; j < events.length; j++) {
			event = events[j] as string;
			let len = 1;
			let div = false;
			let num = 0;
			for (let k = 1; k < event.length; k++) {
				switch(event[k]) {
					case "/":
						if (num !== 0)
							len *= num;
						num = 0;
						div = true;
						break;
					case "1":
					case "2":
					case "3":
					case "4":
					case "5":
					case "6":
					case "7":
					case "8":
					case "9":
						// Upstream adds the digit as a string: see UPSTREAM-BUGS.md.
						num = (num*10 + (event[k] as string)) as unknown as number;
						break;
					default:
						return { on: false };
				}
			}
			if (div) {
				if (num === 0) num = 2; // a slash by itself is interpreted as "/2"
				len /= num;
			} else if (num)
				len *= num;
			if (event[0] === 'd') {
				ret.pattern.push({ len: len * beatLength, pitch: pattern[1 + playCount] as number, velocity: pattern[1 + playCount + totalPlay] as number});
				playCount++;
			} else
				ret.pattern.push({ len: len * beatLength, pitch: null});
		}
		drumBars = params.bars ? params.bars : 1;
		return ret;
	}

	function alignDrumToMeter() {
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream
		if (!drumDefinition ||!drumDefinition.pattern) {
			return;
		}
		const ret = drumDefinition as DrumDefinition & {pattern: DrumPatternEvent[]};
		// Now normalize the pattern to cover the correct number of measures. The note lengths passed are relative to each other and need to be scaled to fit a measure.
		let totalTime = 0;
		const measuresPerBeat = (meter.num as number)/(meter.den as number);
		for (let ii = 0; ii < ret.pattern.length; ii++)
			totalTime += (ret.pattern[ii] as DrumPatternEvent).len;
		const factor = totalTime /  drumBars / measuresPerBeat;
		for (let ii = 0; ii < ret.pattern.length; ii++)
			(ret.pattern[ii] as DrumPatternEvent).len = (ret.pattern[ii] as DrumPatternEvent).len / factor;
		drumDefinition = ret;
	}

	function writeDrum(channel: number) {
		if (drumTrack.length === 0 && !drumDefinition.on)
			return;

		const measureLen = (meter.num as number)/(meter.den as number);
		if (drumTrack.length === 0) {
			if (lastEventTime < measureLen)
				return; // This is true if there are pickup notes. The drum doesn't start until the first full measure.
			drumTrack.push({cmd: 'program', channel: channel, instrument: drumInstrument});
		}

		if (!drumDefinition.on) {
			// this is the case where there has been a drum track, but it was specifically turned off.
			return;
		}
		let start = lastBarTime;
		// A drum definition that is on has a pattern.
		const drumPattern = drumDefinition.pattern as DrumPatternEvent[];
		for (let i = 0; i < drumPattern.length; i++) {
			const drumEvent = drumPattern[i] as DrumPatternEvent;
			const len = durationRounded(drumEvent.len);
			if (drumEvent.pitch) {
				drumTrack.push({
					cmd: 'note',
					pitch: drumEvent.pitch,
					volume: drumEvent.velocity as number,
					start: start,
					duration: len,
					gap: 0,
					instrument: drumInstrument});
			}
			start += len;
		}
	}

	function findOctaves(tracks: AudioTrack[], detuneCents: number) {
		const timing: Record<number, Array<{track: number, event: number, pitch: number}>> = {};
		for (let i = 0; i < tracks.length; i++) {
			const track = tracks[i] as AudioTrack;
			for (let j = 0; j < track.length; j++) {
				const note = track[j] as AudioTrackEvent;
				if (note.cmd === "note") {
					let atStart = timing[note.start];
					if (atStart === undefined) {
						atStart = [];
						timing[note.start] = atStart;
					}
					atStart.push({track: i, event: j, pitch: note.pitch});
				}
			}
		}
		const keys = Object.keys(timing);
		for (let i = 0; i < keys.length; i++) {
			let arr = timing[keys[i] as unknown as number] as Array<{track: number, event: number, pitch: number}>;
			if (arr.length > 1) {
				arr = arr.sort(function(a,b) {
					return a.pitch - b.pitch;
				});
				const topEvent = arr[arr.length-1] as {track: number, event: number, pitch: number};
				const topNote = topEvent.pitch % 12;
				let found = false;
				for (let j = 0; !found && j < arr.length-1; j++) {
					if ((arr[j] as {pitch: number}).pitch % 12 === topNote)
						found = true;
				}
				if (found) {
					const event = (tracks[topEvent.track] as AudioTrack)[topEvent.event] as AudioTrackNote;
					if (!event.cents)
						event.cents = 0;
					event.cents += detuneCents;
				}
			}
		}
	}
})();

export default flatten;
