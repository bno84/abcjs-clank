import { noteToMidi } from '../../synth/note-to-midi.ts';
import TabNote from './tab-note.ts';
import tabNotes from './tab-notes.ts';
import type { TabNoteList } from './tab-notes.ts';
import type { KeyAccidental } from '../../const/key-accidentals.ts';
import type { NotePitch } from '../../data/model.ts';
import type { StringTabPlugin } from './tab-string.ts';

/** Where a note goes on the instrument: the fret `num` on string `str`, counted from the top. */
export interface TabPosition {
	/** The fret; "?" when the note is not on the instrument. */
	num: number | string;
	str: number;
	note: TabNote;
	/** The grace notes before this note. */
	graces?: TabPosition[];
}

/** The tab numbers of a note or chord and its grace notes. */
export interface TabNumbers {
	notes: TabPosition[] | null;
	graces: TabPosition[] | null;
	error: string | null;
}

/** The strings of the instrument, each with its notes. When the tuning is invalid there is an `error`. */
type StringList = TabNoteList[] & { error?: string };

function buildCapo(self: StringPatterns): string[] {
	const capoTuning: string[] = [];
	const tuning = self.tuning;
	if (self.capo > 0) {
		for (let iii = 0; iii < tuning.length; iii++) {
			let curNote = new TabNote(tuning[iii] as string);
			for (let jjj = 0; jjj < self.capo; jjj++) {
				curNote = curNote.nextNote();
			}
			capoTuning[iii] = curNote.emit();
		}
	}
	return capoTuning;
}

function buildPatterns(self: StringPatterns): StringList {
	const strings: StringList = [];
	let tuning = self.tuning;
	if (self.capo > 0) {
		tuning = self.capoTuning as string[];
	}
	let pos = tuning.length - 1;
	for (let iii = 0; iii < tuning.length; iii++) {
		let nextNote = self.highestNote; // highest handled note
		if (iii != tuning.length - 1) {
			nextNote = tuning[iii + 1] as string;
		}
		const stringNotes = tabNotes(tuning[iii] as string, nextNote);
		if (stringNotes.error) {
			// The caller only looks at the error.
			return stringNotes as unknown as StringList;
		}
		strings[pos--] = stringNotes;
	}
	return strings;
}


function buildSecond(first: StringPatterns): TabNoteList[] {
	const seconds: TabNoteList[] = [];
	seconds[0] = [];
	const strings = first.strings;
	for (let iii = 1; iii < strings.length; iii++) {
		seconds[iii] = strings[iii - 1] as TabNoteList;
	}
	return seconds;
}

function sameString(self: StringPatterns, chord: TabPosition[]): void {
	for (let jjjj = 0; jjjj < chord.length - 1; jjjj++) {
		let curPos = chord[jjjj] as TabPosition;
		let nextPos = chord[jjjj + 1] as TabPosition;
		if (curPos.str == nextPos.str) {
			// same String
			// => change lower pos 
			if (curPos.str == self.strings.length - 1) {
				// Invalid tab Chord position for instrument
				curPos.num = "?";
				nextPos.num = "?";
				return;
			}
			// change lower pitch on lowest string
			if ((nextPos.num as number) < (curPos.num as number)) {
				nextPos.str++;
				nextPos = noteToNumber(self,
					nextPos.note,
					nextPos.str,
					self.secondPos,
					(self.strings[nextPos.str] as TabNoteList).length
				) as TabPosition; // null breaks the next step, as upstream does (see UPSTREAM-BUGS.md)
			} else {
				curPos.str++;
				curPos = noteToNumber(self,
					curPos.note,
					curPos.str,
					self.secondPos,
					(self.strings[curPos.str] as TabNoteList).length
				) as TabPosition; // null breaks the next step, as upstream does (see UPSTREAM-BUGS.md)
			}
			// update table
			chord[jjjj] = curPos;
			chord[jjjj + 1] = nextPos;
		}
	}
}

function handleChordNotes(self: StringPatterns, notes: NotePitch[]): TabPosition[] {
	const retNotes: TabPosition[] = [];
	for (let iiii = 0; iiii < notes.length; iiii++) {
		const pitch = notes[iiii] as NotePitch;
		if (pitch.endTie)
			continue;
		const note = new TabNote(pitch.name, self.clefTranspose);
		note.checkKeyAccidentals(self.accidentals, self.measureAccidentals)
		const curPos = toNumber(self, note);
		retNotes.push(curPos);
	}
	sameString(self, retNotes);
	return retNotes;
}

function noteToNumber(self: StringPatterns, note: TabNote, stringNumber: number, secondPosition: TabNoteList[] | undefined, firstSize: number): TabPosition | null {
	let strings = self.strings;
	note.checkKeyAccidentals(self.accidentals, self.measureAccidentals);
	if (secondPosition) {
		strings = secondPosition;
	}
	const noteName = note.emitNoAccidentals();
	let num = (strings[stringNumber] as TabNoteList).indexOf(noteName);
	let acc = note.acc;
	if (num != -1) {
		if (secondPosition) {
			num += firstSize;
		}
		if ((note.isFlat || note.acc == -1) && (num == 0)) {
			// flat on 0 pos => previous string 7th position
			const noteEquiv = note.getAccidentalEquiv();
			stringNumber++;
			num = (strings[stringNumber] as TabNoteList).indexOf(noteEquiv.emit());
			acc = 0;
		}
		return {
			num: (num + acc),
			str: stringNumber,
			note: note
		};
	}
	return null;
}

