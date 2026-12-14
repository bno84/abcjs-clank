//    abc_create_clef.js

import type { ClefProperties } from '../../data/model.ts';
import AbsoluteElement from './elements/absolute-element.ts';
import type { EngravedItem } from './elements/absolute-element.ts';
import glyphs from './glyphs.ts';
import RelativeElement from './elements/relative-element.ts';

/**
 * Creates the clef at the start of a staff, with the octave mark for the
 * transposing clefs. Returns null for the "none" clef.
 */
/** A staff's clef or a clef change; drawing sets its `el_type`. */
export type ClefItem = ClefProperties & EngravedItem;

function createClef(elem: ClefItem, tuneNumber: number): AbsoluteElement | null {
	let clef: string | undefined;
	let octave = 0;
	elem.el_type = "clef";
	const abselem = new AbsoluteElement(elem, 0, 10, 'staff-extra clef', tuneNumber);
	abselem.isClef = true;
	switch (elem.type) {
		case "treble": clef = "clefs.G"; break;
		case "tenor": clef = "clefs.C"; break;
		case "alto": clef = "clefs.C"; break;
		case "bass": clef = "clefs.F"; break;
		case 'treble+8': clef = "clefs.G"; octave = 1; break;
		case 'tenor+8': clef = "clefs.C"; octave = 1; break;
		case 'bass+8': clef = "clefs.F"; octave = 1; break;
		case 'alto+8': clef = "clefs.C"; octave = 1; break;
		case 'treble-8': clef = "clefs.G"; octave = -1; break;
		case 'tenor-8': clef = "clefs.C"; octave = -1; break;
		case 'bass-8': clef = "clefs.F"; octave = -1; break;
		case 'alto-8': clef = "clefs.C"; octave = -1; break;
		case 'none': return null;
		case 'perc': clef = "clefs.perc"; break;
		default: abselem.addFixed(new RelativeElement("clef=" + String(elem.type), 0, 0, undefined, { type: "debug" }));
	}
	// if (elem.verticalPos) {
	// pitch = elem.verticalPos;
	// }
	const dx = 5;
	if (clef) {
		const height = glyphs.symbolHeightInPitches(clef);
		const ofs = clefOffsets(clef);
		// Optional in the type; used as is, as the parser sets it for the clefs it reads.
		const clefPos = elem.clefPos as number;
		abselem.addRight(new RelativeElement(clef, dx, glyphs.getSymbolWidth(clef), clefPos, { top: height + clefPos + ofs, bottom: clefPos + ofs }));

		if (octave !== 0) {
			const scale = 2 / 3;
			let adjustspacing = (glyphs.getSymbolWidth(clef) - glyphs.getSymbolWidth("8") * scale) / 2;
			// Adding the clef gave the element its extent.
			const clefTop = abselem.top as number;
			const clefBottom = abselem.bottom as number;
			let pitch = (octave > 0) ? clefTop + 3 : clefBottom - 1;
			const top = (octave > 0) ? clefTop + 3 : clefBottom - 3;
			const bottom = top - 2;
			if (elem.type === "bass-8") {
				// The placement for bass octave is a little different. It should hug the clef.
				pitch = 3;
				adjustspacing = 0;
			}
			abselem.addRight(new RelativeElement("8", dx + adjustspacing, glyphs.getSymbolWidth("8") * scale, pitch, {
				scalex: scale,
				scaley: scale,
				top: top,
				bottom: bottom
			}));
			//abselem.top += 2;
		}
	}
	return abselem;
}

function clefOffsets(clef: string): number {
	switch (clef) {
		case "clefs.G": return -5;
		case "clefs.C": return -4;
		case "clefs.F": return -4;
		case "clefs.perc": return -2;
		default: return 0;
	}
}

export default createClef;
