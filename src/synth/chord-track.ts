//
// The algorithm for chords is:
// - The chords are done in a separate track.
// - If there are notes before the first chord, then put that much silence to start the track.
// - The pattern of chord expression depends on the meter, and how many chords are in a measure.
// - There is a possibility that a measure will have an incorrect number of beats, if that is the case, then
// start the pattern anew on the next measure number.
// - If a chord root is not A-G, then ignore it as if the chord wasn't there at all.
// - If a chord modification isn't in our supported list, change it to a major triad.
//
// - There is a standard pattern of boom-chick for each time sig, or it can be overridden.
// - For any unrecognized meter, play the full chord on each beat.
//
//	- If there is a chord specified that is not on a beat, move it earlier to the previous beat, unless there is already a chord on that beat.
//	- Otherwise, move it later, unless there is already a chord on that beat.
// 	- Otherwise, ignore it. (TODO-PER: expand this as more support is added.)
//
// If there is any note in the melody that has a rhythm head, then assume the melody controls the rhythm, so there is no chord added for that entire measure.

import type { ChordSymbol, MidiDirectives, MidiParams } from '../data/model.ts';
import type { AudioTrack, AudioTrackEvent } from './abc_midi_flattener.ts';
import type { Meter } from './abc_midi_flattener.ts';
import type { SequenceBar, SequenceGChordOn, SequenceNote, SequenceParam, SequenceProgram, SequencePitch } from './abc_midi_sequencer.ts';

/** The notes of a chord: the two bass notes and the notes above. A chord of `break` has only an empty `chick`. */
interface Chord {
	boom?: number;
	boom2?: number;
	chick: number[];
}

/** A chord found in the current measure. */
interface CurrentChord {
	/** In eighth notes from the start of the measure. */
	beat: number;
	chord: Chord | undefined;
	start?: number;
}

/** Plays the chords of a tune as a separate track. */
class ChordTrack {
	declare chordTrack: AudioTrack;
	declare chordTrackFinished: boolean;
	declare chordChannel: number;
	declare currentChords: CurrentChord[];
	declare lastChord: Chord | undefined;
	declare chordLastBar: Chord | undefined;
	declare chordsOff: boolean;
	declare gChordTacet: boolean;
	declare hasRhythmHead: boolean;
	declare transpose: number;
	declare lastBarTime: number;
	declare meter: Meter;
	declare tempoChangeFactor: number;
	declare bassInstrument: number;
	declare chordInstrument: number;
	declare bassOctaveShift: number;
	declare chordOctaveShift: number;
	declare boomVolume: number;
	declare chickVolume: number;
	declare overridePattern: string[] | undefined;
	declare breakSynonyms: string[];
	declare basses: Record<string, number>;
	declare rhythmPatterns: Record<string, string[]>;

	constructor(numVoices: number, chordsOff: boolean | undefined, midiOptions: MidiDirectives, meter: Meter) {
		this.chordTrack = [];
		this.chordTrackFinished = false;
		this.chordChannel = numVoices; // first free channel for chords
		this.currentChords = [];
		// this.lastChord and this.chordLastBar are set later.
		this.chordsOff = !!chordsOff
		this.gChordTacet = this.chordsOff;
		this.hasRhythmHead = false;
		this.transpose = 0;
		this.lastBarTime = 0;
		this.meter = meter;
		this.tempoChangeFactor = 1;

		// Each of these directives is a list of parameters.
		const options = midiOptions as Record<string, MidiParams | undefined>;
		// MAE 17 Jun 2024 - To allow for bass and chord instrument octave shifts
		this.bassInstrument = options.bassprog && options.bassprog.length >= 1 ? options.bassprog[0] as number : 0;
		this.chordInstrument = options.chordprog && options.chordprog.length >= 1 ? options.chordprog[0] as number : 0;

		// MAE For octave shifted bass and chords
		this.bassOctaveShift = options.bassprog && options.bassprog.length === 2 ? options.bassprog[1] as number : 0;
		this.chordOctaveShift = options.chordprog && options.chordprog.length === 2 ? options.chordprog[1] as number : 0;

		this.boomVolume = options.bassvol && options.bassvol.length === 1 ? options.bassvol[0] as number : 64;
		this.chickVolume = options.chordvol && options.chordvol.length === 1 ? options.chordvol[0] as number : 48;

		// This allows for an initial %%MIDI gchord with no string
		if (options.gchord && (options.gchord.length > 0)) {
			this.overridePattern = parseGChord(options.gchord[0] as string)
		}
		else {
			this.overridePattern = undefined;
		}
	}

	setMeter(meter: Meter): void {
		this.meter = meter
	}

	setTempoChangeFactor(tempoChangeFactor: number): void {
		this.tempoChangeFactor = tempoChangeFactor
	}

	setLastBarTime(lastBarTime: number): void {
		this.lastBarTime = lastBarTime
	}

	setTranspose(transpose: number): void {
		this.transpose = transpose
	}

	setRhythmHead(isRhythmHead: boolean, elem?: SequenceNote): Array<SequencePitch | null> {
		this.hasRhythmHead = isRhythmHead
		const ePitches: Array<SequencePitch | null> = [];
		if (isRhythmHead) {
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a chord without notes
			if (this.lastChord && this.lastChord.chick) {
				for (let i2 = 0; i2 < this.lastChord.chick.length; i2++) {
					const note2: SequencePitch = Object.assign({}, ((elem as SequenceNote).pitches as Array<SequencePitch | null>)[0] as SequencePitch);
					note2.actualPitch = this.lastChord.chick[i2] as number;
					ePitches.push(note2);
				}
			}
		}
		return ePitches
	}