function toNumber(self: StringPatterns, note: TabNote): TabPosition {
	if (note.isAltered || note.natural) {
		let acc: string | undefined;
		if (note.isFlat) {
			if (note.isDouble)
				acc = "__"
			else
				acc = "_"
		} else if (note.isSharp) {
			if (note.isDouble)
				acc = "^^"
			else
				acc = "^"
		} else if (note.natural)
			acc = "="
		self.measureAccidentals[note.name.toUpperCase()] = acc
	}
	for (let i = self.stringPitches.length - 1; i >= 0; i--) {
		if (note.pitch + note.pitchAltered >= (self.stringPitches[i] as number)) {
			let num = note.pitch + note.pitchAltered - (self.stringPitches[i] as number)
			if (note.quarter === '^') num -= 0.5
			else if (note.quarter === "v") num += 0.5
			return {
				num: Math.round(num),
				str: self.stringPitches.length - 1 - i, // reverse the strings because string 0 is on the bottom
				note: note
			}
		}
	}
	return {
		num: "?",
		str: self.stringPitches.length - 1,
		note: note,
	};
}

/**
 * Common patterns for all string instruments
 */
class StringPatterns {
	declare linePitch: number;
	declare highestNote: string;
	declare measureAccidentals: Record<string, string | undefined>;
	declare capo: number;
	declare transpose: number;
	declare tuning: string[];
	declare stringPitches: number[];
	declare capoTuning?: string[];
	declare strings: StringList;
	declare secondPos: TabNoteList[];
	/** The key's accidentals; set when the line's key signature is built. */
	declare accidentals?: KeyAccidental[] | null;
	/** The octave shift of the clef; set when the line's clef is built. */
	declare clefTranspose?: number;

	constructor(plugin: StringTabPlugin) {
		//console.log("INIT StringPatterns constructor")
		const tuning = plugin.tuning;
		const capo = plugin.capo;
		const highestNote = plugin.params.highestNote;
		this.linePitch = plugin.linePitch;
		this.highestNote = "a'";
		if (highestNote) {
			// override default
			this.highestNote = highestNote;
		}
		this.measureAccidentals = {}
		this.capo = 0;
		if (capo) {
			this.capo = parseInt(String(capo), 10);
		}
		this.transpose = plugin.transpose ? plugin.transpose : 0
		this.tuning = tuning;
		this.stringPitches = []
		for (let i = 0; i < this.tuning.length; i++) {
			const pitch = noteToMidi(this.tuning[i] as string) + this.capo
			this.stringPitches.push(pitch)
		}
		if (this.capo > 0) {
			this.capoTuning = buildCapo(this);
		}
		this.strings = buildPatterns(this);
		if (this.strings.error) {
			plugin.setError(this.strings.error);
			plugin.inError = true;
			return;
		}
		// second position pattern per string
		this.secondPos = buildSecond(this);
	}

	stringToPitch(stringNumber: number): number {
		const startingPitch = 5.3;
		const bottom = this.strings.length - 1;
		return startingPitch + ((bottom - stringNumber) * this.linePitch);
	}

	notesToNumber(notes: NotePitch[] | null, graces: NotePitch[] | null | undefined): TabNumbers {
		let retNotes: TabPosition[] | null = null;
		if (notes) {
			retNotes = [];
			if (notes.length > 1) {
				retNotes = handleChordNotes(this, notes);
			} else {
				const first = notes[0] as NotePitch;
				if (!first.endTie) {
					const note = new TabNote(first.name, this.clefTranspose);
					note.checkKeyAccidentals(this.accidentals, this.measureAccidentals)
					retNotes.push(toNumber(this, note));
				}
			}
		}
		let retGraces: TabPosition[] | null = null;
		if (graces) {
			retGraces = [];
			for (let iiii = 0; iiii < graces.length; iiii++) {
				const note = new TabNote((graces[iiii] as NotePitch).name, this.clefTranspose);
				note.checkKeyAccidentals(this.accidentals, this.measureAccidentals)
				retGraces.push(toNumber(this, note));
			}
		}

		return {
			notes: retNotes,
			graces: retGraces,
			error: null
		};
	}

	toString(): string {
		const arr: string[] = []
		for (let i = 0; i < this.tuning.length; i++) {
			let str = (this.tuning[i] as string).replace(/,/g, '').replace(/'/g, '').toUpperCase();
			if (str[0] === '_') str = str[1] + 'b '
			else if (str[0] === '^') str = str[1] + "# "
			arr.push(str)
		}
		return arr.join('');
	}

	tabInfos(plugin: StringTabPlugin): string {
		let name = plugin.params.label;
		if (name) {
			const tunePos = name.indexOf('%T');
			if (tunePos != -1) {
				let tuning = this.toString();
				if (plugin.capo && plugin.capo > 0) {
					tuning += ' capo:' + plugin.capo;
				}
				name = name.replace('%T', tuning);
			}
			return name;
		}
		return '';
	}

	// MAE 27 Nov 2023
	suppress(plugin: StringTabPlugin): boolean {
		const suppress = plugin.params.suppress;
		if (suppress) {
			return true;
		}
		return false;
	}
	// MAE 27 Nov 2023 End
}

export default StringPatterns;
