/** Looks up the fonts of a tune's formatting, and turns them into the attributes of SVG text. */
class GetFontAndAttr {
	constructor(formatting, classes) {
		this.formatting = formatting;
		this.classes = classes;
	}

	/** Replaces the fonts that the engraver changes with the ones the tune sets. */
	updateFonts(fontOverrides) {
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
	getFamily(type) {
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
	calc(type, klass) {
		let font;
		if (typeof type === 'string') {
			font = this.formatting[type];
			// Raphael deliberately changes the font units to pixels for some reason, so we need to change points to pixels here.
			if (font)
				font = { face: font.face, size: Math.round(font.size * 4 / 3), decoration: font.decoration, style: font.style, weight: font.weight, box: font.box };
			else
				font = { face: "Arial", size: Math.round(12 * 4 / 3), decoration: "underline", style: "normal", weight: "normal" };
		} else
			font = { face: type.face, size: Math.round(type.size * 4 / 3), decoration: type.decoration, style: type.style, weight: type.weight, box: type.box };
		const paddingPercent = this.formatting.fontboxpadding ? this.formatting.fontboxpadding : 0.1;
		font.padding = font.size * paddingPercent;

		const attr = {
			"font-size": font.size, 'font-style': font.style,
			"font-family": this.getFamily(font.face), 'font-weight': font.weight, 'text-decoration': font.decoration,
			'class': this.classes.generate(klass)
		};
		return { font: font, attr: attr };
	}
}

export default GetFontAndAttr;
