import highlight from '../interactive/highlight.js';
import unhighlight from '../interactive/unhighlight.js';
import type Svg from '../svg.ts';
import type { SvgAttributes } from '../svg.ts';

// The elements of the tune that the user can select, in the order that they
// were drawn. Each one has:
//   absEl: the absolute element that it is drawn for. An element that is
//     drawn alone, such as a slur or a title, gets a small one made by
//     wrapSvgEl, with the type of the element and its range of characters.
//   svgEl: the SVG element that is selected.
//   isDraggable: true for notes and tab numbers.
//   staffPos: where the staff of the element is on the page, if it is on one.
// The selectTypes option decides which of them can be selected: true for all
// of them, false for none, a list of types, or undefined for the notes and tab
// numbers only.
//
// The methods are:
//   add(absEl, svgEl, isNoteOrTabNumber, staffPos): adds an element if canSelect
//     allows its type. It marks the SVG element with a data-index that is the
//     element's place in the list, and with tabindex 0 if it can be selected.
//   canSelect(absEl): tells if an absolute element can be selected, by the
//     selectTypes option and the type of the element that it was drawn for.
//   wrapSvgEl(abcelem, el): adds an element that was drawn alone, such as a slur,
//     an ending or a title, by making an absolute element for it.
//   getElements(): the list, for the interactive code.

/** What `wrapSvgEl` makes the absolute element's item of; an absolute element's item has the first three. */
export interface SelectableItem {
	el_type?: string | undefined;
	startChar?: number | undefined;
	endChar?: number | undefined;
	name?: string | undefined;
	text?: string | undefined;
	decoration?: string | undefined;
}

/** Where the staff of an element is on the page. */
export interface StaffPos { top: number; zero: number; height: number }

/** An absolute element, or what `wrapSvgEl` makes of an element drawn alone. */
export interface SelectableAbsEl {
	tuneNumber: number;
	abcelem: SelectableItem;
	elemset?: Array<SVGElement | null | undefined> | undefined;
	highlight(klass?: string, color?: string): void;
	unhighlight(klass?: string, color?: string): void;
}

export interface Selectable { absEl: SelectableAbsEl; svgEl: SVGElement; isDraggable: boolean; staffPos?: StaffPos }

/** The `selectTypes` option, as described above. */
export type SelectTypes = boolean | string[] | undefined;

class Selectables {
	declare elements: Selectable[];
	declare paper: Svg;
	declare tuneNumber: number;
	declare selectTypes: SelectTypes;

	constructor(paper: Svg, selectTypes: SelectTypes, tuneNumber: number) {
		this.elements = [];
		this.paper = paper;
		this.tuneNumber = tuneNumber;
		this.selectTypes = selectTypes;
	}

	getElements(): Selectable[] {
		return this.elements;
	}

	add(absEl: SelectableAbsEl, svgEl: SVGElement | null | undefined, isNoteOrTabNumber: boolean, staffPos?: StaffPos): void {
		if (!this.canSelect(absEl))
			return;
		let params: SvgAttributes;
		if (this.selectTypes === undefined)
			params = { selectable: "false", "data-index": this.elements.length }; // This is the old behavior.
		else
			params = { selectable: "true", tabindex: 0, "data-index": this.elements.length };
		// An element that was not drawn is not expected here; as before, it fails in setAttributeOnElement.
		const el = svgEl as SVGElement;
		this.paper.setAttributeOnElement(el, params);
		const sel: Selectable = { absEl: absEl, svgEl: el, isDraggable: isNoteOrTabNumber };
		if (staffPos !== undefined)
			sel.staffPos = staffPos;
		this.elements.push(sel);

	}

	canSelect(absEl: SelectableAbsEl | null | undefined): boolean {
		if (this.selectTypes === false)
			return false;
		if (!absEl?.abcelem)
			return false;
		if (this.selectTypes === true)
			return true;
		if (this.selectTypes === undefined) {
			// by default, only notes and tab numbers can be clicked.
			if (absEl.abcelem.el_type === 'note' || absEl.abcelem.el_type === 'tabNumber') {
				return true;
			}
			return false;
		}
		const type = absEl.abcelem.el_type;
		return type !== undefined && this.selectTypes.indexOf(type) >= 0;
	}

	wrapSvgEl(abcelem: SelectableItem, el: SVGElement | null | undefined): void {
		const absEl: SelectableAbsEl = {
			tuneNumber: this.tuneNumber,
			abcelem: abcelem,
			elemset: [el],
			highlight: highlight,
			unhighlight: unhighlight
		};
		this.add(absEl, el, false);
	}
}

export default Selectables;
