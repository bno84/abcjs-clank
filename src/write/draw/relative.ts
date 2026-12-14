import renderText from './text.ts';
import printStem from './print-stem.ts';
import printStaffLine from './staff-line.ts';
import printSymbol from './print-symbol.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type { RelativeContent } from '../creation/elements/relative-element.ts';
import type Svg from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';

/** The text of an element that is drawn from a number or a string, such as a bar number. */
function labelOf(c: RelativeContent): string {
	return "" + (c as string | number);
}

/** The text of an element that is drawn as text. The layout gives these types a string (or a number, for the numbers). */
function textOf(c: RelativeContent): string {
	return c as string;
}

// drawRelativeElement: draws one child of an absolute element, by its type, and
// keeps what was drawn in graphelem. The types are:
//   symbol: a glyph, named by c, such as a clef or a notehead.
//   debug: a debug message, c, at the top.
//   tabNumber: a fret number, in the tab font, smaller and lower on a grace note.
//   barNumber: the number of the measure, in the measure font.
//   lyric: a syllable under the staff.
//   chord: a chord symbol, which can be moved to a lane of its own.
//   decoration: text that decorates a note, drawn with the annotation font.
//   text: an annotation, in the annotation font.
//   multimeasure-text: the number of measures of a multimeasure rest.
//   part: the name of a part, such as A or B.
//   bar: a bar line. It goes up to bartop, if there is one, to join the staves.
//   stem: the stem of a note, which is as wide as its line plus the line thickness.
//   ledger: a ledger line.
// The pitch is in steps on the staff, and is turned into a y with renderer.calcY.
// If the element has been scaled then the drawn element is scaled around its x and y.
function drawRelativeElement(renderer: DrawRenderer, params: RelativeElement, bartop?: number): SVGElement | null | undefined {
	if (params.pitch === undefined)
		window.console.error(params.type + " Relative Element y-coordinate not set.");
	// An unset pitch is logged above, and the element goes to NaN as before.
	const pitch = params.pitch as number;
	let y = renderer.calcY(pitch);
	switch (params.type) {
		case "symbol": {
			if (params.c === null) return null;
			let klass = "symbol";
			if (params.klass) klass += " " + params.klass;
			params.graphelem = printSymbol(renderer, params.x, pitch, textOf(params.c), {
				scalex: params.scalex,
				scaley: params.scaley,
				klass: renderer.controller.classes.generate(klass),
				//				fill:"none",
				//				stroke: renderer.foregroundColor,
				name: params.name as string
			});
			break;
		}
		case "debug":
			params.graphelem = renderText(renderer, { x: params.x, y: renderer.calcY(15), text: labelOf(params.c), type: "debugfont", klass: renderer.controller.classes.generate('debug-msg'), anchor: 'start', centerVertically: false, dim: params.dim }, false);
			break;
		case "tabNumber": {
			const hAnchor = "middle";
			let tabFont: 'tabnumberfont' | 'tabgracefont' = "tabnumberfont";
			let tabClass = 'abcjs-tab-number';
			if (params.isGrace) {
				tabFont = "tabgracefont";
				y += 2.5;
				tabClass = 'tab-grace'
			}
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: labelOf(params.c), type: tabFont, klass: renderer.controller.classes.generate(tabClass), anchor: hAnchor, centerVertically: false, dim: params.dim, cursor: 'default' }, false);
			break;
		}
		case "barNumber":
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: labelOf(params.c), type: "measurefont", klass: renderer.controller.classes.generate('bar-number'), anchor: "middle", dim: params.dim, name: "bar-number" }, true);
			break;
		case "lyric":
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: textOf(params.c), type: "vocalfont", klass: renderer.controller.classes.generate('lyric'), anchor: "middle", dim: params.dim, name: "lyric" }, false);
			break;
		case "chord":
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: textOf(params.c), type: 'gchordfont', klass: renderer.controller.classes.generate("chord"), anchor: "middle", dim: params.dim, lane: params.getLane(), name: "chord" }, false);
			break;
		case "decoration":
			// The +6 is to compensate for the placement of text in svg: to be on the same row as symbols, the y-coord needs to compensate for the center line.
			params.graphelem = renderText(renderer, { x: params.x, y: y + 6, text: textOf(params.c), type: 'annotationfont', klass: renderer.controller.classes.generate("annotation"), anchor: params.anchor, centerVertically: true, dim: params.dim }, false);
			break;
		case "text":
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: textOf(params.c), type: 'annotationfont', klass: renderer.controller.classes.generate("annotation"), anchor: "start", centerVertically: params.centerVertically, dim: params.dim, lane: params.getLane(), name: "annotation" }, false);
			break;
		case "multimeasure-text":
			params.graphelem = renderText(renderer, { x: params.x + params.w / 2, y: y, text: textOf(params.c), type: 'tempofont', klass: renderer.controller.classes.generate("rest"), anchor: "middle", centerVertically: false, dim: params.dim }, false);
			break;
		case "part":
			params.graphelem = renderText(renderer, { x: params.x, y: y, text: textOf(params.c), type: 'partsfont', klass: renderer.controller.classes.generate("part"), anchor: "start", dim: params.dim, name: textOf(params.c) }, true);
			break;
		case "bar":
			params.graphelem = printStem(renderer, params.x, (params.linewidth as number) + renderer.lineThickness, y, (bartop) ? bartop : renderer.calcY(params.pitch2 as number), null, "bar"); break; // bartop can't be 0
		case "stem": {
			const linewidth = params.linewidth as number;
			const stemWidth = linewidth > 0 ? linewidth + renderer.lineThickness : linewidth - renderer.lineThickness
			params.graphelem = printStem(renderer, params.x, stemWidth, y, renderer.calcY(params.pitch2 as number), 'abcjs-stem', 'stem'); break;
		}
		case "ledger":
			params.graphelem = printStaffLine(renderer, params.x, params.x + params.w, pitch, "abcjs-ledger", "ledger", 0.35 + renderer.lineThickness); break;
	}
	if (params.scalex !== 1 && params.graphelem) {
		scaleExistingElem(renderer.paper, params.graphelem, params.scalex, params.scaley, params.x, y);
	}
	return params.graphelem;
}

function scaleExistingElem(paper: Svg, elem: Element, scaleX: number, scaleY: number, x: number, y: number): void {
	paper.setAttributeOnElement(elem, {
		transform:"translate(" + x +" " + y + ") scale(" + scaleX + "," + scaleY + ") translate(-" + x +" -" + y + ")"
	});
}

export default drawRelativeElement;
