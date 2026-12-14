import type { CharRange, FontName, MetaTextValue, RichTextPart } from '../../../data/model.ts';
import type GetTextSize from '../../helpers/get-text-size.ts';
import addTextIf from '../add-text-if.ts';
import type { PhrasesRow, TextBlockRow, TextPhrase } from '../add-text-if.ts';

// Adds a line of text to the rows of text, as addTextIf does. The text is
// either a string, or runs of text in different fonts; a run without a font
// uses defFont. An empty string adds a blank line.
//
// attr has the other params of addTextIf: marginTop, anchor, absElemType and
// info. Runs make one row with their phrases, followed by a move down by the
// height of the tallest run.

/**
 * What richText is given: text or runs, as a header field is. A field's array
 * holds runs here; anything else in it gives an empty phrase, as upstream.
 */
export type RichTextInput = MetaTextValue | RichTextPart;

/** The other params of addTextIf; see above. */
export interface RichTextAttr {
	marginTop?: number | undefined;
	anchor?: string | undefined;
	absElemType?: string | undefined;
	info?: CharRange | undefined;
	/** Passed for the composer, but not used. */
	ingroup?: boolean | undefined;
}

function richText(rows: TextBlockRow[], str: RichTextInput, defFont: FontName, klass: string, name: string, paddingLeft: number, attr: RichTextAttr, getTextSize: GetTextSize): void {
	const space = getTextSize.calc("i", defFont, klass);
	if (str === '') {
		rows.push({ move: space.height });
	} else {
		if (typeof str === 'string') {
			addTextIf(rows, { marginLeft: paddingLeft, text: str, font: defFont, klass: klass, marginTop: attr.marginTop, anchor: attr.anchor, absElemType: attr.absElemType, info: attr.info, name: name }, getTextSize);
			return
		}
		if (attr.marginTop)
			rows.push({move: attr.marginTop})

		let largestY = 0;
		const row: PhrasesRow = {
			left: paddingLeft,
			anchor: attr.anchor,
			phrases: []
		}
		if (klass)
			row.klass = klass
		rows.push(row)
		const words = str as RichTextPart[];
		for (let k = 0; k < words.length; k++) {
			const thisWord = words[k] as RichTextPart;
			const font = (thisWord.font) ? thisWord.font : getTextSize.attr(defFont, klass).font;
			const phrase: TextPhrase = {
				content: thisWord.text,
			}
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; a font is always found
			if (font)
				phrase.attrs = {
					"font-family": getTextSize.getFamily(font.face),
					"font-size": font.size,
					"font-weight": font.weight,
					"font-style": font.style,
					"font-decoration": font.decoration,
				};
			//if (thisWord.text) {
			row.phrases.push(phrase);
			const size = getTextSize.calc(thisWord.text, font, klass);
			largestY = Math.max(largestY, size.height);
		}
		rows.push({ move: largestY });
	}
}

export default richText;
