import parseCommon from '../parse/abc_common.ts';
import type { VoiceItemBar } from '../data/model.ts';
import type { SequenceElement, SequenceInstrument, SequenceKey, SequenceMeter, SequencePitch, SequenceTempo, SequenceVoice } from './abc_midi_sequencer.ts';

/** A marker of a bar that matters for the repeats. */
type Section =
	{ type: 'startRepeat', index: number, end?: number } |
	{ type: 'endRepeat', index: number } |
	{ type: 'startEnding', index: number, endings: number[] };

/** A span of the voice, by index. `end` is unset until the span is closed. */
interface Span {
	start: number;
	end?: number;
}

/** The common part of a repeat and its endings, by ending number. A plain repeat has an empty `endings`. */
interface RepeatInstruction {
	common: Span;
	endings?: Array<Span | undefined>;
}

/** Collects the repeat bars of a voice while the sequencer builds it, and writes the repeats out. */
class Repeats {
	declare sections: Section[];
	declare addBar: (elem: VoiceItemBar, voiceNumber?: number) => void;
	declare resolveRepeats: () => SequenceVoice;

constructor(voice: SequenceVoice) {
	this.sections = [{type: 'startRepeat', index: -1}]

	this.addBar = (elem) => {
		// Record the "interesting" parts for analysis at the end.
		const thisIndex = voice.length - 1
		const isStartRepeat = elem.type === "bar_left_repeat" || elem.type === "bar_dbl_repeat"
		const isEndRepeat = elem.type === "bar_right_repeat" || elem.type === "bar_dbl_repeat"
		const startEnding = elem.startEnding ? startEndingNumbers(elem.startEnding) : undefined
		if (isEndRepeat) {
			// If there are two endRepeats in a row, that is a notation error, but we'll recover by pretending there was a startRepeat right before it.
			if (this.sections.length > 0 && (this.sections[this.sections.length-1] as Section).type === 'endRepeat')
				this.sections.push({type: "startRepeat", index: (this.sections[this.sections.length-1] as Section).index})
			this.sections.push({type: "endRepeat", index: thisIndex})
		}
		if (startEnding)
			this.sections.push({type:"startEnding", index: thisIndex, endings: startEnding})
		if (isStartRepeat)
			this.sections.push({type:"startRepeat", index: thisIndex})
	}

	this.resolveRepeats = () => {
		// this.sections contain all the interesting bars - start and end repeats.
		let e: number

		// There may be one last set of events after the last interesting bar, so capture that now.
		const lastSection = this.sections[this.sections.length-1] as Section
		const lastElement = voice.length-1
		if (lastSection.type === 'startRepeat')
			lastSection.end = lastElement
		else if (lastSection.index+1 < lastElement)
			this.sections.push({type: "startRepeat", index: lastSection.index+1})

		// console.log(voice.map((el,index) => {
		// 	return JSON.stringify({i: index, t: el.el_type, p: el.pitches ? el.pitches[0].name: undefined})
		// }).join("\n"))

		// console.log(this.sections.map(s => JSON.stringify(s)).join("\n"))
		if (this.sections.length < 2)
			return voice // If there are no repeats then don't bother copying anything

		// Go through all the markers and turn that into an array of sets of sections in order.
		// The output is repeatInstructions. If "endings" is not present, then the common section should just
		// be copied once. If "endings" is present but is empty, that means it is a plain repeat without
		// endings so the common section is copied twice. If "endings" contains items, then copy the
		// common section followed by each ending in turn. If the last item in "endings" is -1, then
		// the common section should be copied one more time but there isn't a corresponding ending for it.
		const repeatInstructions: RepeatInstruction[] = [] // { common: { start: number, end: number }, endings: Array<{start:number, end:number> }
		let currentRepeat: RepeatInstruction | null = null
		for (let i = 0; i < this.sections.length; i++) {
			const section = this.sections[i] as Section
			//var end = i < this.sections.length-1 ? this.sections[i+1].index : lastElement
			switch (section.type) {
				case "startRepeat":
					if (currentRepeat) {
						if (!currentRepeat.common.end)
							currentRepeat.common.end = section.index
						if (currentRepeat.endings) {
							for (e = 0; e < currentRepeat.endings.length; e++) {
								const openEnding = currentRepeat.endings[e]
								if (openEnding && !openEnding.end && openEnding.start !== section.index)
									openEnding.end = section.index
							}
						}
						// If the last event was an end repeat, then there is one more repeat of just the common area. (Only when there are ending markers - otherwise it is already taken care of.)
						if ((this.sections[i-1] as Section).type === 'endRepeat' && currentRepeat.endings && currentRepeat.endings.length)
							currentRepeat.endings[currentRepeat.endings.length] = { start: -1, end: -1}

						repeatInstructions.push(currentRepeat)
					}

					// if there is a gap between the last event and this start, then
					// insert those items.
					if (currentRepeat) {
						// The common part is closed by now.
						let lastUsed = currentRepeat.common.end as number
						if (currentRepeat.endings) {
							for (e = 0; e < currentRepeat.endings.length; e++) {
								const usedEnding = currentRepeat.endings[e]
								if (usedEnding)
									lastUsed = Math.max(lastUsed, usedEnding.end as number)
							}
						}

						if (lastUsed < section.index - 1) {
							//console.log("gap", voice.slice(lastUsed+1, section.index))
							repeatInstructions.push({common: {start: lastUsed+1, end: section.index}})
						}
					}
					currentRepeat = { common: { start: section.index} }
					break;
				case "startEnding": {
					if (currentRepeat) {
						if (!currentRepeat.common.end)
							currentRepeat.common.end = section.index
						if (!currentRepeat.endings)
							currentRepeat.endings = []
						for (e = 0; e < section.endings.length; e++)
							currentRepeat.endings[section.endings[e] as number] = {start: section.index+1}
					}
					break;
				}
				case "endRepeat":
					if (currentRepeat) {
						if (!currentRepeat.endings)
							currentRepeat.endings = []
						if (currentRepeat.endings.length > 0) {
							for (e = 0; e < currentRepeat.endings.length; e++) {
								const unclosedEnding = currentRepeat.endings[e]
								if (unclosedEnding && !unclosedEnding.end)
									unclosedEnding.end = section.index
							}
						}
						if (!currentRepeat.common.end)
							// This is a repeat that doesn't have first and second endings
							currentRepeat.common.end = section.index
					}
					break;
			}
		}
		if (currentRepeat) {
			if (!currentRepeat.common.end)
				currentRepeat.common.end = lastElement
			if (currentRepeat.endings) {
				for (e = 0; e < currentRepeat.endings.length; e++) {
					const lastEnding = currentRepeat.endings[e]
					if (lastEnding && !lastEnding.end)
						lastEnding.end = lastElement
				}
			}
			repeatInstructions.push(currentRepeat)
		}
		// for (var x = 0; x < repeatInstructions.length; x++) {
		// 	console.log(JSON.stringify(repeatInstructions[x]))
		// }

		const output: SequenceVoice = []
		let lastEnd = -1
		for (let r = 0; r < repeatInstructions.length; r++) {
			const instructions = repeatInstructions[r] as RepeatInstruction
			if (!instructions.endings) {
				duplicateSpan(voice, output, instructions.common.start, instructions.common.end as number)
			} else if (instructions.endings.length === 0) {
				// this is when there is no endings specified - it is just a repeat
				duplicateSpan(voice, output, instructions.common.start, instructions.common.end as number)
				duplicateSpan(voice, output, instructions.common.start, instructions.common.end as number)
			} else {
				for (e = 0; e < instructions.endings.length; e++) {
					const ending = instructions.endings[e]
					if (ending) { // this is a sparse array so skip the empty ones
						duplicateSpan(voice, output, instructions.common.start, instructions.common.end as number)
						if (ending.start > 0) {
							duplicateSpan(voice, output, ending.start, ending.end as number)
						}
						lastEnd = Math.max(lastEnd, ending.end as number)
					}
				}
			}
		}
		return output
	}
}
}

