import type { KeyAccidental } from '../../const/key-accidentals.ts';
import { noteToMidi, midiToNote } from '../../synth/note-to-midi.ts';

/**
 * 
 * Note structure for Tabs
 * 
 */


class TabNote {
	declare pitch: number;
	declare pitchAltered: number;
	declare name: string;
	declare acc: number;
	declare isSharp: boolean;
	declare isKeySharp: boolean;
	declare isDouble: boolean;
	declare isAltered: boolean;
	declare isFlat: boolean;
	declare isKeyFlat: boolean;
	declare natural: boolean | null;
	declare quarter: string | null;
	declare isLower: boolean;
	declare hasComma: number;
	declare isQuoted: number;

constructor(note: string, clefTranspose?: number) {
	//console.log("INIT/RENDER TabNote constructor")
	let pitch = noteToMidi(note)
	if (clefTranspose)
		pitch += clefTranspose
	let newNote = midiToNote(pitch);
	let isFlat = false;
	let isSharp = false;
	let natural: boolean | null = null;
	let quarter: string | null = null;
	let isDouble = false;
	let acc = 0;

	if (note.startsWith('_')) {
		isFlat = true;
		acc = -1;
		// check quarter flat
		if (note[1] == '/') {
			isFlat = false;
			quarter = "v";
			acc = 0;
		} else if (note[1] == '_') {
			// double flat
			isDouble = true;
			acc -= 1;
		}
	} else if (note.startsWith('^')) {
		isSharp = true;
		acc = 1;
		// check quarter sharp
		if (note[1] == '/') {
			isSharp = false;
			quarter = "^";
			acc = 0;
		} else if (note[1] == '^') {
			// double sharp
			isDouble = true;
			acc += 1;
		}
	} else if (note.startsWith('=')) {
		natural = true;
		acc = 0;
	}
	const isAltered = isFlat || isSharp || (quarter != null);
	if (isAltered || natural) {
		if ((quarter != null) || (isDouble)) {
			newNote = note.slice(2);
		} else {
			newNote = note.slice(1);
		}
	}
	const hasComma = (newNote.match(/,/g) || []).length;
	const hasQuote = (newNote.match(/'/g) || []).length;

	this.pitch = pitch
	this.pitchAltered = 0
	this.name = newNote;
	this.acc = acc;
	this.isSharp = isSharp;
	this.isKeySharp = false;
	this.isDouble = isDouble;
	this.isAltered = isAltered;
	this.isFlat = isFlat;
	this.isKeyFlat = false;
	this.natural = natural;
	this.quarter = quarter;
	this.isLower = (this.name == this.name.toLowerCase());
	this.name = (this.name[0] as string).toUpperCase();
	this.hasComma = hasComma;
	this.isQuoted = hasQuote;
}

sameNoteAs(note: TabNote): boolean {
	//console.log("INIT TabNote sameNoteAs")
	return note.pitch === this.pitch
}

isLowerThan(note: TabNote): boolean {
	//console.log("INIT TabNote isLowerThan")
	return note.pitch > this.pitch
}

checkKeyAccidentals(accidentals: KeyAccidental[] | null | undefined, measureAccidentals: Record<string, string | undefined>): void {
	//console.log("RENDER TabNote checkKeyAccidentals")
	if (this.isAltered || this.natural)
		return
	if (measureAccidentals[this.name.toUpperCase()]) {
		switch (measureAccidentals[this.name.toUpperCase()]) {
			case "__": this.acc = -2; this.pitchAltered = -2; return;
			case "_": this.acc = -1; this.pitchAltered = -1; return;
			case "=": this.acc = 0; this.pitchAltered = 0; return;
			case "^": this.acc = 1; this.pitchAltered = 1; return;
			case "^^": this.acc = 2; this.pitchAltered = 2; return;
		}
	} else if (accidentals) {
		const curNote = this.name;
		for (let iii = 0; iii < accidentals.length; iii++) {
			const curAccidentals = accidentals[iii] as KeyAccidental;
			if (curNote == curAccidentals.note.toUpperCase()) {
				if (curAccidentals.acc == 'flat') {
					this.acc = -1;
					this.isKeyFlat = true;
					this.pitchAltered = -1
				}
				if (curAccidentals.acc == 'sharp') {
					this.acc = 1;
					this.isKeySharp = true;
					this.pitchAltered = 1
				}
			}
		}
	}
}

getAccidentalEquiv(): TabNote {
	//console.log("TabNote getAccidentalEquiv")
	let cloned = cloneNote(this);
	if (cloned.isSharp || cloned.isKeySharp) {
		cloned = cloned.nextNote();
		cloned.isFlat = true;
		cloned.isSharp = false;
		cloned.isKeySharp = false;
	} else if (cloned.isFlat || cloned.isKeyFlat) {
		cloned = cloned.prevNote();
		cloned.isSharp = true;
		cloned.isFlat = false;
		cloned.isKeyFlat = false;
	}
	return cloned;
}


nextNote(): TabNote {
	//console.log("INIT TabNote nextNote")
	const note = midiToNote(this.pitch + 1 + this.pitchAltered)
	return new TabNote(note)
}

prevNote(): TabNote {
	//console.log("TabNote prevNote")
	const note = midiToNote(this.pitch - 1 + this.pitchAltered)
	return new TabNote(note)
}

emitNoAccidentals(): string {
	//console.log("TabNote emitNoAccidentals")
	let returned = this.name;
	if (this.isLower) {
		returned = returned.toLowerCase();
	}
	for (let ii = 0; ii < this.isQuoted; ii++) {
		returned += "'";
	}
	for (let jj = 0; jj < this.hasComma; jj++) {
		returned += ",";
	}
	return returned;
}

emit(): string {
	//console.log("INIT/RENDER TabNote emit")
	let returned = this.name;
	if (this.isSharp || this.isKeySharp) {
		returned = '^' + returned;
		if (this.isDouble) {
			returned = '^' + returned;
		}
	}
	if (this.isFlat || this.isKeyFlat) {
		returned = '_' + returned;
		if (this.isDouble) {
			returned = '_' + returned;
		}
	}
	if (this.quarter) {
		if (this.quarter == "^") {
			returned = "^/" + returned;
		} else {
			returned = "_/" + returned;
		}
	}
	if (this.natural) {
		returned = '=' + returned;
	}
	for (let ii = 1; ii <= this.hasComma; ii++) {
		returned += ',';
	}

	if (this.isLower) {
		returned = returned.toLowerCase();
		for (let jj = 1; jj <= this.isQuoted; jj++) {
			returned += "'";
		}
	}
	return returned;
}

}

function cloneNote(self: TabNote): TabNote {
	const newNote = self.name;
	const newTabNote = new TabNote(newNote);
	newTabNote.pitch = self.pitch;
	newTabNote.hasComma = self.hasComma;
	newTabNote.isLower = self.isLower;
	newTabNote.isQuoted = self.isQuoted;
	newTabNote.isSharp = self.isSharp;
	newTabNote.isKeySharp = self.isKeySharp;
	newTabNote.isFlat = self.isFlat;
	newTabNote.isKeyFlat = self.isKeyFlat;
	return newTabNote;
}

export default TabNote;
