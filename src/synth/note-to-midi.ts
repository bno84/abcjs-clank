const accidentals: Record<string, number> = {
	"__": -2,
	"_": -1,
	"_/": -0.5,
	"=": 0,
	"": 0,
	"^/": 0.5,
	"^": 1,
	"^^": 2
}

const notesInOrder = ['C', '-', 'D', '-', 'E', 'F', '-', 'G', '-', 'A', '-', 'B', 'c', '-', 'd', '-', 'e', 'f', '-', 'g', '-', 'a', '-', 'b']

function noteToMidi(note: string): number {
	const reg = note.match(/([_^/]*)([ABCDEFGabcdefg])(,*)('*)/)
	if (reg && reg.length === 5) {
		const acc = accidentals[reg[1] as string] as number
		const pitch = notesInOrder.indexOf(reg[2] as string)
		const octave = (reg[4] as string).length - (reg[3] as string).length
		return 48 + pitch + acc + octave * 12;
	}
	return 0;
}

function midiToNote(midiIn: number | string): string {
	const midi = parseInt(midiIn as string, 10) // TODO-PER: not sure how to handle quarter sharps and flats, so strip them for now.
	let octave = Math.floor(midi / 12)
	const pitch = midi % 12
	let name = notesInOrder[pitch] as string
	if (name === '-') {
		name = '^' + (notesInOrder[pitch-1] as string)
	}
	
	if (octave > 4) {
		name = name.toLowerCase()
		octave -= 5
		while (octave > 0) {
			name += "'"
			octave--
		}
	} else {
		while (octave < 4) {
			name += ','
			octave++
		}
	}	
	return name
}

export { noteToMidi, midiToNote };
