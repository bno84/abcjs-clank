// printPath: draws a path in the SVG, with the attributes it is given. Every
// shape in the music that is a path goes through here.

import type { SvgAttributes } from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function printPath(renderer: DrawRenderer, attrs: SvgAttributes): SVGPathElement {
	const ret = renderer.paper.path(attrs);

	return ret;
}

export default printPath;
