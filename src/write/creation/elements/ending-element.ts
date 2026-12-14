//    abc_ending_element.js: Definition of the EndingElement class.

// EndingElem: the bracket and number of a first or second ending.
//
// text: the text at the top left, such as "1".
// anchor1: the bar line it starts at, or null to start at the beginning of the line.
// anchor2: the bar line it ends at, or null to end at the end of the line.
// The layout sets its pitch, and drawing sets elemset.

import type RelativeElement from './relative-element.ts';

class EndingElem {
	declare type: 'EndingElem';
	declare text: string;
	declare anchor1: RelativeElement | null;
	declare anchor2: RelativeElement | null;
	declare endingHeightAbove: number;
	declare pitch: number | undefined;
	declare elemset?: Array<SVGElement | null | undefined>;

	constructor(text: string, anchor1: RelativeElement | null, anchor2: RelativeElement | null) {
		this.type = "EndingElem";
		this.text = text; // text to be displayed top left
		this.anchor1 = anchor1; // must have a .x property or be null (means starts at the "beginning" of the line - after keysig)
		this.anchor2 = anchor2; // must have a .x property or be null (means ends at the end of the line)
		this.endingHeightAbove = 5;
		this.pitch = undefined; // This will be set later
	}
}

export default EndingElem;
