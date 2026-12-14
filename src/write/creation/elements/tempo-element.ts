//    abc_tempo_element.js: Definition of the TempoElement class.

import type { TempoProperties } from '../../../data/model.ts';
import AbsoluteElement from './absolute-element.ts';
import type { EngravedItem } from './absolute-element.ts';
import RelativeElement from './relative-element.ts';

/** A tempo: a tempo voice item, or the tune's tempo. The element sets its type to "tempo". */
export type EngravedTempo = TempoProperties & EngravedItem;

/**
 * createNoteHead, as the tempo element calls it: for a glyph, so it returns a
 * note head. Typed here until create-note-head is TypeScript.
 */
export type CreateNoteHead = (abselem: AbsoluteElement, c: string, pitchelem: { verticalPos: number },
	options: { dir: 'up'; flag: string | undefined; dot: number; scale: number }) => { notehead: RelativeElement };

class TempoElement {
	declare type: 'TempoElement';
	declare tempo: EngravedTempo;
	declare tuneNumber: number;
	declare totalHeightInPitches: number;
	declare tempoHeightAbove: number;
	declare pitch: number | undefined;
	/** The note of the "note = bpm" part, if shown. */
	declare note?: AbsoluteElement;
	declare x?: number;
	// Set by the absolute element it is added to, and by the layout.
	declare parent?: AbsoluteElement;
	declare top?: number;
	declare bottom?: number;

	constructor(tempo: EngravedTempo, tuneNumber: number, createNoteHead: CreateNoteHead) {
		this.type = "TempoElement";
		this.tempo = tempo;
		this.tempo.type = "tempo"; /// TODO-PER: this should be set earlier, in the parser, probably.
		this.tuneNumber = tuneNumber;
		// TODO: can these two properties be merged?
		this.totalHeightInPitches = 6;
		this.tempoHeightAbove = this.totalHeightInPitches;
		this.pitch = undefined; // This will be set later
		if (this.tempo.duration && !this.tempo.suppressBpm) {
			this.note = this.createNote(createNoteHead, tempo, tuneNumber);
		}
	}

	setX(x: number): void {
		this.x = x;
	}

	createNote(createNoteHead: CreateNoteHead, tempo: EngravedTempo, tuneNumber: number): AbsoluteElement {
		const temposcale = 0.75;
		// Only called for a tempo with a duration.
		const duration = (tempo.duration as number[])[0] as number; // TODO when multiple durations
		const absElem = new AbsoluteElement(tempo, duration, 1, 'tempo', tuneNumber);
		// There aren't an infinite number of note values, but we are passed a float, so just in case something is off upstream,
		// merge all of the in between points.
		let dot;
		let flag;
		let note: string;
		if (duration <= 1 / 32) { note = "noteheads.quarter"; flag = "flags.u32nd"; dot = 0; }
		else if (duration <= 1 / 16) { note = "noteheads.quarter"; flag = "flags.u16th"; dot = 0; }
		else if (duration <= 3 / 32) { note = "noteheads.quarter"; flag = "flags.u16nd"; dot = 1; }
		else if (duration <= 1 / 8) { note = "noteheads.quarter"; flag = "flags.u8th"; dot = 0; }
		else if (duration <= 3 / 16) { note = "noteheads.quarter"; flag = "flags.u8th"; dot = 1; }
		else if (duration <= 1 / 4) { note = "noteheads.quarter"; dot = 0; }
		else if (duration <= 3 / 8) { note = "noteheads.quarter"; dot = 1; }
		else if (duration <= 1 / 2) { note = "noteheads.half"; dot = 0; }
		else if (duration <= 3 / 4) { note = "noteheads.half"; dot = 1; }
		else if (duration <= 1) { note = "noteheads.whole"; dot = 0; }
		else if (duration <= 1.5) { note = "noteheads.whole"; dot = 1; }
		else if (duration <= 2) { note = "noteheads.dbl"; dot = 0; }
		else { note = "noteheads.dbl"; dot = 1; }

		const ret = createNoteHead(absElem, note, { verticalPos: 0 }, // This is just temporary: we'll offset the vertical positioning when we get the actual vertical spot.
			{ dir: "up", flag: flag, dot: dot, scale: temposcale });
		const tempoNote = ret.notehead;
		absElem.addHead(tempoNote);
		let stem: RelativeElement;
		if (note !== "noteheads.whole" && note !== "noteheads.dbl") {
			const p1 = 1 / 3 * temposcale;
			const p2 = 5 * temposcale;
			const dx = tempoNote.dx + tempoNote.w;
			const width = -0.6;
			stem = new RelativeElement(null, dx, 0, p1, { "type": "stem", "pitch2": p2, linewidth: width });
			absElem.addRight(stem);
		}
		return absElem;
	}
}

export default TempoElement;
