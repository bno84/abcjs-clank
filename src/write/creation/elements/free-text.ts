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

import type { CenteredText, Font, FontName, TextLine } from '../../../data/model.ts';
import type GetFontAndAttr from '../../helpers/get-font-and-attr.ts';
import type GetTextSize from '../../helpers/get-text-size.ts';
import type { TextSize } from '../../svg.ts';
import type { TextBlockRow } from '../add-text-if.ts';

class FreeText {
	declare rows: TextBlockRow[];

	constructor(info: TextLine['text'], vskip: number | undefined, getFontAndAttr: GetFontAndAttr, paddingLeft: number, width: number, getTextSize: GetTextSize) {
		// Centered text is an array, without a text or a range.
		const isCentered = Array.isArray(info);
		const text = isCentered ? undefined : info.text;
		const startChar = isCentered ? undefined : info.startChar;
		const endChar = isCentered ? undefined : info.endChar;
		this.rows = [];
		let size: TextSize;
		if (vskip)
			this.rows.push({ move: vskip });
		const hash = getFontAndAttr.calc('textfont', 'defined-text');
		if (text === "") {	// we do want to print out blank lines if they have been specified.
			this.rows.push({ move: hash.attr['font-size'] * 2 }); // move the distance of the line, plus the distance of the margin, which is also one line.
		} else if (typeof text === 'string') {
			this.rows.push({ move: hash.attr['font-size'] / 2 }); // TODO-PER: move down some - the y location should be the top of the text, but we output text specifying the center line.
			this.rows.push({ left: paddingLeft, text: text, font: 'textfont', klass: 'defined-text', anchor: "start", startChar: startChar, endChar: endChar, absElemType: "freeText", name: "free-text" });
			// MAE 9 May 2025 - Force blank text lines in a text block to have height
			function replaceStandaloneNewlinesForTextBlocks(input: string): string {
				return input.replace(/^[ \t]*\n/gm, 'X\n');
			}
			const textForSize = replaceStandaloneNewlinesForTextBlocks(text);
			size = getTextSize.calc(textForSize, 'textfont', 'defined-text'); // was text
			this.rows.push({ move: size.height });
		} else if (text) {
			let maxHeight = 0;
			let leftSide = paddingLeft;
			let currentFont: FontName | Font;
			for (const part of text) {
				if (part.font) {
					currentFont = part.font;
				} else
					currentFont = 'textfont';
				this.rows.push({ left: leftSide, text: part.text, font: currentFont, klass: 'defined-text', anchor: 'start', startChar: startChar, endChar: endChar, absElemType: "freeText", name: "free-text" });
				size = getTextSize.calc(part.text, getFontAndAttr.calc(currentFont, 'defined-text').font, 'defined-text');
				leftSide += size.width + size.height / 2; // add a little padding to the right side. The height of the font is probably a close enough approximation.
				maxHeight = Math.max(maxHeight, size.height)
			}
			this.rows.push({ move: maxHeight });
		} else {
			// The structure is wrong here: it requires an array to do centering, but it shouldn't have.
			if (isCentered && info.length === 1) {
				const x = width / 2;
				// The array has one item here. Runs of text in different fonts crash when drawn, as upstream (see UPSTREAM-BUGS.md).
				const centeredText = (info[0] as CenteredText).text as string;
				this.rows.push({ left: x, text: centeredText, font: 'textfont', klass: 'defined-text', anchor: 'middle', startChar: startChar, endChar: endChar, absElemType: "freeText", name: "free-text" });
				size = getTextSize.calc(centeredText, 'textfont', 'defined-text');
				this.rows.push({ move: size.height });
			}
		}
	}
}

export default FreeText;
