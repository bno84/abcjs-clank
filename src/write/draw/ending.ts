// drawEnding: draws a volta bracket, the line over the bars of an ending,
// with a hook at each end that has an anchor, and the ending's number or text.

import sprintf from './sprintf.ts';
import renderText from './text.ts';
import printPath from './print-path.ts';
import roundNumber from './round-number.ts';
import type EndingElem from '../creation/elements/ending-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawEnding(renderer: DrawRenderer, params: EndingElem, linestartx: number, lineendx: number, selectables: Selectables): Array<SVGGElement | null | undefined> {
	if (params.pitch === undefined)
		window.console.error("Ending Element y-coordinate not set.");
	// An unset pitch is logged above, and the ending goes to NaN as before.
	const pitch = params.pitch as number;
	const y = roundNumber(renderer.calcY(pitch));
	const height = 20;
	let pathString = '';

	if (params.anchor1) {
		linestartx = roundNumber(params.anchor1.x + params.anchor1.w);
		pathString += sprintf("M %f %f L %f %f ",
			linestartx, y, linestartx, roundNumber(y + height));
	}

	if (params.anchor2) {
		lineendx = roundNumber(params.anchor2.x);
		pathString += sprintf("M %f %f L %f %f ",
			lineendx, y, lineendx, roundNumber(y + height));
	}

	pathString += sprintf("M %f %f L %f %f ",
		linestartx, y, lineendx, y);
	renderer.paper.openGroup({
		klass: renderer.controller.classes.generate("ending"),
		// MAE 17 May 2025 - Ending numbers not being drawn in correct color
		fill: renderer.foregroundColor,
		"data-name": "ending"
	});
	printPath(renderer, {
		path: pathString,
		stroke: renderer.foregroundColor,
		fill: renderer.foregroundColor,
		"data-name": "line"
	});
	if (params.anchor1)
		renderText(renderer, {
			x: roundNumber(linestartx + 5),
			y: roundNumber(renderer.calcY(pitch - 0.5)),
			text: params.text,
			type: 'repeatfont',
			klass: 'ending',
			anchor: "start",
			noClass: true,
			name: params.text
		});
	const g = renderer.paper.closeGroup();
	selectables.wrapSvgEl({ el_type: "ending", startChar: -1, endChar: -1 }, g);
	return [g];
}

export default drawEnding;
