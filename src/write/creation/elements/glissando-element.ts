// GlissandoElem: a wavy line from one note to another, drawn after the
// notes are placed.
//
// anchor1: the note it starts at.
// anchor2: the note it ends at.
// Drawing sets elemset to the SVG elements drawn for it.

import type AbsoluteElement from './absolute-element.ts';

class GlissandoElem {
	declare type: 'GlissandoElem';
	declare anchor1: AbsoluteElement | undefined;
	declare anchor2: AbsoluteElement | undefined;
	declare elemset?: SVGElement[];

	constructor(anchor1: AbsoluteElement | undefined, anchor2: AbsoluteElement | undefined) {
		this.type = "GlissandoElem";
		this.anchor1 = anchor1; // must have a .x and a .parent property or be null (means starts at the "beginning" of the line - after keysig)
		this.anchor2 = anchor2; // must have a .x property or be null (means ends at the end of the line)
	}
}

export default GlissandoElem;
