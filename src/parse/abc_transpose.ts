//    abc_transpose.ts: Handles the automatic transposition of key signatures, chord symbols, and notes.

import allNotes from './all-notes.ts';
import transposeChordName from './transpose-chord.ts';
import keyAccidentals from '../const/key-accidentals.ts';
import type { KeyAccidental } from '../const/key-accidentals.ts';
import type { AccidentalName, KeyAccidentalName, KeyRoot } from '../data/model.ts';
import type { MultilineVars, ParseKeyAccidental, StandardKey } from './parse-state.ts';

/** The fields of a note's pitch that `note` changes, while the music parser builds it. */
export interface TransposablePitch {
	/** Staff position; 0 is middle C. */
	pitch: number;
	/** The note as written, such as `"^F,"`. */
	name?: string;
	accidental?: AccidentalName | undefined;
}

const keyIndex: Record<string, number> = {
	'C': 0,
	'C#': 1,
	'Db': 1,
	'D': 2,
	'D#': 3,
	'Eb': 3,
	'E': 4,
	'F': 5,
	'F#': 6,
	'Gb': 6,
	'G': 7,
	'G#': 8,
	'Ab': 8,
	'A': 9,
	'A#': 10,
	'Bb': 10,
	'B': 11
};
const newKey = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const newKeyMinor = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

/**
 * The key signature of `keyName`, such as `"F#Dor"`, transposed by the
 * tune's and `localTranspose` half steps. Also sets the transposition
 * fields of `multilineVars` that `note` and `chordName` use. A key that is
 * not in the key table is not transposed: the current key is returned.
 */
function keySignature(multilineVars: MultilineVars, keyName: string, root: KeyRoot, acc: KeyAccidentalName, localTranspose?: number): StandardKey {
	if (multilineVars.clef.type === "perc" || multilineVars.clef.type === "none") {
		const percKey = keyAccidentals(keyName);
		if (!percKey) return multilineVars.key; // A non-standard key, such as HP, stays as it is, as below.
		return { accidentals: percKey, root: root, acc: acc };
	}
	if (!localTranspose) localTranspose = 0;
	multilineVars.localTransposeVerticalMovement = 0;
	multilineVars.localTransposePreferFlats = false;
	const k = keyAccidentals(keyName);
	if (!k) return multilineVars.key; // If the key isn't in the list, it is non-standard. We won't attempt to transpose it.
	multilineVars.localTranspose = (multilineVars.globalTranspose ? multilineVars.globalTranspose : 0) + localTranspose;

	if (!multilineVars.localTranspose)
		return { accidentals: k, root: root, acc: acc };
	multilineVars.globalTransposeOrigKeySig = k;
	if (multilineVars.localTranspose % 12 === 0) {
		multilineVars.localTransposeVerticalMovement = (multilineVars.localTranspose / 12) * 7;
		return { accidentals: k, root: root, acc: acc };
	}

	let baseKey = keyName.charAt(0); // the key name is not empty: it is in the key table
	if (keyName[1] === 'b' || keyName[1] === '#') {
		baseKey += keyName[1];
		keyName = keyName.substring(2);
	} else
		keyName = keyName.substring(1);
	let thisKeyIndex = keyIndex[baseKey]
	const recognized = thisKeyIndex !== undefined
	if (thisKeyIndex === undefined) { // not recognized
		// Either the key sig is "none" or we don't recognize it. Either way we don't change it, and we assume key of C for the purposes of this calculation.
		thisKeyIndex = 0
		baseKey = "C"
		keyName = ""
	}
	let index = thisKeyIndex + multilineVars.localTranspose;
	while (index < 0) index += 12;
	if (index > 11) index = index % 12;
	let newKeyName = (keyName[0] === 'm' ? newKeyMinor[index] : newKey[index]) as string; // index is 0..11
	// A few modes have no key signature in one spelling, such as Db locrian (Ebb major): use the other one, C# locrian.
	if (!keyAccidentals(newKeyName + keyName))
		newKeyName = (keyName[0] === 'm' ? newKey[index] : newKeyMinor[index]) as string;
	const transposedKey = newKeyName + keyName;
	// Every mode is in the key table in one of the two spellings.
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
	const newKeySig = keyAccidentals(transposedKey)!;
	if (newKeySig.length === 0 || newKeySig[0]?.acc === 'flat') // key of C and all keys with flats should have chords with flats
		multilineVars.localTransposePreferFlats = true;
	let distance = transposedKey.charCodeAt(0) - baseKey.charCodeAt(0);
	if (multilineVars.localTranspose > 0) {
		if (distance < 0)
			distance += 7;
		else if (distance === 0) {
			// There's a funny thing that happens when the key changes only an accidental's distance, for instance, from Ab to A.
			// If the distance is positive (we are raising pitch), and the change is higher (that is, Ab -> A), then raise an octave.
			// This test is easier because we know the keys are not equal (or we wouldn't get this far), so if the base key is a flat key, then
			// the transposed key must be higher. Likewise, if the transposed key is sharp, then the base key must be lower. And one
			// of those two things must be true because they are not both natural.
			if (baseKey[1] === '#' ||  transposedKey[1] === 'b')
				distance += 7;
		}
	} else if (multilineVars.localTranspose < 0) {
		if (distance > 0)
			distance -= 7;
		else if (distance === 0) {
			// There's a funny thing that happens when the key changes only an accidental's distance, for instance, from Ab to A.
			// If the distance is negative (we are dropping pitch), and the change is lower (that is, A -> Ab), then drop an octave.
			if (baseKey[1] === 'b' ||  transposedKey[1] === '#')
				distance -= 7;
		}
	}

	if (multilineVars.localTranspose > 0)
		multilineVars.localTransposeVerticalMovement = distance + Math.floor(multilineVars.localTranspose / 12) * 7;
	else
		multilineVars.localTransposeVerticalMovement = distance + Math.ceil(multilineVars.localTranspose / 12) * 7;
	if (recognized)
		// Every name in newKey and newKeyMinor is a letter with an optional `#` or `b`.
		return { accidentals: newKeySig, root: newKeyName[0] as KeyRoot, acc: (newKeyName.length > 1 ? newKeyName[1] : "") as KeyAccidentalName };
	else
		return { accidentals: [], root: root, acc: acc };
}

