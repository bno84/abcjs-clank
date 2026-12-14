// drawTriplet: draws the number of a triplet, or other tuplet, and its bracket
// if the notes are not beamed. They are drawn in a group that can be selected.

import sprintf from './sprintf.ts';
import renderText from './text.ts';
import printPath from './print-path.ts';
import roundNumber from './round-number.ts';
import type TripletElem from '../creation/elements/triplet-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawTriplet(renderer: DrawRenderer, params: TripletElem, selectables: Selectables): SVGGElement | null | undefined {
	renderer.paper.openGroup({ klass: renderer.controller.classes.generate('triplet ' + params.durationClass), "data-name": "triplet" });
	// The layout sets these when it closes the triplet; the anchor and the end are only needed without a beam.
	const anchor2 = params.anchor2 as NonNullable<TripletElem['anchor2']>;
	if (!params.hasBeam) {
		drawBracket(renderer, params.anchor1.x, params.startNote as number, anchor2.x + anchor2.w, params.endNote as number, params.up as boolean);
	}
	// HACK: adjust the position of "3". It is too high in all cases so we fudge it by subtracting 1 here.
	renderText(renderer, { x: params.xTextPos as number, y: renderer.calcY((params.yTextPos as number) - 1), text: "" + params.number, type: 'tripletfont', anchor: "middle", centerVertically: true, noClass: true, name: "" + params.number }, true);
	const g = renderer.paper.closeGroup();
	selectables.wrapSvgEl({ el_type: "triplet", startChar: -1, endChar: -1 }, g);
	return g;
}

function drawLine(l: number, t: number, r: number, b: number): string {
	return sprintf("M %f %f L %f %f", roundNumber(l), roundNumber(t), roundNumber(r), roundNumber(b));
}

function drawBracket(renderer: DrawRenderer, x1: number, y1: number, x2: number, y2: number, up: boolean): void {
	y1 = renderer.calcY(y1);
	y2 = renderer.calcY(y2);
	const bracketHeight = up ? 5 : -5;

	// Draw vertical lines at the beginning and end
	let pathString = "";
	pathString += drawLine(x1, y1, x1, y1 + bracketHeight);
	pathString += drawLine(x2, y2, x2, y2 + bracketHeight);

	// figure out midpoints to draw the broken line.
	const midX = x1 + (x2 - x1) / 2;
	//var midY = y1 + (y2-y1)/2;
	const gapWidth = 8;
	const slope = (y2 - y1) / (x2 - x1);
	const leftEndX = midX - gapWidth;
	const leftEndY = y1 + (leftEndX - x1) * slope;
	pathString += drawLine(x1, y1, leftEndX, leftEndY);
	const rightStartX = midX + gapWidth;
	const rightStartY = y1 + (rightStartX - x1) * slope;
	pathString += drawLine(rightStartX, rightStartY, x2, y2);
	printPath(renderer, { path: pathString, stroke: renderer.foregroundColor, "data-name": "triplet-bracket" });
}

export default drawTriplet;
