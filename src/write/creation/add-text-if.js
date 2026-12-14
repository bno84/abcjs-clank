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
function addTextIf(rows, params, getTextSize) {
	if (!params.text)
		return;
	if (!params.marginLeft) params.marginLeft = 0;
	if (!params.klass) params.klass = '';
	if (!params.anchor) params.anchor = 'start';
	if (!params.info) params.info = { startChar: -2, endChar: -2 }

	if (params.marginTop)
		rows.push({ move: params.marginTop });
	const attr = { left: params.marginLeft, text: params.text, font: params.font, anchor: params.anchor, startChar: params.info.startChar, endChar: params.info.endChar, 'dominant-baseline': params['dominant-baseline'] };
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
