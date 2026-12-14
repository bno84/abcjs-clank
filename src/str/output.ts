import keyAccidentals from '../const/key-accidentals.ts';
import type { KeyAccidental } from '../const/key-accidentals.ts';
import { relativeMajor, transposeKey, relativeMode, isLegalMode } from '../const/relative-major.ts';
import transposeChordName from '../parse/transpose-chord.js';
import type { TuneObject } from '../data/abc_tune.ts';
import type { KeySignature, Voice } from '../data/model.ts';

/** A replacement of `abc.substring(start, end)` by `note`. */
interface Change {
	start: number;
	end: number;
	note: string;
}

/** The key that a key is transposed to. */
interface TransposedKey {
	root: string;
	acc: string;
	mode: string;
	accidentals: KeyAccidental[];
}

/** The key fields newKey reads. */
interface KeyName {
	root: string;
	acc: string;
	mode: string;
}

/** Accidentals in effect, by upper case note letter: `"_"`, `"^"` and the like. */
type AccidentalMap = Record<string, string>;

/** A note relative to the key, as parseNote finds it. */
interface ParsedNote {
	/** The accidental as written: "", "=", "_", "__", "^" or "^^". */
	acc?: string;
	/** The letter, upper case. */
	name: string;
	/** Steps from the tonic. */
	pitch: number;
	/** The octave: 3 is the octave from middle C up. */
	oct: number;
	/** Half steps from the note in the key. */
	adj: number;
	/** Whether the accidental is written although the key or measure already has it. */
	courtesy?: boolean;
}

export interface TransposeTestEntryPoints {
	keyAccidentals: typeof keyAccidentals;
	relativeMajor: typeof relativeMajor;
	transposeKey: typeof transposeKey;
	relativeMode: typeof relativeMode;
	transposeChordName: typeof transposeChordName;
}

/**
 * Transpose the ABC of rendered tunes by `steps` half steps and return the
 * new ABC: the key signatures, notes, grace notes and chord symbols change.
 * `abcTune` is the array that renderAbc returns for `abc`.
 */
function strTranspose(abc: unknown, abcTune: "TEST", steps?: unknown): TransposeTestEntryPoints;
function strTranspose(abc: string, abcTune: TuneObject[], steps: number | string): string;
function strTranspose(abcText: unknown, abcTune: TuneObject[] | "TEST", steps: unknown): string | TransposeTestEntryPoints {
	if (abcTune === "TEST") // Backdoor way to get entry points for unit tests
		return { keyAccidentals: keyAccidentals, relativeMajor: relativeMajor, transposeKey: transposeKey, relativeMode: relativeMode, transposeChordName: transposeChordName}
	const abc = abcText as string // the second overload
	const halfSteps = parseInt(String(steps), 10)
	let changes: Change[] = [];
	for (const tune of abcTune)
		changes = changes.concat(transposeOneTune(abc, tune, halfSteps))

	// Reverse sort so that we are replacing strings from the end to the beginning so that the indexes aren't invalidated as we go.
	// (Because voices can be written in different ways we can't count on the notes being encountered in the order they appear in the string.)
	changes = changes.sort(function (a, b) {
		return b.start - a.start
	})
	const output = abc.split('')
	for (const ch of changes) {
		output.splice(ch.start, ch.end - ch.start, ch.note)
	}
	return output.join('')
}

function transposeOneTune(abc: string, abcTune: TuneObject, steps: number): Change[] {
	let changes: Change[] = []

	// Don't transpose bagpipe music - that is a special case and is always a particular key
	const key = abcTune.getKeySignature()
	if (key.root === 'Hp' || key.root === "HP")
		return changes;

	changes = changes.concat(changeAllKeySigs(abc, steps))

	for (const line of abcTune.lines) {
		const staves = line.staff
		if (staves) {
			for (const staff of staves) {
				if (staff.clef.type !== "perc")
					changes = changes.concat(transposeVoices(abc, staff.voices, staff.key, steps))
			}
		}
	}
	return changes
}