	barEnd(element: SequenceBar): void {
		if (this.chordTrack.length > 0 && !this.chordTrackFinished) {
			this.resolveChords(this.lastBarTime, timeToRealTime(element.time as number));
			this.currentChords = [];
		}
		this.chordLastBar = this.lastChord;
	}

	gChordOn(element: SequenceGChordOn): void {
		if (!this.chordsOff)
			this.gChordTacet = element.tacet;
	}

	paramChange(element: SequenceParam | SequenceProgram): void {
		switch (element.el_type) {
			case "gchord":
				// Skips gchord elements that don't have pattern strings
				if (element.param && (element.param as string).length > 0) {
					this.overridePattern = parseGChord(element.param as string);

					// Generate a default duration scale based on the pattern
					//this.gchordduration = generateDefaultDurationScale(element.param);
				} else
					this.overridePattern = undefined;
				break;
			case "bassprog":
				this.bassInstrument = element.value as number;
				if (element.octaveShift != undefined) { // also null
					this.bassOctaveShift = element.octaveShift as number;
				}
				else {
					this.bassOctaveShift = 0;
				}
				break;
			case "chordprog":
				this.chordInstrument = element.value as number;
				if (element.octaveShift != undefined) { // also null
					this.chordOctaveShift = element.octaveShift as number;
				}
				else {
					this.chordOctaveShift = 0;
				}
				break;
			case "bassvol":
				this.boomVolume = element.param as number;
				break;
			case "chordvol":
				this.chickVolume = element.param as number;
				break;
			default:
				console.log("unhandled midi param", element)	
		}
	}

	finish(): void {
		if (!this.chordTrackEmpty()) // Don't do chords on more than one track, so turn off chord detection after we create it.
			this.chordTrackFinished = true;
	}

	addTrack(tracks: AudioTrack[]): void {
		if (!this.chordTrackEmpty())
			tracks.push(this.chordTrack);
	}

	findChord(elem: SequenceNote): string | null {
		if (this.gChordTacet)
			return 'break';

		// TODO-PER: Just using the first chord if there are more than one.
		if (this.chordTrackFinished || !elem.chord || elem.chord.length === 0)
			return null;

		// Return the first annotation that is a regular chord: that is, it is in the default place or is a recognized "tacet" phrase.
		for (let i = 0; i < elem.chord.length; i++) {
			const ch = elem.chord[i] as ChordSymbol;
			if (ch.position === 'default')
				return ch.name;
			if (this.breakSynonyms.indexOf(ch.name.toLowerCase()) >= 0)
				return 'break';
		}
		return null;
	}

	interpretChord(name: string): Chord | undefined {
		// chords have the format:
		// [root][acc][modifier][/][bass][acc]
		// (The chord might be surrounded by parens. Just ignore them.)
		// root must be present and must be from A-G.
		// acc is optional and can be # or b
		// The modifier can be a wide variety of things, like "maj7". As they are discovered, more are supported here.
		// If there is a slash, then there is a bass note, which can be from A-G, with an optional acc.
		// If the root is unrecognized, then "undefined" is returned and there is no chord.
		// If the modifier is unrecognized, a major triad is returned.
		// If the bass notes is unrecognized, it is ignored.
		if (name.length === 0)
			return undefined;
		if (name === 'break')
			return { chick: [] };
		let root = name.substring(0, 1);
		if (root === '(') {
			name = name.substring(1, name.length - 1);
			if (name.length === 0)
				return undefined;
			root = name.substring(0, 1);
		}
		let bass = this.basses[root];
		if (!bass)	// If the bass note isn't listed, then this was an unknown root. Only A-G are accepted.
			return undefined;
		// Don't transpose the chords more than an octave.
		let chordTranspose = this.transpose;
		while (chordTranspose < -8)
			chordTranspose += 12;
		while (chordTranspose > 8)
			chordTranspose -= 12;
		bass += chordTranspose;
	
	    	// MAE 31 Aug 2024 - For visual transpose backup range issue
	    	// If transposed below A or above G, bring it back in the normal backup range
	    	if (bass < 33){
	      		bass += 12;
	    	}
	    	else if (bass > 44){
		     	 bass -= 12;
	    	}

		// MAE 17 Jun 2024 - Supporting octave shifted bass and chords
		let unshiftedBass = bass;

		bass += this.bassOctaveShift * 12;

		let bass2 = bass - 5;	// The alternating bass is a 4th below
		let remaining = name.substring(1);
		const acc = remaining.substring(0, 1);
		if (acc === 'b' || acc === '♭') {
			unshiftedBass--;
			bass--;
			bass2--;
			remaining = remaining.substring(1);
		} else if (acc === '#' || acc === '♯') {
			unshiftedBass++;
			bass++;
			bass2++;
			remaining = remaining.substring(1);
		}
		const arr = remaining.split('/');
		const chick = this.chordNotes(unshiftedBass, arr[0] as string);
		// If the 5th is altered then the bass is altered. Normally the bass is 7 from the root, so adjust if it isn't.
		if (chick.length >= 3) {
			const fifth = (chick[2] as number) - (chick[0] as number);
			bass2 = bass2 + fifth - 7;
		}

		if (arr.length === 2) {
			const explicitBass = this.basses[(arr[1] as string).substring(0, 1)];
			if (explicitBass) {
				const bassAcc = (arr[1] as string).substring(1);
				const bassShift = ({ '#': 1, '♯': 1, 'b': -1, '♭': -1 } as Record<string, number>)[bassAcc] || 0;
				bass = (this.basses[(arr[1] as string).substring(0, 1)] as number) + bassShift + chordTranspose;

				// MAE 22 May 2024 - Supporting octave shifted bass and chords
				bass += this.bassOctaveShift * 12;

				bass2 = bass;
			}
		}
		return { boom: bass, boom2: bass2, chick: chick };
	}

