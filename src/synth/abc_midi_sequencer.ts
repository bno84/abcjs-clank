//    abc_midi_sequencer.js: Turn parsed abc into a linear series of events.

import parseCommon from '../parse/abc_common.ts';
import Repeats from './repeats.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { SynthOptions } from './abc_midi_flattener.ts';
import type { VoiceItem, VoiceItemBar, ChordSymbol, GraceNote, KeyAccidentalPlacement, KeySignature, Meter, MeterValue, MidiParams, NotePitch, NoteRest, Staff, TempoProperties, TuneLine, Voice, VoiceItemNote } from '../data/model.ts';

/** A pitch of a note in the sequence. The flattener adds `duration` and `actualPitch`. */
export interface SequencePitch extends NotePitch {
	duration?: number;
	actualPitch?: number;
}

/** The parameters of a drum event: the pattern, the volumes and pitches that follow it, and the bar count. */
export interface SequenceDrumParams {
	pattern: string | MidiParams;
	bars?: number;
	on?: boolean;
	intro?: number;
}

/** What every event may carry. */
interface SequenceElementBase {
	/** Set by the flattener's pre-process: the time of the event, in millionths of a whole note. */
	time?: number;
	/** Position in whole notes, to match tempo changes. */
	timing?: number;
	/** On the first event of the first voice. */
	pickupLength?: number;
	/** Set on the events of a bar that has a rhythm head. */
	noChordVoice?: boolean;
}

export interface SequenceName extends SequenceElementBase { el_type: 'name'; trackName: string }

export interface SequenceNote extends SequenceElementBase {
	el_type: 'note';
	/** The note in the tune. Missing for the rests that the drum intro adds. */
	elem?: VoiceItemNote;
	/** In whole notes. The flattener moves it into the pitches. */
	duration?: number;
	style?: string;
	rest?: NoteRest;
	decoration?: string[];
	/** A null entry is a pitch that is tied into an earlier note. */
	pitches?: Array<SequencePitch | null>;
	gracenotes?: GraceNote[];
	chord?: ChordSymbol[];
}

export interface SequenceKey extends SequenceElementBase {
	el_type: 'key';
	accidentals?: Array<Pick<KeyAccidentalPlacement, 'acc' | 'note'>>;
}

/** Without `num` and `den` when the meter is not one that is supported. */
export interface SequenceMeter extends SequenceElementBase { el_type: 'meter'; num?: number; den?: string | number }
export interface SequenceTempo extends SequenceElementBase { el_type: 'tempo'; qpm: number }
export interface SequenceTranspose extends SequenceElementBase { el_type: 'transpose'; transpose: number }
export interface SequenceBar extends SequenceElementBase { el_type: 'bar' }
export interface SequenceBagpipes extends SequenceElementBase { el_type: 'bagpipes' }
export interface SequenceInstrument extends SequenceElementBase { el_type: 'instrument'; program: number }
export interface SequenceChannel extends SequenceElementBase { el_type: 'channel'; channel: number }
export interface SequenceDrum extends SequenceElementBase { el_type: 'drum'; params: SequenceDrumParams }
export interface SequenceGChordOn extends SequenceElementBase { el_type: 'gchordOn'; tacet: boolean }
export interface SequenceBeat extends SequenceElementBase {
	el_type: 'beat';
	/** The volumes of the first beat, the other strong beats and the weak beats. */
	beats: number[];
	volumesPerNotePitch?: number[][];
}
export interface SequenceVolume extends SequenceElementBase { el_type: 'vol' | 'volinc'; volume: number }
export interface SequenceBeatAccents extends SequenceElementBase { el_type: 'beataccents'; value: boolean }
export interface SequenceParam extends SequenceElementBase {
	el_type: 'gchord' | 'bassvol' | 'chordvol' | 'gchordbars' | 'swing';
	param: string | number | null | undefined;
}
export interface SequenceProgram extends SequenceElementBase {
	el_type: 'bassprog' | 'chordprog';
	value: string | number | null | undefined;
	octaveShift: string | number | null | undefined;
}

/**
 * One event of a voice, as the sequencer produces it and the flattener reads
 * it.
 */
export type SequenceElement = SequenceName | SequenceNote | SequenceKey | SequenceMeter | SequenceTempo |
	SequenceTranspose | SequenceBar | SequenceBagpipes | SequenceInstrument | SequenceChannel | SequenceDrum |
	SequenceGChordOn | SequenceBeat | SequenceVolume | SequenceBeatAccents | SequenceParam | SequenceProgram;

