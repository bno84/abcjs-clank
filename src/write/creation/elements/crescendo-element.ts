//    abc_crescendo_element.js: Definition of the CrescendoElem class.

// CrescendoElem: a crescendo or diminuendo hairpin between two notes.
//
// anchor1: the note it starts at, or null to start at the beginning of the line.
// anchor2: the note it ends at, or null to end at the end of the line.
// dir: "<" for a crescendo, ">" for a diminuendo.
// positioning: "above" to put it above the staff, otherwise it goes below.
// The layout sets its pitch, and drawing sets elemset.

import type AbsoluteElement from './absolute-element.ts';

class CrescendoElem {
	declare type: 'CrescendoElem';
	declare anchor1: AbsoluteElement | null | undefined;
	declare anchor2: AbsoluteElement | null | undefined;
	declare dir: '<' | '>';
	declare dynamicHeightAbove?: number;
	declare dynamicHeightBelow?: number;
	declare pitch: number | undefined;
	declare elemset?: SVGElement[];

	constructor(anchor1: AbsoluteElement | null | undefined, anchor2: AbsoluteElement | null | undefined, dir: '<' | '>', positioning: string | undefined) {
		this.type = "CrescendoElem";
		this.anchor1 = anchor1; // must have a .x and a .parent property or be null (means starts at the "beginning" of the line - after keysig)
		this.anchor2 = anchor2; // must have a .x property or be null (means ends at the end of the line)
		this.dir = dir; // either "<" or ">"
		if (positioning === 'above')
			this.dynamicHeightAbove = 6;
		else
			this.dynamicHeightBelow = 6;
		this.pitch = undefined; // This will be set later
	}
}

export default CrescendoElem;
