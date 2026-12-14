// drawBeam: draws the beams of a beamed group of notes as one filled path.
// The y coordinates of the beams are pitches, and the x coordinates are pixels.

import printPath from './print-path.ts';
import roundNumber from './round-number.ts';
import type BeamElem from '../creation/elements/beam-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function drawBeam(renderer: DrawRenderer, params: BeamElem): SVGPathElement[] | undefined {
	if (params.beams.length === 0) return;

	let pathString = "";
	for (const beam of params.beams) {
		if (beam.split) {
			const slope = getSlope(renderer, beam.startX, beam.startY, beam.endX, beam.endY);
			const xes: Array<[number, number]> = [];
			for (let j = 0; j < beam.split.length; j += 2) {
				// An odd number of split points leaves the last one without an end, which is NaN below.
				xes.push([beam.split[j] as number, beam.split[j + 1] as number]);
			}
			for (const [x1, x2] of xes) {
				const y1 = getY(beam.startX, beam.startY, slope, x1);
				const y2 = getY(beam.startX, beam.startY, slope, x2);
				pathString += draw(renderer, x1, y1, x2, y2, beam.dy);
			}
		} else
			pathString += draw(renderer, beam.startX, beam.startY, beam.endX, beam.endY, beam.dy);
	}
	const durationClass = ("abcjs-d" + params.duration).replace(/\./g, "-");
	const klasses = renderer.controller.classes.generate('beam-elem ' + durationClass);
	const el = printPath(renderer, {
		path: pathString,
		stroke: "none",
		fill: renderer.foregroundColor,
		'class': klasses
	});
	return [el];
}

function draw(renderer: DrawRenderer, startX: number, startY: number, endX: number, endY: number, dy: number): string {
	// the X coordinates are actual coordinates, but the Y coordinates are in pitches.
	startY = roundNumber(renderer.calcY(startY));
	endY = roundNumber(renderer.calcY(endY));
	startX = roundNumber(startX);
	endX = roundNumber(endX);
	const startY2 = roundNumber(startY + dy);
	const endY2 = roundNumber(endY + dy);
	return "M" + startX + " " + startY + " L" + endX + " " + endY +
		"L" + endX + " " + endY2 + " L" + startX + " " + startY2 + "z";
}

function getSlope(renderer: DrawRenderer, startX: number, startY: number, endX: number, endY: number): number {
	return (endY - startY) / (endX - startX);
}

function getY(startX: number, startY: number, slope: number, currentX: number): number {
	const x = currentX - startX;
	return startY + x * slope;
}

export default drawBeam;