/** A chord symbol transposed to the current key. */
function chordName(multilineVars: MultilineVars, chord: string): string {
	// An unset transposition or preference is the same as 0 and false to transposeChordName.
	return transposeChordName(chord, multilineVars.localTranspose ?? 0, multilineVars.localTransposePreferFlats ?? false, multilineVars.freegchord)
}

const pitchToLetter = [ 'c', 'd', 'e', 'f', 'g', 'a', 'b' ];
// A quarter tone accidental is not in the table: upstream computes with
// undefined, which gives NaN like the `?? NaN` below, and so no accidental.
function accidentalChange(origPitch: number, newPitch: number, accidental: AccidentalName, origKeySig: KeyAccidental[], newKeySig: StandardKey): [number, number] {
	const origPitchLetter = pitchToLetter[(origPitch + 49) % 7]; // Make sure it is a positive pitch before normalizing.
	let origAccidental = 0;
	for (let i = 0; i < origKeySig.length; i++) {
		const keyAcc = origKeySig[i] as KeyAccidental; // i is in range
		if (keyAcc.note.toLowerCase() === origPitchLetter)
			origAccidental = accidentals[keyAcc.acc] ?? NaN;
	}

	const currentAccidental = accidentals[accidental] ?? NaN;
	const delta = currentAccidental - origAccidental;

	const newPitchLetter = pitchToLetter[(newPitch + 49) % 7]; // Make sure it is a positive pitch before normalizing.
	let newAccidental = 0;
	for (let j = 0; j < newKeySig.accidentals.length; j++) {
		const keyAcc = newKeySig.accidentals[j] as ParseKeyAccidental; // j is in range
		if (keyAcc.note.toLowerCase() === newPitchLetter)
			newAccidental = accidentals[keyAcc.acc] ?? NaN;
	}
	let calcAccidental = delta + newAccidental;
	if (calcAccidental < -2) {
		newPitch--;
		calcAccidental += (newPitchLetter === 'c' || newPitchLetter === 'f') ? 1 : 2;
	}
	if (calcAccidental > 2) {
		newPitch++;
		calcAccidental -= (newPitchLetter === 'b' || newPitchLetter === 'e') ? 1 : 2;
	}
	return [newPitch, calcAccidental];
}

const accidentals: Partial<Record<AccidentalName, number>> = {
	dblflat: -2,
	flat: -1,
	natural: 0,
	sharp: 1,
	dblsharp: 2
};
const accidentals2: Record<string, AccidentalName> = {
	"-2": "dblflat",
	"-1": "flat",
	"0": "natural",
	"1": "sharp",
	"2": "dblsharp"
};
const accidentals3: Record<string, string> = {
	"-2": "__",
	"-1": "_",
	"0": "=",
	"1": "^",
	"2": "^^"
};
//var count = 0
/** Transposes a note's pitch, name and accidental to the current key, in place. */
function note(multilineVars: MultilineVars, el: TransposablePitch): void {
	// the "el" that is passed in has el.name, el.accidental, and el.pitch. "pitch" is the vertical position (0=middle C)
	// localTranspose is the number of half steps
	// localTransposeVerticalMovement is the vertical distance to move.
	//console.log(count++,multilineVars.localTranspose, el)
	if (!multilineVars.localTranspose || multilineVars.clef.type === "perc")
		return;
	const origPitch = el.pitch;
	if (multilineVars.localTransposeVerticalMovement) {
		el.pitch = el.pitch + multilineVars.localTransposeVerticalMovement;
		if (el.name) {
			// The accidental can have two characters, as in "^^F" and "_/B".
			const actual = el.name.replace(/^[_^=/]+/, '')
			const acc = el.name.substring(0, el.name.length - actual.length)
			const p = allNotes.pitchIndex(actual)
			// Past the highest or lowest note, upstream writes "undefined" into the name.
			el.name = acc + String(allNotes.noteName(p+multilineVars.localTransposeVerticalMovement))
		}
	}

	if (el.accidental) {
		// keySignature sets the original key with localTranspose, and the music parser sets the target key at each new line.
		// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
		const ret = accidentalChange(origPitch, el.pitch, el.accidental, multilineVars.globalTransposeOrigKeySig!, multilineVars.targetKey!);
		const letterChange = ret[0] - el.pitch; // the note can move to the next letter, to avoid a triple accidental
		el.pitch = ret[0];
		el.accidental = accidentals2[ret[1]];
		if (el.name) {
			let name = el.name.replace(/[_^=]/g,'');
			if (letterChange)
				name = String(allNotes.noteName(allNotes.pitchIndex(name) + letterChange));
			// Without an accidental (NaN, see accidentalChange), upstream writes "undefined" into the name.
			el.name = String(accidentals3[ret[1]]) + name;
		}
	}

}

const transpose = { keySignature, chordName, note };

export default transpose;
