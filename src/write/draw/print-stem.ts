import elementGroup from './group-elements.ts';
import roundNumber from './round-number.ts';
import type { SvgAttributes } from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function printStem(renderer: DrawRenderer, x: number, dx: number, y1: number, y2: number, klass?: string | null, name?: string | null): SVGLineElement | SVGPathElement {
	if (dx < 0 || y1 < y2) { // correct path "handedness" for intersection with other elements
		const tmp = roundNumber(y2);
		y2 = roundNumber(y1);
		y1 = tmp;
	} else {
		y1 = roundNumber(y1);
		y2 = roundNumber(y2);
	}
	x = roundNumber(x);
	const x2 = roundNumber(x + dx);
	// TODO-PER: This fixes a firefox bug where it isn't displayed
	if (renderer.firefox) {
		x += dx / 2; // Because the x coordinate is the edge of where the line goes but the width widens from the middle.
		const attr: SvgAttributes = {
			x1: x,
			x2: x,
			y1: y1,
			y2: y2,
			stroke: renderer.foregroundColor,
			'stroke-width': Math.abs(dx)
		}
		if (klass)
			attr['class'] = klass;
		if (name)
			attr['data-name'] = name;
		
		return renderer.paper.lineToBack(attr);
	}
	const pathArray = [["M", x, y1], ["L", x, y2], ["L", x2, y2], ["L", x2, y1], ["z"]];
	let path = "";
	for (const segment of pathArray)
		path += segment.join(" ");
	const attr: SvgAttributes = { path };
	if (klass)
		attr['class'] = klass;
	if (name)
		attr['data-name'] = name;
	if (!elementGroup.isInGroup()) {
		attr.stroke = "none";
		attr.fill = renderer.foregroundColor;
	}
	return renderer.paper.pathToBack(attr);
}

export default printStem;
