import type { Font, FontName, Formatting } from '../../data/model.ts';
import type { FontAttributes } from '../svg.ts';
import type Classes from './classes.ts';

/** A font in pixels, with the padding that goes around a boxed font. */
export interface ResolvedFont extends Font {
	padding: number;
}

/** A font, and the attributes of the text drawn in it. */
export interface FontAndAttr {
	font: ResolvedFont;
	attr: FontAttributes;
}

/** Looks up the fonts of a tune's formatting, and turns them into the attributes of SVG text. */
class GetFontAndAttr {
	formatting: Formatting;
	classes: Classes;

	constructor(formatting: Formatting, classes: Classes) {
		this.formatting = formatting;
		this.classes = classes;
	}

	/** Replaces the fonts that the engraver changes with the ones the tune sets. */
	updateFonts(fontOverrides: Partial<Record<FontName, Font>>): void {
		if (fontOverrides.gchordfont)
			this.formatting.gchordfont = fontOverrides.gchordfont;
		if (fontOverrides.tripletfont)
			this.formatting.tripletfont = fontOverrides.tripletfont;
		if (fontOverrides.annotationfont)
			this.formatting.annotationfont = fontOverrides.annotationfont;
		if (fontOverrides.vocalfont)
			this.formatting.vocalfont = fontOverrides.vocalfont;
	}

	/** The font family without the quotes around it. */
	getFamily(type: string): string {
		if (type[0] === '"' && type[type.length - 1] === '"') {
			return type.substring(1, type.length - 1);
		}
		return type;
	}

	/**
	 * The font in pixels and the text attributes of `type`: the name of one of
	 * the formatting's fonts, or a font in points. An unknown name gives Arial.
	 * The result is `{ font, attr }`. The font has a `padding` for a font with a box.
	 */
	calc(type: FontName | Font, klass?: string): FontAndAttr {
		let font: Font;
		if (typeof type === 'string') {
			// The type is typed as a known name, but any name that is not in the formatting gets the default font.
			const named: Partial<Record<FontName, Font>> = this.formatting;
			const found = named[type];
			// Raphael deliberately changes the font units to pixels for some reason, so we need to change points to pixels here.
			if (found)
				font = { face: found.face, size: Math.round(found.size * 4 / 3), decoration: found.decoration, style: found.style, weight: found.weight, box: found.box };
			else
				font = { face: "Arial", size: Math.round(12 * 4 / 3), decoration: "underline", style: "normal", weight: "normal" };
		} else
			font = { face: type.face, size: Math.round(type.size * 4 / 3), decoration: type.decoration, style: type.style, weight: type.weight, box: type.box };
		const paddingPercent = this.formatting.fontboxpadding ? this.formatting.fontboxpadding : 0.1;
		const resolved: ResolvedFont = { ...font, padding: font.size * paddingPercent };

		const attr: FontAttributes = {
			"font-size": resolved.size, 'font-style': resolved.style,
			"font-family": this.getFamily(resolved.face), 'font-weight': resolved.weight, 'text-decoration': resolved.decoration,
			'class': this.classes.generate(klass)
		};
		return { font: resolved, attr: attr };
	}
}

export default GetFontAndAttr;
