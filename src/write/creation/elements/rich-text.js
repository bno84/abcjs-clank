import addTextIf from '../add-text-if.ts';

// Adds a line of text to the rows of text, as addTextIf does. The text is
// either a string, or runs of text in different fonts; a run without a font
// uses defFont. An empty string adds a blank line.
//
// attr has the other params of addTextIf: marginTop, anchor, absElemType and
// info. Runs make one row with their phrases, followed by a move down by the
// height of the tallest run.

function richText(rows, str, defFont, klass, name, paddingLeft, attr, getTextSize) {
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
		const row = {
			left: paddingLeft,
			anchor: attr.anchor,
			phrases: []
		}
		if (klass)
			row.klass = klass
		rows.push(row)
		for (let k = 0; k < str.length; k++) {
			const thisWord = str[k];
			const font = (thisWord.font) ? thisWord.font : getTextSize.attr(defFont, klass).font;
			const phrase = {
				content: thisWord.text,
			}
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
