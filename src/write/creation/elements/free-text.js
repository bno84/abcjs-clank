// FreeText: the rows for a %%text or %%center line, or a text block, drawn by
// non-music.js.
//
// info: the line's text and where it is in the ABC, or for %%center, an
// array with the centered text. The text is one of:
//   "": a blank line, which moves down by two lines.
//   a string: one or more lines, at the left margin.
//   runs of text in different fonts: drawn one after the other, on one line.
// Centered text is drawn in the middle of the width.
// vskip: extra room above it, if any.
// getFontAndAttr, getTextSize: look up and measure the fonts.
// paddingLeft: the left margin.
// width: the width of the page, for centered text.

class FreeText {
	constructor(info, vskip, getFontAndAttr, paddingLeft, width, getTextSize) {
		const text = info.text;
		this.rows = [];
		let size;
		if (vskip)
			this.rows.push({ move: vskip });
		const hash = getFontAndAttr.calc('textfont', 'defined-text');
		if (text === "") {	// we do want to print out blank lines if they have been specified.
			this.rows.push({ move: hash.attr['font-size'] * 2 }); // move the distance of the line, plus the distance of the margin, which is also one line.
		} else if (typeof text === 'string') {
			this.rows.push({ move: hash.attr['font-size'] / 2 }); // TODO-PER: move down some - the y location should be the top of the text, but we output text specifying the center line.
			this.rows.push({ left: paddingLeft, text: text, font: 'textfont', klass: 'defined-text', anchor: "start", startChar: info.startChar, endChar: info.endChar, absElemType: "freeText", name: "free-text" });
			// MAE 9 May 2025 - Force blank text lines in a text block to have height
			function replaceStandaloneNewlinesForTextBlocks(input) {
				return input.replace(/^[ \t]*\n/gm, 'X\n');
			}
			const textForSize = replaceStandaloneNewlinesForTextBlocks(text);
			size = getTextSize.calc(textForSize, 'textfont', 'defined-text'); // was text
			this.rows.push({ move: size.height });
		} else if (text) {
			let maxHeight = 0;
			let leftSide = paddingLeft;
			let currentFont;
			for (let i = 0; i < text.length; i++) {
				if (text[i].font) {
					currentFont = text[i].font;
				} else
					currentFont = 'textfont';
				this.rows.push({ left: leftSide, text: text[i].text, font: currentFont, klass: 'defined-text', anchor: 'start', startChar: info.startChar, endChar: info.endChar, absElemType: "freeText", name: "free-text" });
				size = getTextSize.calc(text[i].text, getFontAndAttr.calc(currentFont, 'defined-text').font, 'defined-text');
				leftSide += size.width + size.height / 2; // add a little padding to the right side. The height of the font is probably a close enough approximation.
				maxHeight = Math.max(maxHeight, size.height)
			}
			this.rows.push({ move: maxHeight });
		} else {
			// The structure is wrong here: it requires an array to do centering, but it shouldn't have.
			if (info.length === 1) {
				const x = width / 2;
				this.rows.push({ left: x, text: info[0].text, font: 'textfont', klass: 'defined-text', anchor: 'middle', startChar: info.startChar, endChar: info.endChar, absElemType: "freeText", name: "free-text" });
				size = getTextSize.calc(info[0].text, 'textfont', 'defined-text');
				this.rows.push({ move: size.height });
			}
		}
	}
}

export default FreeText;
