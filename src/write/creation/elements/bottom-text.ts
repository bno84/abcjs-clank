import type { FontName, HeaderFooter, MetaText, MetaTextValue } from '../../../data/model.ts';
import type GetTextSize from '../../helpers/get-text-size.ts';
import addTextIf from '../add-text-if.ts';
import type { TextBlockRow } from '../add-text-if.ts';
import richText from './rich-text.ts';

/** The renderer's spacing, as far as the text below the music is concerned. */
export interface BottomTextSpacing {
	words: number;
	info: number;
}

/** The rows of the text below the music: the words, notes, history and so on, and the footer. */
class BottomText {
	declare rows: TextBlockRow[];

	constructor(metaText: MetaText, width: number, isPrint: boolean, paddingLeft: number, spacing: BottomTextSpacing, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize) {
		this.rows = [];
		if (metaText.unalignedWords && metaText.unalignedWords.length > 0)
			this.unalignedWords(metaText.unalignedWords, paddingLeft, spacing, shouldAddClasses, getTextSize);
		this.extraText(metaText, paddingLeft, spacing, shouldAddClasses, getTextSize);
		if (metaText.footer && isPrint)
			this.footer(metaText.footer, width, paddingLeft, getTextSize);
	}

	unalignedWords(unalignedWords: NonNullable<MetaText['unalignedWords']>, marginLeft: number, spacing: BottomTextSpacing, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize): void {
		const klass = shouldAddClasses ? 'abcjs-unaligned-words' : ''
		const defFont = 'wordsfont';
		const space = getTextSize.calc("i", defFont, klass);

		this.rows.push({ move: spacing.words });

		addMultiLine(this.rows, '', unalignedWords, marginLeft, defFont, "unalignedWords", "unalignedWords", klass, "unalignedWords", spacing, shouldAddClasses, getTextSize)
		this.rows.push({ move: space.height });
	}

	extraText(metaText: MetaText, marginLeft: number, spacing: BottomTextSpacing, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize): void {
		addSingleLine(this.rows, "Book: ", metaText.book, marginLeft, 'abcjs-book', shouldAddClasses, getTextSize)
		addSingleLine(this.rows, "Source: ", metaText.source, marginLeft, 'abcjs-source', shouldAddClasses, getTextSize)
		addSingleLine(this.rows, "Discography: ", metaText.discography, marginLeft, 'abcjs-discography', shouldAddClasses, getTextSize)

		addMultiLine(this.rows, 'Notes:', metaText.notes, marginLeft, 'historyfont', "extraText", "notes", 'abcjs-notes', "description", spacing, shouldAddClasses, getTextSize)

		addSingleLine(this.rows, "Transcription: ", metaText.transcription, marginLeft, 'abcjs-transcription', shouldAddClasses, getTextSize)

		addMultiLine(this.rows, "History:", metaText.history, marginLeft, 'historyfont', "extraText", "history", 'abcjs-history', "description", spacing, shouldAddClasses, getTextSize)

		addSingleLine(this.rows, "Copyright: ", metaText['abc-copyright'], marginLeft, 'abcjs-copyright', shouldAddClasses, getTextSize)
		addSingleLine(this.rows, "Creator: ", metaText['abc-creator'], marginLeft, 'abcjs-creator', shouldAddClasses, getTextSize)
		addSingleLine(this.rows, "Edited By: ", metaText['abc-edited-by'], marginLeft, 'abcjs-edited-by', shouldAddClasses, getTextSize)

	}

	footer(footer: HeaderFooter, width: number, paddingLeft: number, getTextSize: GetTextSize): void {
		const klass = 'header meta-bottom';
		const font = "footerfont";
		this.rows.push({ startGroup: "footer", klass: klass });
		// Note: whether there is a footer or not doesn't change any other positioning, so this doesn't change the Y-coordinate.
		addTextIf(this.rows, { marginLeft: paddingLeft, text: footer.left, font: font, klass: klass, name: "footer" }, getTextSize);
		addTextIf(this.rows, { marginLeft: paddingLeft + width / 2, text: footer.center, font: font, klass: klass, anchor: 'middle', name: "footer" }, getTextSize);
		addTextIf(this.rows, { marginLeft: paddingLeft + width, text: footer.right, font: font, klass: klass, anchor: 'end', name: "footer" }, getTextSize);
	}
}

function addSingleLine(rows: TextBlockRow[], preface: string, text: MetaTextValue | undefined, marginLeft: number, klass: string, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize): void {
	if (text) {
		if (preface) {
			if (typeof text === 'string')
				text = preface + text
			else {
				const prefaceRuns: Exclude<MetaTextValue, string> = [{text: preface}]
				text = prefaceRuns.concat(text)
			}
		}
		klass = shouldAddClasses ? 'abcjs-extra-text '+klass : ''
		richText(rows, text, 'historyfont', klass, "description", marginLeft, {absElemType: "extraText", anchor: 'start'}, getTextSize)
	}

}

function addMultiLine(rows: TextBlockRow[], preface: string, content: MetaTextValue | undefined, marginLeft: number, defFont: FontName, absElemType: string, groupName: string, klass: string, name: string, spacing: BottomTextSpacing, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize): void {
	if (content) {
		klass = shouldAddClasses ? 'abcjs-extra-text '+klass : ''
		const size = getTextSize.calc("A", defFont, klass);
		if (typeof content === 'string') {
			if (preface)
				content = preface + "\n" + content
			addTextIf(rows, { marginLeft: marginLeft, text: content, font: defFont, absElemType: "extraText", name: name, 'dominant-baseline': 'middle', klass: klass }, getTextSize);
			//rows.push({move: size.height*3/4})
		} else {
			rows.push({ startGroup: groupName, klass: klass, name: name });
			rows.push({move: spacing.info})
			if (preface) {
				addTextIf(rows, { marginLeft: marginLeft, text: preface, font: defFont, absElemType: "extraText", name: name, 'dominant-baseline': 'middle' }, getTextSize);
				rows.push({move: size.height*3/4})
			}

			for (const [j, line] of content.entries()) {
				richText(rows, line, defFont, '', name, marginLeft, {anchor: 'start'}, getTextSize)
				// TODO-PER: Hack! the string and rich lines should have used up the same amount of space without this.
				if (j < content.length-1 && typeof line === 'string' && typeof content[j+1] !== 'string')
					rows.push({move: size.height*3/4})
			}
			rows.push({ endGroup: groupName, absElemType: absElemType, startChar: -1, endChar: -1, name: name });
			rows.push({move: size.height})
		}
	}
}

export default BottomText;
