import type { Font, FontName } from '../../data/model.ts';
import type Svg from '../svg.ts';
import type { FontAttributes, TextSize } from '../svg.ts';
import type GetFontAndAttr from './get-font-and-attr.ts';
import type { FontAndAttr } from './get-font-and-attr.ts';

/** Measures text in a font of the tune. */
class GetTextSize {
	getFontAndAttr: GetFontAndAttr;
	svg: Svg;

	constructor(getFontAndAttr: GetFontAndAttr, svg: Svg) {
		this.getFontAndAttr = getFontAndAttr;
		this.svg = svg;
	}

	/** Replaces the fonts that the engraver changes with the ones the tune sets. */
	updateFonts(fontOverrides: Partial<Record<FontName, Font>>): void {
		this.getFontAndAttr.updateFonts(fontOverrides);
	}

	/** The font in pixels and the text attributes, as GetFontAndAttr.calc works them out. */
	attr(type: FontName | Font, klass?: string): FontAndAttr {
		return this.getFontAndAttr.calc(type, klass);
	}

	getFamily(type: string): string {
		if (type[0] === '"' && type[type.length - 1] === '"') {
			return type.substring(1, type.length - 1);
		}
		return type;
	}

	/**
	 * The size of `text` in the font `type`: the name of one of the tune's
	 * fonts, or a font. A named font with a box is bigger by its padding.
	 * Measures `el` instead of drawing the text, if given.
	 */
	calc(text: string | number, type: FontName | Font, klass?: string, el?: SVGTextElement): TextSize {
		let hash: { font: Font & { padding?: number }; attr: FontAttributes };
		// This can be passed in either a string or a font. If it is a string it names one of the standard fonts.
		if (typeof type === 'string')
			hash = this.attr(type, klass);
		else {
			hash = {
				font: {
					face: type.face,
					size: type.size,
					decoration: type.decoration,
					style: type.style,
					weight: type.weight
				},
				attr: {
					"font-size": type.size,
					"font-style": type.style,
					"font-family": this.getFamily(type.face),
					"font-weight": type.weight,
					"text-decoration": type.decoration,
					"class": this.getFontAndAttr.classes.generate(klass)
				}
			};
		}
		const size = this.svg.getTextSize(text, hash.attr, el);
		if (hash.font.box) {
			// Add padding and an equal margin to each side.
			// Only a named font has a box, and with it a padding.
			const padding = hash.font.padding ?? 0;
			return { height: size.height + padding * 4, width: size.width + padding * 4 };
		}
		return size;
	}

	/** How far to move the text, so that its center is on the Y coordinate. */
	baselineToCenter(text: string | number, type: FontName | Font, klass: string | undefined, index: number, total: number): number {
		// This is for the case where SVG wants to use the baseline of the first line as the Y coordinate.
		// If there are multiple lines of text or there is an array of text then that will not be centered so this adjusts it.
		const height = this.calc(text, type, klass).height;
		const fontHeight = this.attr(type, klass).font.size;

		return height * 0.5 + (total - index - 2) * fontHeight;
	}
}

export default GetTextSize;