	chordNotes(bass: number, modifier: string): number[] {
		// accept either chord spelling
		modifier = modifier.replace(/♭/g,'b').replace(/♯/g,'#')

		let intervals: number[] | undefined = chordIntervals[modifier];
		if (!intervals) {
			// If the chord isn't in our list, we can at least guess
			// whether it is major or minor.
			if (modifier.slice(0, 2).toLowerCase() === 'ma' || modifier[0] === 'M')
				intervals = chordIntervals.M;
			else if (modifier[0] === 'm' || modifier[0] === '-')
				intervals = chordIntervals.m;
			else
				intervals = chordIntervals.M;
		}
		const chordNotes = intervals as number[];
		bass += 12;	// the chord is an octave above the bass note.

		// MAE 22 May 2024 - For chick octave shift
		bass += (this.chordOctaveShift * 12);

		const notes: number[] = [];
		for (let i = 0; i < chordNotes.length; i++) {
			notes.push(bass + (chordNotes[i] as number));
		}
		return notes;
	}

	writeNote(note: number | undefined, beatLength: number, volume: number, beat: number, noteLength: number, instrument: number): void {
		// undefined means there is a stop time.
		if (note !== undefined)
			this.chordTrack.push({ cmd: 'note', pitch: note, volume: volume, start: this.lastBarTime + beat * durationRounded(beatLength, this.tempoChangeFactor), duration: durationRounded(noteLength, this.tempoChangeFactor), gap: 0, instrument: instrument });
	}

	chordTrackEmpty(): boolean {
		let isEmpty = true;
		for (let i = 0; i < this.chordTrack.length && isEmpty; i++) {
			if ((this.chordTrack[i] as AudioTrackEvent).cmd === 'note')
				isEmpty = false
		}
		return isEmpty;
	}

	resolveChords(startTime: number, endTime: number): void {
		// If there is a rhythm head anywhere in the measure then don't add a separate rhythm track
		if (this.hasRhythmHead)
			return

		const num = this.meter.num as number;
		const den = this.meter.den as number;
		const beatLength = 1 / den;
		const noteLength = beatLength / 2;
		const thisMeasureLength = parseInt(String(num), 10) / parseInt(String(den), 10);
		let portionOfAMeasure = thisMeasureLength - (endTime - startTime) / this.tempoChangeFactor;
		if (Math.abs(portionOfAMeasure) < 0.00001)
			portionOfAMeasure = 0;

		 // there wasn't a new chord this measure, so use the last chord declared.
		 // also the case where there is a chord declared in the measure, but not on its first beat.
		if (this.currentChords.length === 0 || (this.currentChords[0] as CurrentChord).beat !== 0) {
			this.currentChords.unshift({ beat: 0, chord: this.chordLastBar });
		}

		//console.log(this.currentChords)
		const currentChordsExpanded = expandCurrentChords(this.currentChords, 8*num/den, beatLength)
		//console.log(currentChordsExpanded)
		let thisPattern: string[] | undefined = this.overridePattern ? this.overridePattern : this.rhythmPatterns[num + '/' + den]
		if (portionOfAMeasure) {
			thisPattern = [];
			const beatsPresent = ((endTime - startTime) / this.tempoChangeFactor) * 8;
			for (let p = 0; p < beatsPresent/2; p += 2) {
				thisPattern.push("chick");
				thisPattern.push("");
			}
		}
		if (!thisPattern) {
			thisPattern = []
			for (let p = 0; p < (8*num/den)/2; p++) {
				thisPattern.push('chick')
				thisPattern.push("");
			}
		}
		const patternToPlay: string[] = thisPattern
		let firstBoom = true
		// If the pattern is overridden, it might be longer than the length of a measure. If so, then ignore the rest of it
		const minLength = Math.min(patternToPlay.length, currentChordsExpanded.length)
		for (let p = 0; p < minLength; p++) {
			if (p > 0 && currentChordsExpanded[p-1] && currentChordsExpanded[p] && (currentChordsExpanded[p-1] as Chord).boom !== (currentChordsExpanded[p] as Chord).boom)
				firstBoom = true
			const type = patternToPlay[p] as string
			let isBoom = type.indexOf('boom') >= 0
			// If we changed chords at a time when we're not expecting a bass note, then add an extra bass note in if the first thing in the pattern is a bass note.
			let newBass = !isBoom &&
				p !== 0 &&
				(patternToPlay[0] as string).indexOf('boom') >= 0 &&
				(!currentChordsExpanded[p-1] || (currentChordsExpanded[p-1] as Chord).boom !== (currentChordsExpanded[p] as Chord).boom)
			const pitches = resolvePitch(currentChordsExpanded[p], type, firstBoom, newBass)
			if (isBoom)
				firstBoom = false
			for (let oo = 0; oo < pitches.length; oo++) {
				this.writeNote(pitches[oo], 
					0.125,
					isBoom || newBass ? this.boomVolume : this.chickVolume,
					p,
					noteLength,
					isBoom || newBass ? this.bassInstrument : this.chordInstrument
				)
				if (newBass)
					newBass = false
				else
					isBoom = false // only the first note in a chord is a bass note. This handles the case where bass and chord are played at the same time.
			}
		}
		return
	}

