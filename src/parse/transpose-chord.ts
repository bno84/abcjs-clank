const sharpChords = ['C', 'C♯', 'D', "D♯", 'E', 'F', "F♯", 'G', 'G♯', 'A', 'A♯', 'B'];
const flatChords = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const sharpChordsFree = ['C', 'C#', 'D', "D#", 'E', 'F', "F#", 'G', 'G#', 'A', 'A#', 'B'];
const flatChordsFree = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Transpose a chord symbol such as `"F#m7/C#"` by `steps` half steps. The
 * root and the bass note change; chords that are not recognized are returned
 * as they are. `freeGCchord` spells accidentals as `#` and `b` instead of `♯`
 * and `♭`.
 */
function transposeChordName(chord: string, steps: number, preferFlats: boolean, freeGCchord: boolean): string {
	if (!steps || (steps % 12 === 0)) // The chords are the same if it is an exact octave change.
		return chord;

	// There are two things in the chord that might need to be transposed:
	// The chord will start with a letter from A-G, and might have one accidental after it.
	// That accidental might be an actual sharp or flat char, or it might be a pound sign or lower case "b".
	// Then there is a bunch of stuff that isn't transposed and should just be copied. That is stuff like "7" and more complicated chords.
	// But there is one other exception: right after a slash there will be a bass note and possibly an accidental. That should also be transposed.

	while (steps < 0) steps += 12;
	if (steps > 11) steps = steps % 12;

	// (chord name w/accidental) (a bunch of stuff) (/) (bass note) (anything else)
	const match = chord.match(/^([A-G][b#♭♯]?)([^/]+)?\/?([A-G][b#♭♯]?)?(.+)?/)
	if (!match)
		return chord; // We don't recognize the format of the chord, so skip it.
	const name = match[1] as string // the first group always matches
	const extra1 = match[2]
	const bass = match[3]
	const extra2 = match[4]
	let index = sharpChords.indexOf(name)
	if (index < 0)
		index = flatChords.indexOf(name)
	if (index < 0)
		index = sharpChordsFree.indexOf(name)
	if (index < 0)
		index = flatChordsFree.indexOf(name)
	if (index < 0)
		return chord; // This should never happen, but if we can't find the chord just bail.	

	index += steps
	index = index % 12

	chord = chordAt(index, preferFlats, freeGCchord)

	const isDim = extra1 && (extra1.indexOf('dim') >= 0 || extra1.indexOf('°') >= 0)
	//console.log(isDim, chord, extra1)
	// We never want A#dim or D#dim
	if (isDim && chord === 'A#') chord = 'Bb'
	if (isDim && chord === 'D#') chord = 'Eb'
	if (isDim && chord === 'A♯') chord = 'B♭'
	if (isDim && chord === 'D♯') chord = 'E♭'

	if (extra1)
		chord += extra1

	if (bass) {
		index = sharpChords.indexOf(bass)
		if (index < 0)
			index = flatChords.indexOf(bass)
		if (index < 0)
			index = sharpChordsFree.indexOf(bass)
		if (index < 0)
			index = flatChordsFree.indexOf(bass)
		chord += '/'
		if (index >= 0) {
			index += steps
			index = index % 12
			chord += chordAt(index, preferFlats, freeGCchord)
		} else
			chord += bass; // Don't know what to do so do nothing
	}

	if (extra2)
		chord += extra2

	return chord;
}

// The note name at `index`, 0 to 11 from C, in the spelling that the options ask for.
function chordAt(index: number, preferFlats: boolean, freeGCchord: boolean): string {
	let names: string[]
	if (preferFlats) {
		if (freeGCchord) names = flatChordsFree
		else names = flatChords
	} else {
		if (freeGCchord) names = sharpChordsFree
		else names = sharpChords
	}
	return names[index] as string // the callers reduce the index to 0..11
}

export default transposeChordName;
