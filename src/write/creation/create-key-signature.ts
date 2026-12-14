//    abc_create_key_signature.js

import type { KeySignature } from '../../data/model.ts';
import AbsoluteElement from './elements/absolute-element.ts';
import type { EngravedItem } from './elements/absolute-element.ts';
import glyphs from './glyphs.ts';
import RelativeElement from './elements/relative-element.ts';

/**
 * Creates the key signature at the start of a staff: one accidental glyph
 * per accidental of the key. Returns null for a key without accidentals.
 */
/** A staff's key or a key change; drawing sets its `el_type`. */
export type KeyItem = KeySignature & EngravedItem;

function createKeySignature(elem: KeyItem, tuneNumber: number): AbsoluteElement | null {
	elem.el_type = "keySignature";
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the parser always sets it, but a tune object built by hand may omit it
	if (!elem.accidentals || elem.accidentals.length === 0)
		return null;
	const abselem = new AbsoluteElement(elem, 0, 10, 'staff-extra key-signature', tuneNumber);
	abselem.isKeySig = true;
	let dx = 0;
	elem.accidentals.forEach(function (acc) {
		let symbol: string;
		let fudge = 0;
		switch (acc.acc) {
			case "sharp": symbol = "accidentals.sharp"; fudge = -3; break;
			case "natural": symbol = "accidentals.nat"; break;
			case "flat": symbol = "accidentals.flat"; fudge = -1.2; break;
			case "quartersharp": symbol = "accidentals.halfsharp"; fudge = -2.5; break;
			case "quarterflat": symbol = "accidentals.halfflat"; fudge = -1.2; break;
			default: symbol = "accidentals.flat";
		}
		abselem.addRight(new RelativeElement(symbol, dx, glyphs.getSymbolWidth(symbol), acc.verticalPos, { thickness: glyphs.symbolHeightInPitches(symbol), top: acc.verticalPos + glyphs.symbolHeightInPitches(symbol) + fudge, bottom: acc.verticalPos + fudge }));
		dx += glyphs.getSymbolWidth(symbol) + 2;
	});
	return abselem;
}

export default createKeySignature;