	processChord(elem: SequenceNote): void {
		if (this.chordTrackFinished)
			return
		const chord = this.findChord(elem);
		if (chord) {
			const c = this.interpretChord(chord);
			// If this isn't a recognized chord, just completely ignore it.
			if (c) {
				// If we ever have a chord in this voice, then we add the chord track.
				// However, if there are chords on more than one voice, then just use the first voice.
				if (this.chordTrack.length === 0) {
					this.chordTrack.push({ cmd: 'program', channel: this.chordChannel, instrument: this.chordInstrument });
				}

				this.lastChord = c;
				const barBeat = calcBeat(this.lastBarTime, timeToRealTime(elem.time as number));
				this.currentChords.push({ chord: this.lastChord, beat: barBeat, start: timeToRealTime(elem.time as number) });
			}
		}
	}
}

function resolvePitch(currentChord: Chord | undefined, type: string, firstBoom: boolean, newBass: boolean): Array<number | undefined> {
	// An undefined pitch is a pause: `writeNote` skips it.
	const ret: Array<number | undefined> = []
	if (!currentChord)
		return ret
	if (type.indexOf('boom') >= 0)
		ret.push(firstBoom ? currentChord.boom : currentChord.boom2)
	else if (newBass)
		ret.push(currentChord.boom)
	const numChordNotes = currentChord.chick.length
	if (type.indexOf('chick') >= 0) {
		for (let i = 0; i < numChordNotes; i++)
			ret.push(currentChord.chick[i])
	}
	switch (type) {
		case 'DO': ret.push(currentChord.chick[0]); break;
		case 'MI': ret.push(currentChord.chick[1]); break;
		case 'SOL': ret.push(extractNote(currentChord,2)); break;
		case 'TI': ret.push(extractNote(currentChord,3)); break;
		case 'TOP': ret.push(extractNote(currentChord,4)); break;
		case 'do': ret.push((currentChord.chick[0] as number)+12); break;
		case 'mi': ret.push((currentChord.chick[1] as number)+12); break;
		case 'sol': ret.push(extractNote(currentChord,2)+12); break;
		case 'ti': ret.push(extractNote(currentChord,3)+12); break;
		case 'top': ret.push(extractNote(currentChord,4)+12); break;
	}
	return ret
}

function extractNote(chord: Chord, index: number): number {
	// This creates an arpeggio note no matter how many notes are in the chord - if it runs out of notes it continues in the next octave
	const octave = Math.floor(index / chord.chick.length)
	const note = chord.chick[index % chord.chick.length] as number
	//console.log(chord.chick, {index, octave, note, index % chord.chick.length)
	return note + octave * 12
}

function parseGChord(gchord: string): string[] {
	// TODO-PER: The spec is more complicated than this but for now this will not try to do anything with error cases like the wrong number of beats.
	const pattern: string[] = []
	for (let i = 0; i < gchord.length; i++) {
		const ch = gchord[i]
		switch(ch) {
			case 'z' : pattern.push(''); break;
			case '2' : pattern.push(''); break; // TODO-PER: This should extend the last note, but that's a small effect
			case 'c' : pattern.push('chick'); break;
			case 'b' : pattern.push('boom&chick'); break;
			case 'f' : pattern.push('boom'); break;
			case 'G' : pattern.push('DO'); break;
			case 'H' : pattern.push('MI'); break;
			case 'I' : pattern.push('SOL'); break;
			case 'J' : pattern.push('TI'); break;
			case 'K' : pattern.push('TOP'); break;
			case 'g' : pattern.push('do'); break;
			case 'h' : pattern.push('mi'); break;
			case 'i' : pattern.push('sol'); break;
			case 'j' : pattern.push('ti'); break;
			case 'k' : pattern.push('top'); break;
		}
	}
	return pattern
}

// This returns an array that has a chord for each 1/8th note position in the current measure
function expandCurrentChords(currentChords: CurrentChord[], num8thNotes: number, beatLength: number): Array<Chord | undefined> {
	const chords: Array<Chord | undefined> = []
	if (currentChords.length === 0)
		return chords

	let currentChord = (currentChords[0] as CurrentChord).chord
	for (let i = 1; i < currentChords.length; i++) {
		const current = currentChords[i] as CurrentChord
		while (chords.length < current.beat) {
			chords.push(currentChord)
		}
		currentChord = current.chord
	}
	while (chords.length < num8thNotes)
		chords.push(currentChord)
	return chords
}

function calcBeat(measureStart: number, currTime: number): number {
	const distanceFromStart = currTime - measureStart;
	return distanceFromStart * 8;
}

ChordTrack.prototype.breakSynonyms = ['break', '(break)', 'no chord', 'n.c.', 'tacet'];

ChordTrack.prototype.basses = {
	'A': 33, 'B': 35, 'C': 36, 'D': 38, 'E': 40, 'F': 41, 'G': 43
};

