import highlight from '../interactive/highlight.js';
import unhighlight from '../interactive/unhighlight.js';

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

class Selectables {
	constructor(paper, selectTypes, tuneNumber) {
		this.elements = [];
		this.paper = paper;
		this.tuneNumber = tuneNumber;
		this.selectTypes = selectTypes;
	}

	getElements() {
		return this.elements;
	}

	add(absEl, svgEl, isNoteOrTabNumber, staffPos) {
		if (!this.canSelect(absEl))
			return;
		let params;
		if (this.selectTypes === undefined)
			params = { selectable: false, "data-index": this.elements.length }; // This is the old behavior.
		else
			params = { selectable: true, tabindex: 0, "data-index": this.elements.length };
		this.paper.setAttributeOnElement(svgEl, params);
		const sel = { absEl: absEl, svgEl: svgEl, isDraggable: isNoteOrTabNumber };
		if (staffPos !== undefined)
			sel.staffPos = staffPos;
		this.elements.push(sel);

	}

	canSelect(absEl) {
		if (this.selectTypes === false)
			return false;
		if (!absEl || !absEl.abcelem)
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
		return this.selectTypes.indexOf(absEl.abcelem.el_type) >= 0;
	}

	wrapSvgEl(abcelem, el) {
		const absEl = {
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
