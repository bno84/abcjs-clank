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
import type { Font, FontName } from '../../data/model.ts';
import type { TextPhrase } from '../creation/add-text-if.ts';
import type { FontAndAttr } from '../helpers/get-font-and-attr.ts';
import type { FontAttributes, RichTextPhrase } from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';

/** What renderText draws, as described above. Either `text` or `phrases` is set. */
export interface TextParams {
	x: number;
	y: number;
	text?: string | undefined;
	phrases?: TextPhrase[] | undefined;
	/** "debugfont" is not one of the formatting's fonts; it gets the default font. */
	type?: FontName | Font | 'debugfont' | undefined;
	dim?: FontAndAttr | undefined;
	klass?: string | undefined;
	noClass?: boolean | undefined;
	anchor?: string | undefined;
	'dominant-baseline'?: string | undefined;
	centerVertically?: boolean | undefined;
	lane?: number | undefined;
	name?: string | undefined;
	cursor?: string | undefined;
}

/** The font's attributes with what renderText adds. */
type PlacedAttributes = Omit<FontAttributes, 'class'> & {
	'class'?: string | undefined;
	x: number;
	y: number;
	'text-anchor'?: string;
	'dominant-baseline'?: string;
	stroke?: string;
	cursor?: string;
	'data-name'?: string;
};

function renderText(renderer: DrawRenderer, params: TextParams, alreadyInGroup?: boolean): SVGTextElement | SVGGElement | null | undefined {
	let y = params.y;

	// TODO-PER: Probably need to merge the regular text and rich text better. At the least, rich text loses the font box.
	if (params.phrases) {
		//richTextLine = function (phrases, x, y, klass, anchor, target)
		// richText gives every phrase the attributes of its font.
		return renderer.paper.richTextLine(params.phrases as RichTextPhrase[], params.x, params.y, params.klass as string, params.anchor as string);
	}

	if (params.lane && params.dim) {
		const laneMargin = params.dim.font.size * 0.25;
		y += (params.dim.font.size + laneMargin) * params.lane;
	}

	// The text is drawn from the font and its attributes, which are taken from the
	// dim if there is one, and from the formatting otherwise. The attributes are the
	// ones of the SVG text element, with the position and the anchor added to them.
	let hash: FontAndAttr;
	if (params.dim) {
		hash = params.dim;
		hash.attr.class = params.klass as string;
	} else
		// "debugfont" is not in the formatting, and calc gives any such name the default font.
		hash = renderer.controller.getFontAndAttr.calc(params.type as FontName | Font, params.klass);
	const attr = hash.attr as PlacedAttributes;
	if (params.anchor)
		attr["text-anchor"] = params.anchor;
	if (params['dominant-baseline'])
		attr["dominant-baseline"] = params['dominant-baseline'];
	attr.x = params.x;
	attr.y = y;
	if (!params.centerVertically)
		attr.y += hash.font.size;
	if (params.type === 'debugfont') {
		console.log("Debug msg: " + String(params.text));
		attr.stroke = "#ff0000";
	}
	if (params.cursor) {
		attr.cursor = params.cursor;
	}

	// MAE 9 May 2025 for free text blocks
	let text: string;
	if (params.name === "free-text"){
		text = (params.text as string).replace(/^[ \t]*\n/gm, ' \n');
	}
	else{
		text = (params.text as string).replace(/\n\n/g, "\n \n");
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
			renderer.paper.openGroup({ klass: attr['class'], fill: renderer.foregroundColor, "data-name": params.name });
		if (attr["text-anchor"] === "end") {
			attr.x -= hash.font.padding;
		} else if (attr["text-anchor"] === "start") {
			attr.x += hash.font.padding;
		}
		attr.y += hash.font.padding;
		delete attr['class'];
	}
	if (params.noClass)
		delete attr['class'];
	attr.x = roundNumber(attr.x);
	attr.y = roundNumber(attr.y);
	if (params.name)
		attr["data-name"] = params.name;
	let elem: SVGTextElement | SVGGElement | null | undefined = renderer.paper.text(text, attr);
	if (hash.font.box) {
		const size = elem.getBBox();

		let delta = 0;
		if (attr["text-anchor"] === "middle") {
			delta = size.width / 2 + hash.font.padding;
		} else if (attr["text-anchor"] === "end") {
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
