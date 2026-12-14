// renderText: draws text, or rich text, at a position in the SVG.
//
// The params are:
//   x, y: where to put it. The y is the top of the text, unless centerVertically.
//   text: the text. A blank line gets a space, so that it takes up room.
//   phrases: runs of text in different fonts, drawn as rich text. Most of the
//     other params do not apply to those, and a font box is not drawn.
//   type: the font, as a name such as "tempofont" or as a font.
//   dim: the font and its attributes, if the text has been measured already.
//   klass: the class of the text. noClass leaves it off.
//   anchor: "start", "middle" or "end". dominant-baseline: how it aligns vertically.
//   lane: a line of text below the y, for chords that would overlap.
//   name: the data-name of the text. cursor: the cursor over it.
// If the font has a box then the text is drawn with a rectangle around it, in
// a group, unless alreadyInGroup says that the caller has made one.
// Returns the text element, or the group if there is one.

import roundNumber from './round-number.ts';

function renderText(renderer, params, alreadyInGroup) {
	let y = params.y;

	// TODO-PER: Probably need to merge the regular text and rich text better. At the least, rich text loses the font box.
	if (params.phrases) {
		//richTextLine = function (phrases, x, y, klass, anchor, target)
		return renderer.paper.richTextLine(params.phrases, params.x, params.y, params.klass, params.anchor);
	}

	if (params.lane) {
		const laneMargin = params.dim.font.size * 0.25;
		y += (params.dim.font.size + laneMargin) * params.lane;
	}

	// The text is drawn from the font and its attributes, which are taken from the
	// dim if there is one, and from the formatting otherwise. The attributes are the
	// ones of the SVG text element, with the position and the anchor added to them.
	let hash;
	if (params.dim) {
		hash = params.dim;
		hash.attr.class = params.klass;
	} else
		hash = renderer.controller.getFontAndAttr.calc(params.type, params.klass);
	if (params.anchor)
		hash.attr["text-anchor"] = params.anchor;
	if (params['dominant-baseline'])
		hash.attr["dominant-baseline"] = params['dominant-baseline'];
	hash.attr.x = params.x;
	hash.attr.y = y;
	if (!params.centerVertically)
		hash.attr.y += hash.font.size;
	if (params.type === 'debugfont') {
		console.log("Debug msg: " + params.text);
		hash.attr.stroke = "#ff0000";
	}
	if (params.cursor) {
		hash.attr.cursor = params.cursor;
	}

	// MAE 9 May 2025 for free text blocks
	let text;
	if (params.name === "free-text"){
		text = params.text.replace(/^[ \t]*\n/gm, ' \n');
	}
	else{
		text = params.text.replace(/\n\n/g, "\n \n");
	}
	text = text.replace(/^\n/, "\xA0\n");

	// A font with a box is drawn in a group, with a rectangle around the text. The
	// text is moved in by the padding of the box, so the box sits where the text
	// would have been. The rectangle is measured from the text once it is drawn,
	// because only the SVG knows how wide the text turned out. How it grows depends
	// on the anchor: from the start to the right, from the middle to both sides, and
	// from the end to the left.
	if (hash.font.box) {
		if (!alreadyInGroup)
			renderer.paper.openGroup({ klass: hash.attr['class'], fill: renderer.foregroundColor, "data-name": params.name });
		if (hash.attr["text-anchor"] === "end") {
			hash.attr.x -= hash.font.padding;
		} else if (hash.attr["text-anchor"] === "start") {
			hash.attr.x += hash.font.padding;
		}
		hash.attr.y += hash.font.padding;
		delete hash.attr['class'];
	}
	if (params.noClass)
		delete hash.attr['class'];
	hash.attr.x = roundNumber(hash.attr.x);
	hash.attr.y = roundNumber(hash.attr.y);
	if (params.name)
		hash.attr["data-name"] = params.name;
	let elem = renderer.paper.text(text, hash.attr);
	if (hash.font.box) {
		const size = elem.getBBox();

		let delta = 0;
		if (hash.attr["text-anchor"] === "middle") {
			delta = size.width / 2 + hash.font.padding;
		} else if (hash.attr["text-anchor"] === "end") {
			delta = size.width + hash.font.padding * 2;
		}
		let deltaY = 0;
		if (params.centerVertically) {
			deltaY = size.height - hash.font.padding;
		}
		renderer.paper.rect({ "data-name": "box", x: Math.round(params.x - delta), y: Math.round(y - deltaY), width: Math.round(size.width + hash.font.padding * 2), height: Math.round(size.height + hash.font.padding * 2) });
		if (!alreadyInGroup)
			elem = renderer.paper.closeGroup();
	}
	return elem;
}

export default renderText;