/** A voice: its events in order, with the repeats written out. */
export type SequenceVoice = SequenceElement[];

let sequence: (abctune: TuneObject, options?: SynthOptions) => SequenceVoice[];

(function() {
	"use strict";

	let measureLength = 1; // This should be set by the meter, but just in case that is missing, we'll take a guess.
	// The abc is provided to us line by line. It might have repeats in it. We want to rearrange the elements to
	// be an array of voices with all the repeats embedded, and no lines. Then it is trivial to go through the events
	// one at a time and turn it into midi.

	const PERCUSSION_PROGRAM = 128;

	sequence = function(abctune, options) {
		// Global options
		options = options || {};
		let qpm: number;
		let program = options.program || 0;	// The program if there isn't a program specified.
		let transpose = options.midiTranspose || 0;
		// If the tune has a visual transpose then that needs to be subtracted out because we are getting the visual object.
		if (abctune.visualTranspose)
			transpose -= abctune.visualTranspose;
		let channel = options.channel || 0;
		let channelExplicitlySet = false;
		// The pattern is a string from the options and a list of parameters from a directive.
		let drumPattern: string | MidiParams = options.drum || "";
		let drumBars = options.drumBars || 1;
		let drumIntro = options.drumIntro || 0;
		let drumOn = drumPattern !== "";
		let drumOffAfterIntro = !!options.drumOff
		const style: Array<string | undefined> = []; // The note head style for each voice.
		const crescendoSize = 50; // how much to increase or decrease volume when crescendo/diminuendo is encountered.

		// All of the above overrides need to be integers
		program = parseInt(String(program), 10);
		transpose = parseInt(String(transpose), 10);
		channel = parseInt(String(channel), 10);
		if (channel === 10)
			program = PERCUSSION_PROGRAM;
		drumPattern = (drumPattern).split(" ");
		drumBars = parseInt(String(drumBars), 10);
		drumIntro = parseInt(String(drumIntro), 10);

		const bagpipes = abctune.formatting.bagpipes; // If it is bagpipes, then the gracenotes are played on top of the main note.
		if (bagpipes)
			program = 71;

		// %%MIDI fermatafixed
		// %%MIDI fermataproportional
		// %%MIDI deltaloudness n
		// %%MIDI gracedivider b
		// %%MIDI ratio n m
		// %%MIDI beat a b c n
		// %%MIDI grace a/b
		// %%MIDI trim x/y

		// %MIDI gchordon
		// %MIDI gchordoff
		// %%MIDI bassprog 45
		// %%MIDI chordprog 24
		// %%MIDI chordname name n1 n2 n3 n4 n5 n6

		//%%MIDI beat ⟨int1⟩ ⟨int2⟩ ⟨int3⟩ ⟨int4⟩: controls the volumes of the notes in a measure. The first note in a bar has volume ⟨int1⟩; other ‘strong’ notes have volume ⟨int2⟩ and all the rest have volume ⟨int3⟩. These values must be in the range 0–127. The parameter ⟨int4⟩ determines which notes are ‘strong’. If the time signature is x/y, then each note is given a position number k = 0, 1, 2. . . x-1 within each bar. If k is a multiple of ⟨int4⟩, then the note is ‘strong’.

		const startingMidi: SequenceElement[] = [];
		if (abctune.formatting.midi) {
			//console.log("MIDI Formatting:", abctune.formatting.midi);
			// Each of these directives is a list of parameters.
			const globals = abctune.formatting.midi as Record<string, MidiParams | undefined>;
			if (globals.program && globals.program.length > 0) {
				program = globals.program[0] as number;
				if (globals.program.length > 1) {
					program = globals.program[1] as number;
					channel = globals.program[0] as number;
				}
				channelExplicitlySet = true;
			}
			if (globals.transpose)
				transpose = globals.transpose[0] as number;
			if (globals.channel) {
				channel = globals.channel[0] as number;
				channelExplicitlySet = true;
			}
			if (globals.drum)
				drumPattern = globals.drum;
			if (globals.drumbars)
				drumBars = globals.drumbars[0] as number;
			if (globals.drumon)
				drumOn = true;
			if (channel === 10)
				program = PERCUSSION_PROGRAM;
			if (globals.beat)
				startingMidi.push({ el_type: 'beat', beats: globals.beat as number[] })
			if (globals.nobeataccents)
				startingMidi.push({ el_type: 'beataccents', value: false });

		}

		// Specified options in abc string.

		// If the tempo was passed in, use that.
		// If the tempo is specified, use that.
		// If there is a default, use that.
		// Otherwise, use the default.
		if (options.qpm)
			qpm = parseInt(String(options.qpm), 10);
		else if (abctune.metaText.tempo)
			qpm = interpretTempo(abctune.metaText.tempo, abctune.getBeatLength());
		else if (options.defaultQpm)
			qpm = options.defaultQpm;
		else
			qpm = 180; 	// The tempo if there isn't a tempo specified.

		const startVoice: SequenceVoice = [];
		if (bagpipes)
			startVoice.push({ el_type: 'bagpipes' });
		startVoice.push({ el_type: 'instrument', program: program });
		if (channel)
			startVoice.push({ el_type: 'channel', channel: channel });
		if (transpose)
			startVoice.push({ el_type: 'transpose', transpose: transpose });
		startVoice.push({ el_type: 'tempo', qpm: qpm });
		for (let ss = 0; ss < startingMidi.length;ss++)
			startVoice.push(startingMidi[ss] as SequenceElement);

		// the relevant part of the input structure is:
		// abctune
		//		array lines
		//			array staff
		//				object key
		//				object meter
		//				array voices
		//					array abcelem

		// visit each voice completely in turn
		const voices: SequenceVoice[] = [];
		const clefTransposeActive: boolean[] = []
		// The volume change per note while in a crescendo or diminuendo, by voice; false when not in one.
		const inCrescendo: Array<number | false> = [];
		const inDiminuendo: Array<number | false> = [];
		const durationCounter = [0];
		const tempoChanges: Record<string, SequenceTempo> = {};
		tempoChanges["0"] = { el_type: 'tempo', qpm: qpm, timing: 0 };
		let currentVolume: number[] = [];
		const repeats: Repeats[] = []
		let startingDrumSet = false;
		const lines = abctune.lines; //abctune.deline(); TODO-PER: can switch to this, then simplify the loops below.
		// These are set in the loops below and also read by `setDynamics`.
		let k = 0, v = 0;
		let w: number;
		let voice: Voice;
		let thisVoice: SequenceVoice;
		for (let i = 0; i < lines.length; i++) {
			// For each group of staff lines in the tune.
			const line = lines[i] as TuneLine;
			if (line.staff) {
				const staves = line.staff;
				let voiceNumber = 0;
				for (let j = 0; j < staves.length; j++) {
					const staff = staves[j] as Staff;
					// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream: `TAB` is not a clef type the parser produces
					if (staff.clef && (staff.clef.type as string) === "TAB")
						continue;

					// For each staff line
					for (k = 0; k < staff.voices.length; k++) {
						// For each voice in a staff line
						voice = staff.voices[k] as Voice;
						if (!voices[voiceNumber]) {
							const newVoice: SequenceVoice = ([] as SequenceVoice).concat(JSON.parse(JSON.stringify(startVoice)) as SequenceVoice);
							voices[voiceNumber] = newVoice;
							const voiceName = getTrackTitle(line.staff, voiceNumber);
							if (voiceName)
								newVoice.unshift({el_type: "name", trackName: voiceName});
							repeats[voiceNumber] = new Repeats(newVoice)
						}
						thisVoice = voices[voiceNumber] as SequenceVoice;
						// Negate any transposition for the percussion staff.
						if (transpose && staff.clef.type === "perc")
							thisVoice.push({ el_type: 'transpose', transpose: 0 });

						// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a staff without a clef
						if (staff.clef && staff.clef.type === 'perc' && !channelExplicitlySet) {
							for (let cl = 0; cl < thisVoice.length; cl++) {
								const startEvent = thisVoice[cl] as SequenceElement;
								if (startEvent.el_type === 'instrument')
									startEvent.program = PERCUSSION_PROGRAM;
							}
						// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a staff without a key
						} else if (staff.key) {
							addKey(thisVoice, staff.key);
						}
						if (staff.meter) {
							addMeter(thisVoice, staff.meter);
						}
						if (!startingDrumSet && drumOn) { // drum information is only needed once, so use the first line and track 0.
							thisVoice.push({el_type: 'drum', params: {pattern: drumPattern, bars: drumBars, on: drumOn, intro: drumIntro}});
							startingDrumSet = true;
						}
						// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a staff without a clef
						if (staff.clef && staff.clef.type !== "perc" && staff.clef.transpose) {
							staff.clef.el_type = 'clef';
							thisVoice.push({ el_type: 'transpose', transpose: staff.clef.transpose });
							clefTransposeActive[voiceNumber] = false
						}
						// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a staff without a clef
						if (staff.clef && staff.clef.type) {
							if (staff.clef.type.indexOf("-8") >= 0) {
								thisVoice.push({el_type: 'transpose', transpose: -12});
								clefTransposeActive[voiceNumber] = true
							}
							else if (staff.clef.type.indexOf("+8") >= 0) {
								thisVoice.push({el_type: 'transpose', transpose: 12});
								clefTransposeActive[voiceNumber] = true
							}
							else {
								// if we had a previous treble+8 and now have a regular clef, then cancel the transposition
								if (clefTransposeActive[voiceNumber]) {
									thisVoice.push({ el_type: 'transpose', transpose: 0 });
									clefTransposeActive[voiceNumber] = false
								}
							}
						}

						if (abctune.formatting.midi && abctune.formatting.midi.drumoff) {
							// If there is a drum off command right at the beginning it is put in the metaText instead of the stream,
							// so we will just insert it here.
							thisVoice.push({ el_type: 'bar' });
							thisVoice.push({el_type: 'drum', params: {pattern: "", on: false }});
						}
						let noteEventsInBar = 0;
						let tripletMultiplier = 0;
						let tripletDurationTotal = 0; // try to mitigate the js rounding problems.
						let tripletDurationCount = 0;
						currentVolume = [105, 95, 85, 1];

						for (v = 0; v < voice.length; v++) {
							// For each element in a voice
							const elem = voice[v] as VoiceItem;
							switch (elem.el_type) {
								case "note": {
									const crescendo = inCrescendo[k];
									if (crescendo) {
										currentVolume[0] = (currentVolume[0] as number) + crescendo;
										currentVolume[1] = (currentVolume[1] as number) + crescendo;
										currentVolume[2] = (currentVolume[2] as number) + crescendo;
										thisVoice.push({ el_type: 'beat', beats: currentVolume.slice(0) });
									}

									const diminuendo = inDiminuendo[k];
									if (diminuendo) {
										currentVolume[0] = (currentVolume[0] as number) + diminuendo;
										currentVolume[1] = (currentVolume[1] as number) + diminuendo;
										currentVolume[2] = (currentVolume[2] as number) + diminuendo;
										thisVoice.push({ el_type: 'beat', beats: currentVolume.slice(0) });
									}
									setDynamics(elem);

									// regular items are just pushed.
									if (!elem.rest || elem.rest.type !== 'spacer') {
										const noteElem: SequenceNote = { elem: elem, el_type: "note", timing: durationCounter[voiceNumber] as number }; // Make a copy so that modifications aren't kept except for adding the midiPitches
										if (elem.style)
											noteElem.style = elem.style;
										else if (style[voiceNumber])
											noteElem.style = style[voiceNumber] as string;
										let noteDuration = (elem.duration === 0) ? 0.25 : elem.duration;
										if (elem.startTriplet) {
											tripletMultiplier = elem.tripletMultiplier as number;
											tripletDurationTotal = elem.startTriplet * tripletMultiplier * elem.duration;
											if (elem.startTriplet !== elem.tripletR) { // most commonly (3:2:2
												if (v + (elem.tripletR as number) <= voice.length) {
													let durationTotal = 0;
													for (w = v; w < v + (elem.tripletR as number); w++) {
														durationTotal += (voice[w] as VoiceItemNote).duration;
													}
													tripletDurationTotal = tripletMultiplier * durationTotal;
												}
											}
											noteDuration = noteDuration * tripletMultiplier;
											noteDuration = Math.round(noteDuration*1000000)/1000000;
											tripletDurationCount = noteDuration;
										} else if (tripletMultiplier) {
											if (elem.endTriplet) {
												tripletMultiplier = 0;
												noteDuration = Math.round((tripletDurationTotal - tripletDurationCount)*1000000)/1000000;
											} else {
												noteDuration = noteDuration * tripletMultiplier;
												noteDuration = Math.round(noteDuration*1000000)/1000000;
												tripletDurationCount += noteDuration;
											}
										}
										noteElem.duration = noteDuration;
										if (elem.rest) noteElem.rest = elem.rest;
										if (elem.decoration) noteElem.decoration = elem.decoration.slice(0);
										if (elem.pitches) noteElem.pitches = parseCommon.cloneArray(elem.pitches);
										if (elem.gracenotes) noteElem.gracenotes = parseCommon.cloneArray(elem.gracenotes);
										if (elem.chord) noteElem.chord = parseCommon.cloneArray(elem.chord);

										thisVoice.push(noteElem);
										if (elem.style === "rhythm") {
											chordVoiceOffThisBar(voices)
										}
										noteEventsInBar++;
										durationCounter[voiceNumber] = (durationCounter[voiceNumber] as number) + noteDuration;
									}
									break;
								}
								case "key":
								case "keySignature":
									addKey(thisVoice, elem);
									break;
								case "meter":
									addMeter(thisVoice, elem);
									break;
								case "clef": // need to keep this to catch the "transpose" element.
									if (elem.transpose)
										thisVoice.push({ el_type: 'transpose', transpose: elem.transpose });
									// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a clef without a type
									if (elem.type) {
										if (elem.type.indexOf("-8") >= 0)
											thisVoice.push({ el_type: 'transpose', transpose: -12 });
										else if (elem.type.indexOf("+8") >= 0)
											thisVoice.push({ el_type: 'transpose', transpose: 12 });
									}
									break;
								case "tempo":
									qpm = interpretTempo(elem, abctune.getBeatLength());
									thisVoice.push({ el_type: 'tempo', qpm: qpm, timing: durationCounter[voiceNumber] as number });
									tempoChanges[''+durationCounter[voiceNumber]] = { el_type: 'tempo', qpm: qpm, timing: durationCounter[voiceNumber] as number };
									break;
								case "bar":
									if (noteEventsInBar > 0) // don't add two bars in a row.
										thisVoice.push({ el_type: 'bar' }); // We need the bar marking to reset the accidentals.
									setDynamics(elem);
									noteEventsInBar = 0;
									(repeats[voiceNumber] as Repeats).addBar(elem, voiceNumber)
									break;
								case 'style':
									style[voiceNumber] = elem.head;
									break;
								case 'timeSignature':
									thisVoice.push(interpretMeter(elem));
									break;
								case 'part':
									// TODO-PER: If there is a part section in the header, then this should probably affect the repeats.
									break;
								case 'stem':
								case 'scale':
								case 'break':
								case 'font':
									// These elements don't affect sound
									break;
								case 'midi': {
									//console.log("MIDI inline", elem); // TODO-PER: for debugging. Remove this.
									// The parameters of a drum map are not read here: it is handled before getting here.
									const midiParams = elem.params as MidiParams;
									let drumChange = false;
									switch (elem.cmd) {
										case "drumon": drumOn = true; drumChange = true; break;
										case "drumoff": drumOn = false; drumChange = true; break;
										case "drum": drumPattern = midiParams; drumChange = true; break;
										case "drumbars": drumBars = midiParams[0] as number; drumChange = true; break;
										case "drummap":
											// This is handled before getting here so it can be ignored.
											break;
										case "channel":
											// There's not much needed for the channel except to look out for the percussion channel
											if (midiParams[0] === 10)
												thisVoice.push({ el_type: 'instrument', program: PERCUSSION_PROGRAM });
											break;
										case "program":
											addIfDifferent(thisVoice, { el_type: 'instrument', program: midiParams[0] as number });
											channelExplicitlySet = true;
											break;
										case "transpose":
											thisVoice.push({ el_type: 'transpose', transpose: midiParams[0] as number });
											break;
										case "gchordoff":
											thisVoice.push({ el_type: 'gchordOn', tacet: true });
											break;
										case "gchordon":
											thisVoice.push({ el_type: 'gchordOn', tacet: false });
											break;
										case "beat":
											thisVoice.push({ el_type: 'beat', beats: midiParams as number[] });
											break;
										case "nobeataccents":
											thisVoice.push({ el_type: 'beataccents', value: false });
											break;
										case "beataccents":
											thisVoice.push({ el_type: 'beataccents', value: true });
											break;
										case "vol":
										case "volinc":
											thisVoice.push({ el_type: elem.cmd, volume: midiParams[0] as number });
											break;
										case "swing":
										case "gchord":
										case "bassvol":
										case "chordvol":
											thisVoice.push({ el_type: elem.cmd, param: midiParams[0] });
											break;

										case "bassprog": // MAE 22 May 2024
										case "chordprog": // MAE 22 May 2024
					                      thisVoice.push({
					                        el_type: elem.cmd,
					                        value: midiParams[0],
					                        octaveShift: midiParams[1]
					                      });
					                      break;

					                    // MAE 23 Jun 2024
					                    case "gchordbars":
					                        thisVoice.push({
					                          el_type: elem.cmd,
					                          param: midiParams[0]
					                        });
					                    break;
										default:
											console.log("MIDI seq: midi cmd not handled: ", elem.cmd, elem);
									}
									if (drumChange) {
										(voices[0] as SequenceVoice).push({el_type: 'drum', params: { pattern: drumPattern, bars: drumBars, intro: drumIntro, on: drumOn}});
										startingDrumSet = true;
									}
									break;
								}
								default:
									console.log("MIDI: element type " + (elem as VoiceItem).el_type + " not handled.");
							}
						}
						voiceNumber++;
						if (!durationCounter[voiceNumber])
							durationCounter[voiceNumber] = 0;
					}
				}

				function setDynamics(elem: VoiceItemNote | VoiceItemBar) {
					const volumes: Record<string, number[]> = {//stressBeat1, stressBeatDown, stressBeatUp
						'pppp': [15, 10, 5, 1],
						'ppp': [30, 20, 10, 1],
						'pp': [45, 35, 20, 1],
						'p': [60, 50, 35, 1],
						'mp': [75, 65, 50, 1],
						'mf': [90, 80, 65, 1],
						'f': [105, 95, 80, 1],
						'ff': [120, 110, 95, 1],
						'fff': [127, 125, 110, 1],
						'ffff': [127, 125, 110, 1]
					};

					let dynamicType: string | undefined;
					if (elem.decoration) {
						if (elem.decoration.indexOf('pppp') >= 0)
							dynamicType = 'pppp';
						else if (elem.decoration.indexOf('ppp') >= 0)
							dynamicType = 'ppp';
						else if (elem.decoration.indexOf('pp') >= 0)
							dynamicType = 'pp';
						else if (elem.decoration.indexOf('p') >= 0)
							dynamicType = 'p';
						else if (elem.decoration.indexOf('mp') >= 0)
							dynamicType = 'mp';
						else if (elem.decoration.indexOf('mf') >= 0)
							dynamicType = 'mf';
						else if (elem.decoration.indexOf('f') >= 0)
							dynamicType = 'f';
						else if (elem.decoration.indexOf('ff') >= 0)
							dynamicType = 'ff';
						else if (elem.decoration.indexOf('fff') >= 0)
							dynamicType = 'fff';
						else if (elem.decoration.indexOf('ffff') >= 0)
							dynamicType = 'ffff';

						if (dynamicType) {
							currentVolume = (volumes[dynamicType] as number[]).slice(0);
							let volumesPerNotePitch = [currentVolume];
							if(Array.isArray(elem.decoration)){
								volumesPerNotePitch = [];
								elem.decoration.forEach(d=>{
									if (d in volumes)
										volumesPerNotePitch.push((volumes[d] as number[]).slice(0));
								});
							}
							thisVoice.push({ el_type: 'beat', beats: currentVolume.slice(0), volumesPerNotePitch: volumesPerNotePitch, });
							inCrescendo[k] = false;
							inDiminuendo[k] = false;
						}

						if (elem.decoration.indexOf("crescendo(") >= 0) {
							const n = numNotesToDecoration(voice, v, "crescendo)");
							let top = Math.min(127, (currentVolume[0] as number) + crescendoSize);
							const endDec = endingVolume(voice, v+n+1, Object.keys(volumes));
							if (endDec)
								top = (volumes[endDec] as number[])[0] as number;
							if (n > 0)
								inCrescendo[k] = Math.floor((top - (currentVolume[0] as number)) / n);
							else
								inCrescendo[k] = false;
							inDiminuendo[k] = false;
						} else if (elem.decoration.indexOf("crescendo)") >= 0) {
							inCrescendo[k] = false;
						} else if (elem.decoration.indexOf("diminuendo(") >= 0) {
							const n2 = numNotesToDecoration(voice, v, "diminuendo)");
							let bottom = Math.max(15, (currentVolume[0] as number) - crescendoSize);
							const endDec2 = endingVolume(voice, v+n2+1, Object.keys(volumes));
							if (endDec2)
								bottom = (volumes[endDec2] as number[])[0] as number;
							inCrescendo[k] = false;
							if (n2 > 0)
								inDiminuendo[k] = Math.floor((bottom - (currentVolume[0] as number)) / n2);
							else
								inDiminuendo[k] = false;
						} else if (elem.decoration.indexOf("diminuendo)") >= 0) {
							inDiminuendo[k] = false;
						}
					}
				}
			}
		}
		for (let r = 0; r < repeats.length; r++)
			voices[r] = (repeats[r] as Repeats).resolveRepeats()

		// If there are tempo changes, make sure they are in all the voices. This must be done post process because all the elements in all the voices need to be created first.
		insertTempoChanges(voices, tempoChanges);

		if (drumIntro) {
			const pickups = abctune.getPickupLength();
			// add some measures of rests to the start of each track.
			for (let vv = 0; vv < voices.length; vv++) {
				let insertPoint = 0;
				while (((voices[vv] as SequenceVoice)[insertPoint] as SequenceElement).el_type !== "note" && (voices[vv] as SequenceVoice).length > insertPoint)
					insertPoint++;
				if ((voices[vv] as SequenceVoice).length > insertPoint) {
					for (w = 0; w < drumIntro; w++) {
						// If it is the last measure of intro, subtract the pickups.
						if (pickups === 0 || w < drumIntro-1) {
							(voices[vv] as SequenceVoice).splice(insertPoint, 0, 
								{el_type: "note", rest: {type: "rest"}, duration: measureLength},
								{ el_type: "bar" }
							);
							insertPoint += 2
						} else {
							(voices[vv] as SequenceVoice).splice(insertPoint++, 0, {el_type: "note", rest: {type: "rest"}, duration: measureLength-pickups});
						}
					}
					if (drumOffAfterIntro) {
						drumOn = false;
						(voices[vv] as SequenceVoice).splice(insertPoint, 0, {el_type: 'drum', params: { pattern: drumPattern, bars: drumBars, intro: drumIntro, on: drumOn}});
						drumOffAfterIntro = false
					}
				}
			}
		}
		if (voices.length > 0 && (voices[0] as SequenceVoice).length > 0) {
			((voices[0] as SequenceVoice)[0] as SequenceElement).pickupLength = abctune.getPickupLength();
		}
		return voices;
	};

	function numNotesToDecoration(voice: Voice, start: number, decoration: string): number {
		let counter = 0;
		for (let i = start+1; i < voice.length; i++) {
			const item = voice[i] as VoiceItem;
			if (item.el_type === "note") {
				counter++;
				if (item.decoration && item.decoration.indexOf(decoration) >= 0)
					return counter;
			}
			else if (item.el_type === "bar" && item.decoration && item.decoration.indexOf(decoration) >= 0)
				return counter;
		}
		return counter;
	}
	function endingVolume(voice: Voice, start: number, volumeDecorations: string[]): string | null {
		const end = Math.min(voice.length, start + 3); // If we have a volume within a couple notes of the end then assume that is the destination.
		for (let i = start; i < end; i++) {
			const item = voice[i] as VoiceItem;
			if (item.el_type === "note") {
				if (item.decoration) {
					for (let j = 0; j < item.decoration.length; j++) {
						if (volumeDecorations.indexOf(item.decoration[j] as string) >= 0)
							return item.decoration[j] as string;
					}
				}
			}
		}
		return null;
	}

	function insertTempoChanges(voices: SequenceVoice[], tempoChanges: Record<string, SequenceTempo>) {
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream: an object has no length, so this never returns
		if (!tempoChanges || (tempoChanges as unknown as unknown[]).length === 0)
			return;
		const changePositions = Object.keys(tempoChanges);
		for (let i = 0; i < voices.length; i++) {
			const voice = voices[i] as SequenceVoice;
			let lastTempo = tempoChanges['0'] ? tempoChanges['0'].qpm : 0; // Don't insert redundant changes. This happens normally when repeating from the beginning, but could happen anywhere that there is a tempo marking that is the same as the last one.
			for (let j = 0; j < voice.length; j++) {
				const el = voice[j] as SequenceElement;
				if (el.el_type === "tempo")
					lastTempo = el.qpm;
				const change = tempoChanges[''+el.timing];
				if (changePositions.indexOf(''+el.timing) >= 0 && lastTempo !== (change as SequenceTempo).qpm) {
					lastTempo = (change as SequenceTempo).qpm;
					if (el.el_type === "tempo") {
						el.qpm = (change as SequenceTempo).qpm;
						j++; // when there is a tempo element the next element has the same timing and we don't want it to match the second time.
					} else {
						//console.log("tempo position", i, j, el);
						voice.splice(j, 0, {el_type: "tempo", qpm: (change as SequenceTempo).qpm, timing: el.timing as number});
						j +=2; // skip the element we just inserted.
					}
				}
			}
		}
	}

	function chordVoiceOffThisBar(voices: SequenceVoice[]) {
		for (let i = 0; i < voices.length; i++) {
			const voice = voices[i] as SequenceVoice;
			let j = voice.length-1;
			while (j >= 0 && (voice[j] as SequenceElement).el_type !== 'bar') {
				(voice[j] as SequenceElement).noChordVoice = true;
				j--;
			}
		}
	}

	function getTrackTitle(staff: Staff[] | undefined, voiceNumber: number): string | undefined {
		if (!staff || staff.length <= voiceNumber || !(staff[voiceNumber] as Staff).title)
			return undefined;
		return ((staff[voiceNumber] as Staff).title as string[]).join(" ");
	}

	function interpretTempo(element: TempoProperties, beatLength: number): number {
		let duration = 1/4;
		if (element.duration) {
			duration = element.duration[0] as number;
		}
		let bpm = 60;
		if (element.bpm) {
			bpm = element.bpm;
		}
		// The tempo is defined with a beat length of "duration". If that isn't the natural beat length then there is a translation.
		return duration * bpm / beatLength;
	}

	function interpretMeter(element: Meter): SequenceMeter {
		let meter: SequenceMeter;
		switch (element.type) {
			case "common_time":
				meter = { el_type: 'meter', num: 4, den: 4 };
				measureLength = 4/4
				break;
			case "cut_time":
				meter = { el_type: 'meter', num: 2, den: 2 };
				measureLength = 2/2
				break;
			case "specified": {
					// TODO-PER: only taking the first meter, so the complex meters are not handled.
					let num = 0
					const first = (element.value as MeterValue[])[0] as MeterValue;
					if (element.value && element.value.length > 0 && first.num.indexOf('+') > 0) {
						const parts = first.num.split('+')
						for (let i = 0; i < parts.length; i++)
							num += parseInt(parts[i] as string,10)
					} else
						num = parseInt(first.num, 10);
					meter = { el_type: 'meter', num: num, den: first.den as string };
					measureLength = num / parseInt(first.den as string,10)
					break;
			}
			default:
				// This should never happen.
				meter = { el_type: 'meter' };
				measureLength = 1
		}
		return meter;
	}

	function removeNaturals(accidentals: KeyAccidentalPlacement[]): KeyAccidentalPlacement[] {
		const acc: KeyAccidentalPlacement[] = [];
		for (let i = 0; i < accidentals.length; i++) {
			if ((accidentals[i] as KeyAccidentalPlacement).acc !== "natural")
				acc.push(accidentals[i] as KeyAccidentalPlacement)
		}
		return acc;
	}
	function addKey(arr: SequenceVoice, key: KeySignature) {
		let newKey: SequenceKey;
		if (key.root === 'HP')
			newKey = {el_type: 'key', accidentals: [{acc: 'natural', note: 'g'}, {acc: 'sharp', note: 'f'}, {acc: 'sharp', note: 'c'}]};
		else
			newKey = {el_type: 'key', accidentals: removeNaturals(key.accidentals) };
		addIfDifferent(arr, newKey);
	}
	function addMeter(arr: SequenceVoice, meter: Meter) {
		const newMeter = interpretMeter(meter);
		addIfDifferent(arr, newMeter);
	}
	function addIfDifferent(arr: SequenceVoice, item: SequenceElement) {
		for (let i = arr.length-1; i >= 0; i--) {
			if ((arr[i] as SequenceElement).el_type === item.el_type) {
				if (JSON.stringify(arr[i]) !== JSON.stringify(item))
					arr.push(item);
				return;
			}
		}
		arr.push(item);
	}

})();

export default sequence;
