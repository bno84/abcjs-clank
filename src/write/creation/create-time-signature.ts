//    abc_create_time_signature.js

import type { Meter, MeterValue } from '../../data/model.ts';
import AbsoluteElement from './elements/absolute-element.ts';
import type { EngravedItem } from './elements/absolute-element.ts';
import glyphs from './glyphs.ts';
import RelativeElement from './elements/relative-element.ts';

/**
 * Creates the time signature at the start of a staff: the numbers of a
 * specified meter, stacked over their denominators and joined by "+", or the
 * symbol of a common, cut or tempus meter.
 */
/** A staff's meter or a meter change; drawing sets its `el_type`. */
export type MeterItem = Meter & EngravedItem;

function createTimeSignature(elem: MeterItem, tuneNumber: number): AbsoluteElement {
	elem.el_type = "timeSignature";
	const abselem = new AbsoluteElement(elem, 0, 10, 'staff-extra time-signature', tuneNumber);
	if (elem.type === "specified") {
		// A specified meter has at least one fraction.
		const values = elem.value as MeterValue[];
		let x = 0;
		for (let i = 0; i < values.length; i++) {
			if (i !== 0) {
				abselem.addRight(new RelativeElement('+', x + 1, glyphs.getSymbolWidth("+"), 6, { thickness: glyphs.symbolHeightInPitches("+") }));
				x += glyphs.getSymbolWidth("+") + 2;
			}
			const value = values[i] as MeterValue;
			const den = value.den;
			if (den) {
				let numWidth = 0;
				for (let i2 = 0; i2 < value.num.length; i2++)
					numWidth += glyphs.getSymbolWidth(charAt(value.num, i2));
				let denWidth = 0;
				for (let i2 = 0; i2 < value.num.length; i2++)
					denWidth += glyphs.getSymbolWidth(charAt(den, i2));
				const maxWidth = Math.max(numWidth, denWidth);
				abselem.addRight(new RelativeElement(value.num, x + (maxWidth - numWidth) / 2, numWidth, 8, { thickness: glyphs.symbolHeightInPitches(charAt(value.num, 0)) }));
				abselem.addRight(new RelativeElement(den, x + (maxWidth - denWidth) / 2, denWidth, 4, { thickness: glyphs.symbolHeightInPitches(charAt(den, 0)) }));
				x += maxWidth
			} else {
				let thisWidth = 0;
				for (let i3 = 0; i3 < value.num.length; i3++)
					thisWidth += glyphs.getSymbolWidth(charAt(value.num, i3));
				abselem.addRight(new RelativeElement(value.num, x, thisWidth, 6, { thickness: glyphs.symbolHeightInPitches(charAt(value.num, 0)) }));
				x += thisWidth;
			}
		}
	} else if (elem.type === "common_time") {
		abselem.addRight(new RelativeElement("timesig.common", 0, glyphs.getSymbolWidth("timesig.common"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.common") }));

	} else if (elem.type === "cut_time") {
		abselem.addRight(new RelativeElement("timesig.cut", 0, glyphs.getSymbolWidth("timesig.cut"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.cut") }));
	} else if (elem.type === "tempus_imperfectum") {
		abselem.addRight(new RelativeElement("timesig.imperfectum", 0, glyphs.getSymbolWidth("timesig.imperfectum"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.imperfectum") }));
	} else if (elem.type === "tempus_imperfectum_prolatio") {
		abselem.addRight(new RelativeElement("timesig.imperfectum2", 0, glyphs.getSymbolWidth("timesig.imperfectum2"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.imperfectum2") }));
	} else if (elem.type === "tempus_perfectum") {
		abselem.addRight(new RelativeElement("timesig.perfectum", 0, glyphs.getSymbolWidth("timesig.perfectum"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.perfectum") }));
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the last known type; the else below handles a meter type read from a tune object built by hand
	} else if (elem.type === "tempus_perfectum_prolatio") {
		abselem.addRight(new RelativeElement("timesig.perfectum2", 0, glyphs.getSymbolWidth("timesig.perfectum2"), 6, { thickness: glyphs.symbolHeightInPitches("timesig.perfectum2") }));
	} else {
		console.log("time signature:", elem);
	}
	return abselem;
}

// The character at an index; past the end it is undefined at runtime, as it always was.
function charAt(text: string, index: number): string {
	return text[index] as string;
}

export default createTimeSignature;
