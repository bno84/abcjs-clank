const allPitches = [
	'C,,,', 'D,,,', 'E,,,', 'F,,,', 'G,,,', 'A,,,', 'B,,,',
	'C,,', 'D,,', 'E,,', 'F,,', 'G,,', 'A,,', 'B,,',
	'C,', 'D,', 'E,', 'F,', 'G,', 'A,', 'B,',
	'C', 'D', 'E', 'F', 'G', 'A', 'B',
	'c', 'd', 'e', 'f', 'g', 'a', 'b',
	"c'", "d'", "e'", "f'", "g'", "a'", "b'",
	"c''", "d''", "e''", "f''", "g''", "a''", "b''",
	"c'''", "d'''", "e'''", "f'''", "g'''", "a'''", "b'''",
];

/** The index of a note name such as `"C,"` or `"c'"`, counted in steps from `C,,,`; -1 if it is not one. */
function pitchIndex(noteName: string): number {
	return allPitches.indexOf(noteName)
}

/** The note name at a pitchIndex; undefined out of range. */
function noteName(pitchIndex: number): string | undefined {
	return allPitches[pitchIndex]
}

const allNotes = { pitchIndex, noteName };

export default allNotes;
