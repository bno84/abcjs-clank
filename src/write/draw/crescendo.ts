// drawCrescendo: draws a crescendo or diminuendo as two lines, a wedge, that
// goes from the first anchor to the second. The direction is < or >.

import sprintf from './sprintf.ts';
import printPath from './print-path.ts';
import roundNumber from './round-number.ts';
import type CrescendoElem from '../creation/elements/crescendo-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawCrescendo(renderer: DrawRenderer, params: CrescendoElem, selectables: Selectables): SVGPathElement[] {
	if (params.pitch === undefined)
		window.console.error("Crescendo Element y-coordinate not set.");
	// An unset pitch is logged above, and the wedge goes to NaN as before.
	const y = renderer.calcY(params.pitch as number) + 4; // This is the top pixel to use (it is offset a little so that it looks good with the volume marks.)
	const height = 8;

	// TODO-PER: This is just a quick hack to make the dynamic marks not crash if they are mismatched. See the slur treatment for the way to get the beginning and end.
	const left = params.anchor1 ? params.anchor1.x : 0;
	const right = params.anchor2 ? params.anchor2.x : 800;

	let el;
	if (params.dir === "<") {
		el = drawLine(renderer, y + height / 2, y, y + height / 2, y + height, left, right);
	} else {
		el = drawLine(renderer, y, y + height / 2, y + height, y + height / 2, left, right);
	}
	selectables.wrapSvgEl({ el_type: "dynamicDecoration", startChar: -1, endChar: -1 }, el);
	return [el];
}

function drawLine(renderer: DrawRenderer, y1: number, y2: number, y3: number, y4: number, left: number, right: number): SVGPathElement {
	y1 = roundNumber(y1);
	y2 = roundNumber(y2);
	y3 = roundNumber(y3);
	y4 = roundNumber(y4);
	left = roundNumber(left);
	right = roundNumber(right);

	const pathString = sprintf("M %f %f L %f %f M %f %f L %f %f",
		left, y1, right, y2, left, y3, right, y4);
	return printPath(renderer, { path: pathString, highlight: "stroke", stroke: renderer.foregroundColor, 'class': renderer.controller.classes.generate('dynamics decoration'), "data-name": "dynamics" });
}

export default drawCrescendo;