const chordIntervals: Record<string, number[]> = {
	// unusual chords
	"-addb2": [0, 1, 3, 7],
	"maddb2": [0, 1, 3, 7],
	"addb2": [0, 1, 4, 7],
	"susb2": [0, 1, 7],
	"-add2": [0, 2, 3, 7],
	"madd2": [0, 2, 3, 7],
	"add2": [0, 2, 4, 7],
	"sus2": [0, 2, 7],
	"-7sus2": [0, 2, 7, 10],
	"7sus2": [0, 2, 7, 10],
	"m7sus2": [0, 2, 7, 10],
	"min7sus2": [0, 2, 7, 10],
	"7sus2/9": [0, 2, 7, 10, 14],
	"add#2": [0, 3, 4, 7],
	"-add4": [0, 3, 5, 7],
	"madd4": [0, 3, 5, 7],

	// diminished chords
	"dim": [0, 3, 6],
	"m(b5)": [0, 3, 6],
	"°": [0, 3, 6],
	"˚": [0, 3, 6],
	"-add#4": [0, 3, 6, 7],
	"madd#4": [0, 3, 6, 7],
	"dim7": [0, 3, 6, 9],
	"°7": [0, 3, 6, 9],
	"˚7": [0, 3, 6, 9],
	"-7(b5)": [0, 3, 6, 10],
	"-7b5": [0, 3, 6, 10],
	"m7(b5)": [0, 3, 6, 10],
	"m7b5": [0, 3, 6, 10],
	"ø": [0, 3, 6, 10],
	"ø7": [0, 3, 6, 10],

	// minor chords
	"-": [0, 3, 7],
	"m": [0, 3, 7],
	"-(b6)": [0, 3, 7, 8],
	"-b6": [0, 3, 7, 8],
	"m(b6)": [0, 3, 7, 8],
	"mb6": [0, 3, 7, 8],
	"-6": [0, 3, 7, 9],
	"m6": [0, 3, 7, 9],
	"-6(9)": [0, 3, 7, 9, 14],
	"-6/9": [0, 3, 7, 9, 14],
	"-69": [0, 3, 7, 9, 14],
	"m6(9)": [0, 3, 7, 9, 14],
	"m6/9": [0, 3, 7, 9, 14],
	"m69": [0, 3, 7, 9, 14],
	"-7": [0, 3, 7, 10],
	"m7": [0, 3, 7, 10],
	"-7(b9)": [0, 3, 7, 10, 13],
	"-7b9": [0, 3, 7, 10, 13],
	"-7(9)": [0, 3, 7, 10, 14],
	"-7/9": [0, 3, 7, 10, 14],
	"-9": [0, 3, 7, 10, 14],
	"m7(9)": [0, 3, 7, 10, 14],
	"m7/9": [0, 3, 7, 10, 14],
	"m9": [0, 3, 7, 10, 14],
	"-7(9,11)": [0, 3, 7, 10, 14, 17],
	"-7/9/11": [0, 3, 7, 10, 14, 17],
	"m7(9,11)": [0, 3, 7, 10, 14, 17],
	"m7/9/11": [0, 3, 7, 10, 14, 17],
	"-13": [0, 3, 7, 10, 14, 17, 21],
	"-7(9,11,13)": [0, 3, 7, 10, 14, 17, 21],
	"-7/9/11/13": [0, 3, 7, 10, 14, 17, 21],
	"m13": [0, 3, 7, 10, 14, 17, 21],
	"m7(9,11,13)": [0, 3, 7, 10, 14, 17, 21],
	"m7/9/11/13": [0, 3, 7, 10, 14, 17, 21],
	"-7(9,13)": [0, 3, 7, 10, 14, 21],
	"-7/9/13": [0, 3, 7, 10, 14, 21],
	"m7(9,13)": [0, 3, 7, 10, 14, 21],
	"m7/9/13": [0, 3, 7, 10, 14, 21],
	"-7(11)": [0, 3, 7, 10, 17],
	"-7/11": [0, 3, 7, 10, 17],
	"m7(11)": [0, 3, 7, 10, 17],
	"m7/11": [0, 3, 7, 10, 17],
	"-7(11,13)": [0, 3, 7, 10, 17, 21],
	"-7/11/13": [0, 3, 7, 10, 17, 21],
	"m7(11,13)": [0, 3, 7, 10, 17, 21],
	"m7/11/13": [0, 3, 7, 10, 17, 21],
	"-(maj7)": [0, 3, 7, 11],
	"-7M": [0, 3, 7, 11],
	"-maj7": [0, 3, 7, 11],
	"-∆7": [0, 3, 7, 11],
	"m(maj7)": [0, 3, 7, 11],
	"mM7": [0, 3, 7, 11],
	"min(maj7)": [0, 3, 7, 11],
	"-9+7": [0, 3, 7, 11, 13],
	"-(maj9)": [0, 3, 7, 11, 14],
	"-7M(9)": [0, 3, 7, 11, 14],
	"-maj9": [0, 3, 7, 11, 14],
	"-∆9": [0, 3, 7, 11, 14],
	"m(maj9)": [0, 3, 7, 11, 14],
	"mM9": [0, 3, 7, 11, 14],
	"min(maj9)": [0, 3, 7, 11, 14],
	"-11": [0, 3, 7, 11, 14, 17],
	"m11": [0, 3, 7, 11, 14, 17],
	"-addb9": [0, 3, 7, 13],
	"maddb9": [0, 3, 7, 13],
	"-add9": [0, 3, 7, 14],
	"madd9": [0, 3, 7, 14],
	"-add11": [0, 3, 7, 17],
	"madd11": [0, 3, 7, 17],
	"-add#11": [0, 3, 7, 18],
	"madd#11": [0, 3, 7, 18],

	// altered minor chords
	"-#5": [0, 3, 8],
	"-(#5)": [0, 3, 8],
	"m#5": [0, 3, 8],
	"m(#5)": [0, 3, 8],
	"-7#5": [0, 3, 8, 10],
	"-7(#5)": [0, 3, 8, 10],
	"dim7(b13)": [0, 3, 9, 20],
	"°7(b13)": [0, 3, 9, 20],
	"˚7(b13)": [0, 3, 9, 20],

	// altered major chords
	"add4": [0, 4, 5, 7],
	"maj(b5)": [0, 4, 6],
	"majb5": [0, 4, 6],
	"add#4": [0, 4, 6, 7],
	"7(b5)": [0, 4, 6, 10],
	"7b5": [0, 4, 6, 10],
	"7(b5,b9)": [0, 4, 6, 10, 13],
	"7(b9,b5)": [0, 4, 6, 10, 13],
	"7b5(b9)": [0, 4, 6, 10, 13],
	"7b9,b5": [0, 4, 6, 10, 13],
	"7b9b5": [0, 4, 6, 10, 13],
	"7(b5,b9,b13)": [0, 4, 6, 10, 13, 20],
	"7/b5/b9/b13": [0, 4, 6, 10, 13, 20],
	"7b5/b9/b13": [0, 4, 6, 10, 13, 20],
	"7(b5,b9,13)": [0, 4, 6, 10, 13, 21],
	"7/b5/b9/13": [0, 4, 6, 10, 13, 21],
	"7b5/b9/13": [0, 4, 6, 10, 13, 21],
	"7(9,b5)": [0, 4, 6, 10, 14],
	"7(b5,9)": [0, 4, 6, 10, 14],
	"7b5(9)": [0, 4, 6, 10, 14],
	"9b5": [0, 4, 6, 10, 14],
	"13(b5)": [0, 4, 6, 10, 14, 21],
	"13b5": [0, 4, 6, 10, 14, 21],
	"7(b5,9,13)": [0, 4, 6, 10, 14, 21],
	"7/b5/9/13": [0, 4, 6, 10, 14, 21],
	"7b5/9/13": [0, 4, 6, 10, 14, 21],
	"7#9b5": [0, 4, 6, 10, 15],
	"7(#9,b5)": [0, 4, 6, 10, 15],
	"7(b5,#9)": [0, 4, 6, 10, 15],
	"7b5(#9)": [0, 4, 6, 10, 15],
	"7(b5,#9,b13)": [0, 4, 6, 10, 15, 20],
	"7/b5/#9/b13": [0, 4, 6, 10, 15, 20],
	"7b5/#9/b13": [0, 4, 6, 10, 15, 20],
	"7(b5,#9,13)": [0, 4, 6, 10, 15, 21],
	"7/b5/#9/13": [0, 4, 6, 10, 15, 21],
	"7b5/#9/13": [0, 4, 6, 10, 15, 21],
	"7(b5,b13)": [0, 4, 6, 10, 20],
	"7/b5/b13": [0, 4, 6, 10, 20],
	"7b5/b13": [0, 4, 6, 10, 20],
	"7(b5,13)": [0, 4, 6, 10, 21],
	"7/b5/13": [0, 4, 6, 10, 21],
	"7b5(13)": [0, 4, 6, 10, 21],
	"7b5/13": [0, 4, 6, 10, 21],
	"7M(b5)": [0, 4, 6, 11],
	"maj7(b5)": [0, 4, 6, 11],
	"maj7b5": [0, 4, 6, 11],
	"7M(b5,9)": [0, 4, 6, 11, 14],
	"maj7(b5,9)": [0, 4, 6, 11, 14],
	"maj7b5/9": [0, 4, 6, 11, 14],
	"7M(b5,9,13)": [0, 4, 6, 11, 14, 21],
	"maj7(b5,9,13)": [0, 4, 6, 11, 14, 21],
	"maj7b5/9/13": [0, 4, 6, 11, 14, 21],
	"7M(b5,13)": [0, 4, 6, 11, 21],
	"maj7(b5,13)": [0, 4, 6, 11, 21],
	"maj7b5/13": [0, 4, 6, 11, 21],

	// major chords
	"M": [0, 4, 7],
	"Δ": [0, 4, 7],
	"∆": [0, 4, 7],
	"6": [0, 4, 7, 9],
	"6(9)": [0, 4, 7, 9, 14],
	"6/9": [0, 4, 7, 9, 14],
	"69": [0, 4, 7, 9, 14],
	"6add9": [0, 4, 7, 9, 14],
	"6(9,11)": [0, 4, 7, 9, 14, 17],
	"6/9/11": [0, 4, 7, 9, 14, 17],
	"6911": [0, 4, 7, 9, 14, 17],
	"6(9,#11)": [0, 4, 7, 9, 14, 18],
	"6/9/#11": [0, 4, 7, 9, 14, 18],
	"69#11": [0, 4, 7, 9, 14, 18],
	"6(11)": [0, 4, 7, 9, 17],
	"6/11": [0, 4, 7, 9, 17],
	"611": [0, 4, 7, 9, 17],
	"6#11": [0, 4, 7, 9, 18],
	"6(#11)": [0, 4, 7, 9, 18],
	"6/#11": [0, 4, 7, 9, 18],
	"7": [0, 4, 7, 10],
	"7(b9)": [0, 4, 7, 10, 13],
	"7b9": [0, 4, 7, 10, 13],
	"7(9)": [0, 4, 7, 10, 14],
	"7/9": [0, 4, 7, 10, 14],
	"9": [0, 4, 7, 10, 14],
	"7(9,11)": [0, 4, 7, 10, 14, 17],
	"7/9/11": [0, 4, 7, 10, 14, 17],
	"7(9,11,13)": [0, 4, 7, 10, 14, 17, 21],
	"7/9/11/13": [0, 4, 7, 10, 14, 17, 21],
	"7#11": [0, 4, 7, 10, 14, 18],
	"7(#11)": [0, 4, 7, 10, 14, 18],
	"9#11": [0, 4, 7, 10, 14, 18],
	"9(#11)": [0, 4, 7, 10, 14, 18],
	"(13)": [0, 4, 7, 10, 14, 21],
	"13": [0, 4, 7, 10, 14, 21],
	"7(9,13)": [0, 4, 7, 10, 14, 21],
	"7/9/13": [0, 4, 7, 10, 14, 21],
	"9/13": [0, 4, 7, 10, 14, 21],
	"7#9": [0, 4, 7, 10, 15],
	"7(#9)": [0, 4, 7, 10, 15],
	"7(#9,b13)": [0, 4, 7, 10, 15, 20],
	"7(11)": [0, 4, 7, 10, 17],
	"7/11": [0, 4, 7, 10, 17],
	"7(11,13)": [0, 4, 7, 10, 17, 21],
	"7/11/13": [0, 4, 7, 10, 17, 21],
	"13#11": [0, 4, 7, 10, 18, 21],
	"13(#11)": [0, 4, 7, 10, 18, 21],
	"7(b13)": [0, 4, 7, 10, 20],
	"7b13": [0, 4, 7, 10, 20],
	"7(13)": [0, 4, 7, 10, 21],
	"7/13": [0, 4, 7, 10, 21],
	"7M": [0, 4, 7, 11],
	"maj7": [0, 4, 7, 11],
	"Δ7": [0, 4, 7, 11],
	"∆7": [0, 4, 7, 11],
	"7M(9)": [0, 4, 7, 11, 14],
	"7M/9": [0, 4, 7, 11, 14],
	"maj7(9)": [0, 4, 7, 11, 14],
	"maj7/9": [0, 4, 7, 11, 14],
	"maj9": [0, 4, 7, 11, 14],
	"Δ9": [0, 4, 7, 11, 14],
	"∆9": [0, 4, 7, 11, 14],
	"7M(9,11)": [0, 4, 7, 11, 14, 17],
	"7M/9/11": [0, 4, 7, 11, 14, 17],
	"maj11": [0, 4, 7, 11, 14, 17],
	"maj7(9,11)": [0, 4, 7, 11, 14, 17],
	"maj7/9/11": [0, 4, 7, 11, 14, 17],
	"Δ11": [0, 4, 7, 11, 14, 17],
	"∆11": [0, 4, 7, 11, 14, 17],
	"7M(9,11,13)": [0, 4, 7, 11, 14, 17, 21],
	"7M/9/11/13": [0, 4, 7, 11, 14, 17, 21],
	"maj13": [0, 4, 7, 11, 14, 17, 21],
	"maj7(9,11,13)": [0, 4, 7, 11, 14, 17, 21],
	"maj7/9/11/13": [0, 4, 7, 11, 14, 17, 21],
	"Δ11(13)": [0, 4, 7, 11, 14, 17, 21],
	"Δ13": [0, 4, 7, 11, 14, 17, 21],
	"∆11(13)": [0, 4, 7, 11, 14, 17, 21],
	"7M(9,#11)": [0, 4, 7, 11, 14, 18],
	"7M/9/#11": [0, 4, 7, 11, 14, 18],
	"maj7(9,#11)": [0, 4, 7, 11, 14, 18],
	"maj7/9/#11": [0, 4, 7, 11, 14, 18],
	"maj9#11": [0, 4, 7, 11, 14, 18],
	"maj9(#11)": [0, 4, 7, 11, 14, 18],
	"maj9/#11": [0, 4, 7, 11, 14, 18],
	"Δ9(#11)": [0, 4, 7, 11, 14, 18],
	"7M(9,#11,13)": [0, 4, 7, 11, 14, 18, 21],
	"7M/9/#11/13": [0, 4, 7, 11, 14, 18, 21],
	"maj13#11": [0, 4, 7, 11, 14, 18, 21],
	"maj13(#11)": [0, 4, 7, 11, 14, 18, 21],
	"maj13/#11": [0, 4, 7, 11, 14, 18, 21],
	"Δ13(#11)": [0, 4, 7, 11, 14, 18, 21],
	"∆13(#11)": [0, 4, 7, 11, 14, 18, 21],
	"7M(9,13)": [0, 4, 7, 11, 14, 21],
	"7M/9/13": [0, 4, 7, 11, 14, 21],
	"maj7(9,13)": [0, 4, 7, 11, 14, 21],
	"maj7/9/13": [0, 4, 7, 11, 14, 21],
	"maj9(13)": [0, 4, 7, 11, 14, 21],
	"Δ9(13)": [0, 4, 7, 11, 14, 21],
	"∆9(13)": [0, 4, 7, 11, 14, 21],
	"7M(11)": [0, 4, 7, 11, 17],
	"7M/11": [0, 4, 7, 11, 17],
	"maj7(11)": [0, 4, 7, 11, 17],
	"maj7/11": [0, 4, 7, 11, 17],
	"Δ7(11)": [0, 4, 7, 11, 17],
	"∆7(11)": [0, 4, 7, 11, 17],
	"7M(#11)": [0, 4, 7, 11, 18],
	"7M/#11": [0, 4, 7, 11, 18],
	"maj7(#11)": [0, 4, 7, 11, 18],
	"maj7/#11": [0, 4, 7, 11, 18],
	"Δ7(#11)": [0, 4, 7, 11, 18],
	"∆7(#11)": [0, 4, 7, 11, 18],
	"7M(13)": [0, 4, 7, 11, 21],
	"7M/13": [0, 4, 7, 11, 21],
	"maj7(13)": [0, 4, 7, 11, 21],
	"maj7/13": [0, 4, 7, 11, 21],
	"Δ7(13)": [0, 4, 7, 11, 21],
	"∆7(13)": [0, 4, 7, 11, 21],
	"addb9": [0, 4, 7, 13],
	"add9": [0, 4, 7, 14],
	"add#9": [0, 4, 7, 15],
	"add11": [0, 4, 7, 17],
	"add#11": [0, 4, 7, 18],

	// augmented chords
	"+": [0, 4, 8],
	"aug": [0, 4, 8],
	"+7": [0, 4, 8, 10],
	"7#5": [0, 4, 8, 10],
	"7(#5)": [0, 4, 8, 10],
	"7+5": [0, 4, 8, 10],
	"aug7": [0, 4, 8, 10],
	"7(b9,#5)": [0, 4, 8, 10, 13],
	"7b9#5": [0, 4, 8, 10, 13],
	"9#5": [0, 4, 8, 10, 14],
	"9(#5)": [0, 4, 8, 10, 14],
	"9+5": [0, 4, 8, 10, 14],
	"13#5": [0, 4, 8, 10, 14, 21],
	"13(#5)": [0, 4, 8, 10, 14, 21],
	"7M(#5)": [0, 4, 8, 11],
	"maj7#5": [0, 4, 8, 11],
	"maj7(#5)": [0, 4, 8, 11],
	"7M(#5,9)": [0, 4, 8, 11, 14],
	"maj7#5/9": [0, 4, 8, 11, 14],
	"maj7(#5,9)": [0, 4, 8, 11, 14],
	"maj7#5#11": [0, 4, 8, 11, 18],
	"maj7(#5,#11)": [0, 4, 8, 11, 18],

	// sus4 chords
	"sus": [0, 5, 7],
	"sus4": [0, 5, 7],
	"-7sus4": [0, 5, 7, 10],
	"7sus": [0, 5, 7, 10],
	"7sus4": [0, 5, 7, 10],
	"m7sus4": [0, 5, 7, 10],
	"min7sus4": [0, 5, 7, 10],
	"7sus(b9)": [0, 5, 7, 10, 13],
	"7sus4(b9)": [0, 5, 7, 10, 13],
	"-9sus4": [0, 5, 7, 10, 14],
	"7sus4(9)": [0, 5, 7, 10, 14],
	"7sus4/9": [0, 5, 7, 10, 14],
	"9sus": [0, 5, 7, 10, 14],
	"9sus4": [0, 5, 7, 10, 14],
	"m9sus4": [0, 5, 7, 10, 14],
	"min9sus4": [0, 5, 7, 10, 14],
	"11sus4": [0, 5, 7, 10, 14, 17],
	"13sus4": [0, 5, 7, 10, 14, 21],
	"7sus(#9)": [0, 5, 7, 10, 15],
	"7sus4(#9)": [0, 5, 7, 10, 15],
	"7sus4(11)": [0, 5, 7, 10, 17],
	"7sus4(13)": [0, 5, 7, 10, 21],
	"7Msus": [0, 5, 7, 11],
	"7Msus4": [0, 5, 7, 11],
	"maj7sus": [0, 5, 7, 11],
	"maj7sus4": [0, 5, 7, 11],

	// power chords and unusual chords
	"#4": [0, 6],
	"b5": [0, 6],
	"sus#4": [0, 6, 7],
	"7Msus#4": [0, 6, 11],
	"maj7sus#4": [0, 6, 11],
	"5": [0, 7],
	"11": [0, 7, 10, 14, 17],
	"5(8)": [0, 7, 12],
	"5add8": [0, 7, 12],
	"5(9)": [0, 7, 14],
	"5add9": [0, 7, 14],
	"#5": [0, 8],
	"b6": [0, 8],
}