function changeAllKeySigs(abc: string, steps: number): Change[] {
	const changes: Change[] = [];
	const arr = abc.split("K:")
	// now each line except the first one will start with whatever is right after "K:"
	let count = (arr[0] ?? '').length
	for (const segment of arr.slice(1)) {
		const match = /^( *)([A-G])([#b]?)( ?)(\w*)/.exec(segment)
		if (match) {
			// These groups always take part in a match.
			const [, spaces = '', root = '', acc = '', space = '', written = ''] = match
			const start = count + 2 + spaces.length // move past the 'K:' and optional white space
			const mode = isLegalMode(written) ? written: ''
			const key = root + acc + space + mode // key name, accidental, optional space, and mode
			const destinationKey = newKey({ root: root, acc: acc, mode: mode }, steps)
			const dest = destinationKey.root + destinationKey.acc + space + destinationKey.mode
			changes.push({ start: start, end: start + key.length, note: dest })
		}
		count += segment.length + 2
	}
	return changes
}

function transposeVoices(abc: string, voices: Voice[], key: KeySignature, steps: number): Change[] {
	let changes: Change[] = [];
	const destinationKey = newKey(key, steps)
	for (const voice of voices) {
		changes = changes.concat(transposeVoice(abc, voice, key.root, createKeyAccidentals(key), destinationKey, steps))
	}
	return changes
}

function createKeyAccidentals(key: KeySignature): AccidentalMap {
	const ret: AccidentalMap = {}
	for (const acc of key.accidentals) {
		if (acc.acc === 'flat')
			ret[acc.note.toUpperCase()] = '_'
		else if (acc.acc === 'sharp')
			ret[acc.note.toUpperCase()] = '^'
	}
	return ret
}

function setLetterDistance(destinationKey: TransposedKey, keyRoot: string, steps: number): number {
	let letterDistance = letters.indexOf(destinationKey.root) - letters.indexOf(keyRoot)
	if (keyRoot === "none")
		letterDistance = letters.indexOf(destinationKey.root)
	if (letterDistance === 0) {
		// This could either be a half step (like Eb => E) or almost an octave (like E => Eb)
		if (steps > 2) // If it is a large leap, then we are going up an octave
			letterDistance += 7
		else if (steps === -12) // If it is a large leap, then we are going down an octave
			letterDistance -= 7
	} else if (steps > 0 && letterDistance < 0)
		letterDistance += 7
	else if (steps < 0 && letterDistance > 0)
		letterDistance -= 7

	if (steps > 12)
		letterDistance += 7
	else if (steps < -12)
		letterDistance -= 7

	return letterDistance
}

function transposeVoice(abc: string, voice: Voice, keyRoot: string, keyAccidentals: AccidentalMap, destinationKey: TransposedKey, steps: number): Change[] {
	const changes: Change[] = []
	let letterDistance = setLetterDistance(destinationKey, keyRoot, steps)

	let measureAccidentals: AccidentalMap = {}
	let transposedMeasureAccidentals: AccidentalMap = {}
	for (const el of voice) {
		// Notes and bars can have chord symbols.
		const chords = 'chord' in el ? el.chord : undefined
		if (chords && 'startChar' in el) {
			for (const ch of chords) {
				if (ch.position === 'default') {
					const prefersFlats = destinationKey.accidentals.length && destinationKey.accidentals[0]?.acc === 'flat'
					let newChord = transposeChordName(ch.name, steps, prefersFlats, true)
					newChord = newChord.replace(/♭/g, "b").replace(/♯/g, "#")
					if (newChord !== ch.name) // If we didn't recognize the chord the input is returned unchanged and there is nothing to replace
						changes.push(replaceChord(abc, el.startChar, el.endChar, newChord))
				}
			}
		}
		if (el.el_type === 'note' && el.pitches) {
			const pitchArray = findNotes(abc,el.startChar, el.endChar)
			//console.log(pitchArray)
			for (const found of pitchArray) {
				const note = parseNote(found.note, keyRoot, keyAccidentals, measureAccidentals)
				if (note.acc)
					measureAccidentals[note.name.toUpperCase()] = note.acc
				const newPitch = transposePitch(note, destinationKey, letterDistance, transposedMeasureAccidentals)
				if (newPitch.acc)
					transposedMeasureAccidentals[newPitch.upper] = newPitch.acc
				changes.push({note:newPitch.acc+newPitch.name, start: found.index, end: found.index+found.note.length})
			}
			if (el.gracenotes) {
				for (const [g, gracenote] of el.gracenotes.entries()) {
					const grace = parseNote(gracenote.name, keyRoot, keyAccidentals, measureAccidentals)
					if (grace.acc)
						measureAccidentals[grace.name.toUpperCase()] = grace.acc
					const newGrace = transposePitch(grace, destinationKey, letterDistance, measureAccidentals)
					if (newGrace.acc)
						transposedMeasureAccidentals[newGrace.upper] = newGrace.acc
					changes.push(replaceGrace(abc, el.startChar, el.endChar, newGrace.acc + newGrace.name, g))
				}
			}
		} else if (el.el_type === "bar") {
			measureAccidentals = {}
			transposedMeasureAccidentals = {}
		} else if (el.el_type === "keySignature") {
			// Only in a drawn tune: drawing renames the "key" items.
			keyRoot = el.root
			keyAccidentals = createKeyAccidentals(el)
			destinationKey = newKey(el, steps)
			letterDistance = setLetterDistance(destinationKey, keyRoot, steps)
		}
	}
	return changes
}

const letters = "CDEFGAB"
const octaves = [",,,,", ",,,", ",,", ",", "", "'", "''", "'''", "''''"]

function newKey(key: KeyName, steps: number): TransposedKey {
	if (key.root === "none") {
		return { root: transposeKey("C", steps), mode: "", acc: "", accidentals: [] }
	}
	const major = relativeMajor(key.root + key.acc + key.mode)
	const newMajor = transposeKey(major, steps)
	const newMode = relativeMode(newMajor, key.mode)
	const acc = keyAccidentals(newMajor)
	// A key that keyAccidentals does not know gives null; upstream then throws where the accidentals are read.
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
	return { root: newMode.charAt(0), mode: key.mode, acc: newMode.charAt(1), accidentals: acc! }
}

function transposePitch(note: ParsedNote, key: TransposedKey, letterDistance: number, measureAccidentals: AccidentalMap): { acc: string; name: string; upper: string } {
	// Depending on what the current note and new note are, the octave might have changed
	// The letterDistance is how far the change is to see if we passed "C" when transposing.

	const pitch = note.pitch
	const origDistFromC = letters.indexOf(note.name)
	const root = letters.indexOf(key.root)
	const index = (root + pitch) % 7
	// if the note crosses "c" then the octave changes, so that is true of "B" when going up one step, "A" and "B" when going up two steps, etc., and reverse when going down.
	let newDistFromC = origDistFromC + letterDistance
	let oct = note.oct
	while (newDistFromC > 6) {
		oct++
		newDistFromC -= 7
	}
	while (newDistFromC < 0) {
		oct--
		newDistFromC += 7
	}

	// Undefined when the key's root is not a single letter, such as a transposed
	// `K:none` with root "Db". Upstream then writes "undefined" or throws.
	let name = letters[index] as string

	let acc = '';
	let adj = note.adj
	// the amount of adjustment depends on the key - if there is a sharp in the key sig, then -1 is a natural, if there isn't, then -1 is a flat.
	let keyAcc = '=';
	for (const keyAccidental of key.accidentals) {
		if (keyAccidental.note.toLowerCase() === name.toLowerCase()) {
			adj = adj + (keyAccidental.acc === 'flat' ? -1 : 1)
			keyAcc = (keyAccidental.acc === 'flat' ? '_' : '^')
			break;
		}
	}
	switch (adj) {
		case -2: acc = "__"; break;
		case -1: acc = "_"; break;
		case 0: acc = "="; break;
		case 1: acc = "^"; break;
		case 2: acc = "^^"; break;
		case -3: {
			// This requires a triple flat, so bump down the pitch and try again
			let newName = letters[letters.indexOf(note.name) - 1]
			let newOct = note.oct
			if (!newName) {
				newName = "B"
				newOct--
			}
			const newNote: ParsedNote = {
				pitch: note.pitch - 1,
				oct: newOct,
				name: newName,
				adj: newName === "B" || newName === "E" ? note.adj + 1 : note.adj + 2,
			}
			return transposePitch(newNote, key, letterDistance + 1, measureAccidentals)
		}
		case 3: {
			// This requires a triple sharp, so bump up the pitch and try again
			let newName = letters[letters.indexOf(note.name) + 1]
			let newOct = note.oct
			if (!newName) {
				newName = "C"
				newOct++
			}
			const newNote: ParsedNote = {
				pitch: note.pitch + 1,
				oct: newOct,
				name: newName,
				adj: newName === "C" || newName === "F" ? note.adj - 1 : note.adj - 2,
			}
			return transposePitch(newNote, key, letterDistance + 1, measureAccidentals)
		}
	}
	if ((measureAccidentals[name] === acc || (!measureAccidentals[name] && acc === keyAcc)) && !note.courtesy)
		acc = ""

	switch (oct) {
		case 0: name = name + ",,,"; break;
		case 1: name = name + ",,"; break;
		case 2: name = name + ","; break;
		// case 3: it is already correct
		case 4: name = name.toLowerCase(); break;
		case 5: name = name.toLowerCase() + "'"; break;
		case 6: name = name.toLowerCase() + "''"; break;
		case 7: name = name.toLowerCase() + "'''"; break;
		case 8: name = name.toLowerCase() + "''''"; break;
	}
	if (oct > 4)
		name = name.toLowerCase();

	return { acc: acc, name: name, upper: name.toUpperCase() }
}

const regPitch = /([_^=]*)([A-Ga-g])([,']*)/
const regOptionalNote = /([_^=]*[A-Ga-g][,']*)?(\d*\/*\d*)?([><\-)]*)?/
//var regSpace = /(\s*)$/
//var regOptionalSpace = /(\s*)/

// This the relationship of the note to the tonic and an octave. So what is returned is a distance in steps from the tonic and the amount of adjustment from
// a normal scale. That is - in the key of D an F# is two steps from the tonic and no adjustment. A G# is three steps from the tonic and one half-step higher.
// I don't think there is any adjustment needed for minor keys since the adjustment is based on the key signature and the accidentals.
function parseNote(note: string, keyRoot: string, keyAccidentals: AccidentalMap, measureAccidentals: AccidentalMap): ParsedNote {
	const root = keyRoot === "none" ? 0 : letters.indexOf(keyRoot)
	// The notes come from findNotes and the parser, so they match; upstream throws a TypeError otherwise.
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
	const reg = regPitch.exec(note)!
	// reg[1] : "__", "_", "", "=", "^", or "^^"
	// reg[2] : A-G a-g
	// reg[3] : commas or apostrophes
	// All three groups take part in a match.
	const [, written = '', letter = '', octave = ''] = reg
	const name = letter.toUpperCase()
	let pos = letters.indexOf(name) - root;
	if (pos < 0) pos += 7
	let oct = octaves.indexOf(octave)
	if (name === letter) // See if it is a capital letter and subtract an octave if so.
		oct--;
	const currentAcc = measureAccidentals[name] || keyAccidentals[name] || "=" //  use the key accidentals if they exist, but override with the measure accidentals, and if neither of them exist, use a natural.
	return { acc: written, name: name, pitch: pos, oct: oct, adj: calcAdjustment(written, keyAccidentals[name], measureAccidentals[name]), courtesy: written === currentAcc }
}

function findNotes(abc: string, start: number, end: number): Array<{ note: string; index: number }> {
	// TODO-PER: I thought this regex should have found all the notes and ignored the chords and decorations but it didn't: /(?:"[^"]+")*(?:![^!]+!)*([_^=]*)([A-Ga-g])([,']*)/g
	const note = abc.substring(start, end);

	// Since the regex will also find "c", "d", and "a" in `!coda!`, we need to filter them
	let array
	const ignoreBlocks: Array<{ start: number; end: number }> = []
	const regChord = /("[^"]+")+/g
	while ((array = regChord.exec(note)) !== null) {
		ignoreBlocks.push({start: regChord.lastIndex-array[0].length, end: regChord.lastIndex})
	}
	const regDec = /(![^!]+!)+/g
	while ((array = regDec.exec(note)) !== null) {
		ignoreBlocks.push({start: regDec.lastIndex-array[0].length, end: regDec.lastIndex})
	}

	const ret: Array<{ note: string; index: number }> = []
	// Define the regex each time because it is stateful
	const regPitch = /([_^=]*)([A-Ga-g])([,']*)/g
	while ((array = regPitch.exec(note)) !== null) {
		let found = false
		for (const block of ignoreBlocks) {
			if (regPitch.lastIndex >= block.start && regPitch.lastIndex <= block.end)
				found = true
		}
		if (!found)
			ret.push({note: array[0], index: start + regPitch.lastIndex-array[0].length})
	}

	return ret
}

// function replaceNote(abc, start, end, newPitch, oldPitch, index) {
// 	var note = abc.substring(start, end);
// 	// Try single note first
// 	var match = note.match(new RegExp(regNote.source + regSpace.source));
// 	if (match) {
// 		var noteLen = match[1].length;
// 		var trailingLen = match[2].length + match[3].length + match[4].length;
// 		var leadingLen = end - start - noteLen - trailingLen;
// 		start += leadingLen;
// 		end -= trailingLen;
// 	} else {
// 		// Match chord
// 		var regPreBracket = /([^\[]*)/;
// 		var regOpenBracket = /\[/;
// 		var regCloseBracket = /\-?](\d*\/*\d*)?([\>\<\-\)]*)/;
// 		var regChord = new RegExp(
// 			regPreBracket.source +
// 			regOpenBracket.source +
// 			"(?:" + regOptionalNote.source + "\\s*){1,8}" +
// 			regCloseBracket.source +
// 			regSpace.source
// 		);
// 		match = note.match(regChord);
// 		if (match) {
// 			var beforeChordLen = match[1].length + 1; // text before + '['
// 			var chordBody = note.slice(match[1].length + 1, note.lastIndexOf("]"));
// 			// Collect notes inside chord
// 			var chordNotes = [];
// 			var regNoteWithSpace = new RegExp(regOptionalNote.source + "\\s*", "g");
// 			for (const m of chordBody.matchAll(regNoteWithSpace)) {
// 				let noteText = m[0].trim();
// 				if (noteText !== "") {
// 					chordNotes.push({ text: noteText, index: m.index });
// 				}
// 			}
// 			if (index >= chordNotes.length) {
// 				throw new Error("Chord index out of range for chord: " + note);
// 			}
// 			var chosen = chordNotes[index];
// 			// Preserve duration and tie
// 			let mDurTie = chosen.text.match(/^(.+?)(\d+\/?\d*)?(-)?$/);
// 			let pitchPart = mDurTie ? mDurTie[1] : chosen.text;
// 			let durationPart = mDurTie && mDurTie[2] ? mDurTie[2] : "";
// 			let tiePart = mDurTie && mDurTie[3] ? mDurTie[3] : "";
// 			// Replace note keeping duration and tie
// 			newPitch = newPitch + durationPart + tiePart;
// 			start += beforeChordLen + chosen.index;
// 			end = start + chosen.text.length;
// 		}
// 	}
// 	return {
// 		start: start,
// 		end: end,
// 		note: newPitch
// 	};
// }

function replaceGrace(abc: string, start: number, end: number, newGrace: string, index: number): Change {
	const note = abc.substring(start, end)
	// I don't know how to capture more than one note, so I'm separating them. There is a limit of the number of notes in a chord depending on the repeats I have here, but it is unlikely to happen in real music.
	const regOpenBrace = /\{/
	const regCloseBrace = /\}/
	const regPreBrace = /([^{]*)/
	const regPreNote = /(\/*)/
	const match = new RegExp(regPreBrace.source + regOpenBrace.source + regPreNote.source + regOptionalNote.source +
		regPreNote.source + regOptionalNote.source + regPreNote.source + regOptionalNote.source + regPreNote.source + regOptionalNote.source +
		regPreNote.source + regOptionalNote.source + regPreNote.source + regOptionalNote.source + regPreNote.source + regOptionalNote.source +
		regPreNote.source + regOptionalNote.source + regCloseBrace.source).exec(note)
	if (match) {
		// This will match all notes inside a grace symbol
		// Get the number of chars used by the previous graces
		let count = 1 + (match[1] ?? '').length // one character for the open brace, and whatever comes before the brace
		for (let i = 0; i < index; i++) { // index is the iteration through the chord. This function gets called for each one.
			count += (match[i * 3 + 2] ?? '').length
			count += (match[i * 3 + 3] ?? '').length
			count += (match[i * 3 + 4] ?? '').length
			count += (match[i * 3 + 5] ?? '').length
		}
		count += (match[index * 3 + 2] ?? '').length
		start += count
		let endLen = (match[index * 3 + 3] ?? '').length
		endLen += (match[index * 3 + 4] ?? '').length
		endLen += (match[index * 3 + 5] ?? '').length

		end = start + endLen
	}
	return { start: start, end: end, note: newGrace }
}

function replaceChord(abc: string, start: number, end: number, newChord: string): Change {
	// Isolate the chord and just replace that
	// The chords come from the parser, so they match; upstream throws a TypeError otherwise.
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
	const match = /([^"]+)?(".+")+/.exec(abc.substring(start, end))!
	const [, before, quoted = ''] = match // the second group always takes part
	if (before)
		start += before.length
	end = start + quoted.length
	// leave the quote in, so skip one more
	return { start: start + 1, end: end - 1, note: newChord }
}

function calcAdjustment(thisAccidental: string, keyAccidental: string | undefined, measureAccidental: string | undefined): number {
	if (!thisAccidental && measureAccidental) {
		// There was no accidental on this note, but there was earlier in the measure, so we'll use that
		thisAccidental = measureAccidental
	}
	if (!thisAccidental)
		return 0; // there is no deviation from the key.

	switch (keyAccidental) {
		case undefined:
			switch (thisAccidental) {
				case '__': return -2;
				case '_': return -1;
				case '=': return 0;
				case '^': return 1;
				case '^^': return 2;
				default: return 0; // this should never happen
			}
		case '_':
			switch (thisAccidental) {
				case '__': return -1;
				case '_': return 0;
				case '=': return 1;
				case '^': return 2;
				case '^^': return 3;
				default: return 0; // this should never happen
			}
		case '^':
			switch (thisAccidental) {
				case '__': return -3;
				case '_': return -2;
				case '=': return -1;
				case '^': return 0;
				case '^^': return 1;
				default: return 0; // this should never happen
			}
	}
	return 0// this should never happen
}

export default strTranspose;
