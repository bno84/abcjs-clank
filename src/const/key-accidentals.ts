import { relativeMajor } from './relative-major.ts';

// One accidental of a key signature. The case of `note` gives the octave it is drawn in.
export interface KeyAccidental { acc: 'sharp' | 'flat'; note: string }

const key1sharp: KeyAccidental = { acc: 'sharp', note: 'f' };
const key2sharp: KeyAccidental = { acc: 'sharp', note: 'c' };
const key3sharp: KeyAccidental = { acc: 'sharp', note: 'g' };
const key4sharp: KeyAccidental = { acc: 'sharp', note: 'd' };
const key5sharp: KeyAccidental = { acc: 'sharp', note: 'A' };
const key6sharp: KeyAccidental = { acc: 'sharp', note: 'e' };
const key7sharp: KeyAccidental = { acc: 'sharp', note: 'B' };
const key1flat: KeyAccidental = { acc: 'flat', note: 'B' };
const key2flat: KeyAccidental = { acc: 'flat', note: 'e' };
const key3flat: KeyAccidental = { acc: 'flat', note: 'A' };
const key4flat: KeyAccidental = { acc: 'flat', note: 'd' };
const key5flat: KeyAccidental = { acc: 'flat', note: 'G' };
const key6flat: KeyAccidental = { acc: 'flat', note: 'c' };
const key7flat: KeyAccidental = { acc: 'flat', note: 'F' };

const keys: Record<string, KeyAccidental[]> = {
	'C#': [key1sharp, key2sharp, key3sharp, key4sharp, key5sharp, key6sharp, key7sharp],
	'F#': [key1sharp, key2sharp, key3sharp, key4sharp, key5sharp, key6sharp],
	'B': [key1sharp, key2sharp, key3sharp, key4sharp, key5sharp],
	'E': [key1sharp, key2sharp, key3sharp, key4sharp],
	'A': [key1sharp, key2sharp, key3sharp],
	'D': [key1sharp, key2sharp],
	'G': [key1sharp],
	'C': [],
	'F': [key1flat],
	'Bb': [key1flat, key2flat],
	'Eb': [key1flat, key2flat, key3flat],
	'Cm': [key1flat, key2flat, key3flat],
	'Ab': [key1flat, key2flat, key3flat, key4flat],
	'Db': [key1flat, key2flat, key3flat, key4flat, key5flat],
	'Gb': [key1flat, key2flat, key3flat, key4flat, key5flat, key6flat],
	'Cb': [key1flat, key2flat, key3flat, key4flat, key5flat, key6flat, key7flat],

	// The following are not in the 2.0 spec, but seem normal enough.
	// TODO-PER: These SOUND the same as what's written, but they aren't right
	'A#': [key1flat, key2flat],
	'B#': [],
	'D#': [key1flat, key2flat, key3flat],
	'E#': [key1flat],
	'G#': [key1flat, key2flat, key3flat, key4flat],
	'none': [],
};

function keyAccidentals(key: string): KeyAccidental[] | null {
	const newKey = keys[relativeMajor(key)]
	if (!newKey) // If we don't recognize the key then there is no change
		return null
	return newKey.map(accidental => ({ ...accidental })) // copies the caller may change
}

export default keyAccidentals;