ChordTrack.prototype.rhythmPatterns = {
	"2/2": ['boom', '', '', '', 'chick', '', '', ''],
	"3/2": ['boom', '', '', '', 'chick', '', '', '', 'chick', '', '', ''],
	"4/2": ['boom', '', '', '', 'chick', '', '', '', 'boom', '', '', '', 'chick', '', '', ''],

	"2/4": ['boom', '', 'chick', ''],
	"3/4": ['boom', '', 'chick', '', 'chick', ''],
	"4/4": ['boom', '', 'chick', '', 'boom', '', 'chick', ''],
	"5/4": ['boom', '', 'chick', '', 'chick', '', 'boom', '', 'chick', ''],
	"6/4": ['boom', '', 'chick', '', 'boom', '', 'chick', '', 'boom', '', 'chick', ''],

	"3/8": ['boom', '', 'chick'],
	"5/8": ['boom', 'chick', 'chick', 'boom', 'chick'],
	"6/8": ['boom', '', 'chick', 'boom', '', 'chick'],
	"7/8": ['boom', 'chick', 'chick', 'boom', 'chick', 'boom', 'chick'],
	"9/8": ['boom', '', 'chick', 'boom', '', 'chick', 'boom', '', 'chick'],
	"10/8": ['boom', 'chick', 'chick', 'boom', 'chick', 'chick', 'boom', 'chick', 'boom', 'chick'],
	"11/8": ['boom', 'chick', 'chick', 'boom', 'chick', 'chick', 'boom', 'chick', 'boom', 'chick', 'chick'],
	"12/8": ['boom', '', 'chick', 'boom', '', 'chick', 'boom', '', 'chick', 'boom', '', 'chick'],
};

// TODO-PER: these are repeated in flattener. Can it be shared?

function timeToRealTime(time: number): number {
	return time / 1000000;
}

function durationRounded(duration: number, tempoChangeFactor: number): number {
	return Math.round(duration * tempoChangeFactor * 1000000) / 1000000;
}

export default ChordTrack;
