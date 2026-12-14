import type { CharRange, Font, FontName } from '../../data/model.ts';
import type GetTextSize from '../helpers/get-text-size.ts';

/** The properties of T that may be left out, or be undefined. */
type Optional<T> = { [K in keyof T]?: T[K] | undefined };

/** A vertical move in the rows of text. */
export interface MoveRow { move: number }
/** A move to a y position, in pixels. */
export interface AbsMoveRow { absmove: number }
/** A line of text in the rows of text. Centered text and the tablature label have no range. */
export interface TextRow extends Optional<{ 'dominant-baseline': string; absElemType: string; klass: string; name: string; startChar: number; endChar: number }> {
	left: number; text: string; font: FontName | Font; anchor: string;
}
/** A run of text, with the attributes of its font. */
export interface TextPhrase {
	content: string;
	attrs?: { 'font-family': string; 'font-size': number; 'font-weight': Font['weight']; 'font-style': Font['style']; 'font-decoration': Font['decoration'] };
}
/** A line of runs of text in different fonts, as richText adds them. */
export interface PhrasesRow { left: number; anchor: string | undefined; phrases: TextPhrase[]; klass?: string }
/** Opens an SVG group around the rows up to the matching EndGroupRow. */
export interface StartGroupRow { startGroup: string; klass: string; name?: string }
/** Closes a group; with an absElemType, the group can be selected. */
export interface EndGroupRow { endGroup: string; absElemType: string; startChar: number; endChar: number; name: string }
/** A separator line of the given length. */
export interface SeparatorRow { separator: number; absElemType: string }
/** The rows of text that non-music.js draws: what addTextIf adds, and the other kinds. */
export type TextBlockRow = MoveRow | AbsMoveRow | TextRow | PhrasesRow | StartGroupRow | EndGroupRow | SeparatorRow;
/** The text to add and where it goes. */
export interface AddTextParams extends Optional<{ text: string; marginLeft: number; marginTop: number; marginBottom: number; klass: string; anchor: string; info: CharRange; absElemType: string; 'dominant-baseline': string; inGroup: boolean; name: string; noMove: boolean }> {
	font: FontName | Font;
}

// Adds a block of text to the rows of text in the header or footer: a vertical move to
// params.marginTop first, then a row with the text, then a move down by the height of
// the text and params.marginBottom. The rows are drawn by non-music.js. Nothing is added when
// there is no text.
//
// The params are:
//   text: the text, which can have several lines.
//   font: the name of the font, such as "headerfont", or a font.
//   marginLeft, marginTop, marginBottom: the room around the text. Default 0.
//   klass: the class of the text. Default none.
//   anchor: "start", "middle" or "end". Default "start".
//   info: the range of characters in the ABC that the text is from. Default -2 to -2.
//   absElemType: the type of the element to select, if any.
//   dominant-baseline: how the text is aligned vertically.
//   inGroup: the class is on a group around the text, so it is not repeated on the row.
//   name: the name of the text, as in "title".
//   noMove: add the text without moving down by its height.
// The defaults of marginLeft, klass, anchor and info are written to the params.
function addTextIf(rows: TextBlockRow[], params: AddTextParams, getTextSize: GetTextSize): void {
	if (!params.text)
		return;
	if (!params.marginLeft) params.marginLeft = 0;
	if (!params.klass) params.klass = '';
	if (!params.anchor) params.anchor = 'start';
	if (!params.info) params.info = { startChar: -2, endChar: -2 }

	if (params.marginTop)
		rows.push({ move: params.marginTop });
	const attr: TextRow = { left: params.marginLeft, text: params.text, font: params.font, anchor: params.anchor, startChar: params.info.startChar, endChar: params.info.endChar, 'dominant-baseline': params['dominant-baseline'] };
	if (params.absElemType)
		attr.absElemType = params.absElemType;
	if (!params.inGroup && params.klass)
		attr.klass = params.klass;
	if (params.name)
		attr.name = params.name;

	rows.push(attr);
	// If there are blank lines they won't be counted by getTextSize, so just get the height of one line and multiply
	const size = getTextSize.calc("A", params.font, params.klass);
	let numLines = params.text.split("\n").length;
	if (params.text[params.text.length - 1] === '\n')
		numLines--; // If there is a new line at the end of the string, then an extra line will be counted.
	if (!params.noMove) {
		const h = (size.height * 1.1) * numLines;
		rows.push({ move: Math.round(h) });
		if (params.marginBottom)
			rows.push({ move: params.marginBottom });
	}
}

export default addTextIf;