function duplicateSpan(input: SequenceVoice, output: SequenceVoice, start: number, end: number) {
	//console.log("dup", {start, end})
	if (start < 0) start = 0
	// If there is a bar at the end of a line and a bar to start the next line, it would be duplicated.
	if (output.length > 0 && (input[start] as SequenceElement).el_type === 'bar' && (output[output.length-1] as SequenceElement).el_type === 'bar')
		start++

	for (let i = start; i <= end; i++) {
		// If there is a beginning element, it might be duplicated.
		let index;
		let skip = false
		const item = input[i] as SequenceElement
		if (item.el_type === 'key' || item.el_type === 'meter' || item.el_type === 'tempo' || item.el_type === 'instrument') {
			index = output.length-1
			while (index >= 0 && (output[index] as SequenceElement).el_type !== item.el_type)
				index--
			if (index >= 0) {
				// The loop above found one of the same type.
				const earlier = output[index] as SequenceElement
				if (item.el_type === 'key' && areKeysEqual(item, earlier as SequenceKey)) {
					skip = true
				} else if (item.el_type === 'meter' && item.num === (earlier as SequenceMeter).num && item.den === (earlier as SequenceMeter).den) {
					skip = true
				} else if (item.el_type === 'instrument' && item.program === (earlier as SequenceInstrument).program) {
					skip = true
				} else if (item.el_type === 'tempo' && item.qpm === (earlier as SequenceTempo).qpm) {
					skip = true
				}
			}
		}
		if (!skip)
			output.push(duplicateItem(item))
	}
}

function duplicateItem(src: SequenceElement): SequenceElement {
	const item = Object.assign({},src);
	if (item.el_type === 'note' && item.pitches)
		item.pitches = parseCommon.cloneArray(item.pitches as SequencePitch[]);
	return item
}

function areKeysEqual(el1: SequenceKey, el2: SequenceKey): boolean {
	if (!el1.accidentals || !el2.accidentals)
		return false // this shouldn't happen, but if so, we don't want to skip the element

	return JSON.stringify(el1.accidentals) === JSON.stringify(el2.accidentals)
}

function startEndingNumbers(startEnding: string): number[] {
	// The ending can be in four different types: "random-string", "number", "number-number", "number,number"
	// If we don't get a number out of it then we will just skip the ending - we don't know what to do with it.
	const nums: number[] = []
	let ending: number, endings: string[], i: number;
	if (startEnding.indexOf(',') > 0) {
		endings = startEnding.split(',')
		for (i = 0; i < endings.length; i++) {
			ending = parseInt(endings[i] as string,10)
			if (ending > 0) {
				nums.push(ending)
			}
		}
	} else if (startEnding.indexOf('-') > 0) {
		endings = startEnding.split('-')
		const se = parseInt(endings[0] as string,10)
		const ee = parseInt(endings[1] as string,10)
		for (i = se; i <= ee; i++) {
			nums.push(i)
		}
	} else {
		ending = parseInt(startEnding,10)
		if (ending > 0) {
			nums.push(ending)
		}
	}
	return nums
}

export default Repeats;
