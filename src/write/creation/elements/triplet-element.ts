//    abc_triplet_element.js: Definition of the TripletElem class.

// TripletElem: the number, and maybe a bracket, over a tuplet.
//
// number: the number to show, such as 3.
// anchor1: the note head of the first note.
// options.flatBeams: whether beams are drawn flat.
// The engraver adds the notes in between with middleNote, and the last note with
// setCloseAnchor. The layout sets where the number and bracket go.

import type { PlacedRelativeElement } from './relative-element.ts';
import type RelativeElement from './relative-element.ts';

class TripletElem {
	declare type: 'TripletElem';
	declare anchor1: PlacedRelativeElement;
	declare anchor2?: PlacedRelativeElement;
	declare number: number;
	/** The class for the duration of the first note, as in "d0-125". */
	declare durationClass: string;
	/** The notes in between; the layout uses them and then deletes them. */
	declare middleElems?: RelativeElement[];
	/** Whether the beams are flat; the layout uses it and then deletes it. */
	declare flatBeams?: boolean | undefined;
	declare endingHeightAbove?: number;
	// Set by the layout.
	declare hasBeam?: boolean;
	declare up?: boolean;
	declare startNote?: number;
	declare endNote?: number;
	declare xTextPos?: number;
	declare yTextPos?: number;
	declare top?: number;
	declare bottom?: number;

	constructor(number: number, anchor1: PlacedRelativeElement, options: { flatBeams?: boolean | undefined }) {
		this.type = "TripletElem";
		this.anchor1 = anchor1; // must have a .x and a .parent property or be null (means starts at the "beginning" of the line - after key signature)
		this.number = number;
		this.durationClass = ('d' + (Math.round(anchor1.parent.durationClass * 1000) / 1000)).replace(/\./, '-');
		this.middleElems = []; // This is to calculate the highest interior pitch. It is used to make sure that the drawn bracket never crosses a really high middle note.
		this.flatBeams = options.flatBeams;
	}

	isClosed(): boolean {
		return !!this.anchor2;
	}

	middleNote(elem: RelativeElement): void {
		this.middleElems?.push(elem);
	}

	setCloseAnchor(anchor2: PlacedRelativeElement): void {
		this.anchor2 = anchor2;
		// TODO-PER: This used to be just for beamed triplets but it looks like bracketed triplets need extra room, too. The only one that doesn't is stem down and beamed
		//if (this.anchor1.parent.beam)
		if (!this.anchor1.parent.beam || this.anchor1.stemDir === 'up')
			this.endingHeightAbove = 4;
	}
}

export default TripletElem;
