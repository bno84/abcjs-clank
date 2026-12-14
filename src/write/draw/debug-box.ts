// printDebugBox: draws a translucent box behind the music, for the showDebug
// option, and labels it with the comment if there is one.
// The box is a rectBeneath, so it is drawn behind the music. The attributes give
// its position and size, its fill and stroke, and how see-through they are.
// The comment is written at the left edge, at the box's y.

import type { RectBeneathAttributes } from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function printDebugBox(renderer: DrawRenderer, attr: RectBeneathAttributes, comment?: string): void {
	renderer.paper.rectBeneath(attr);
	if (comment)
		renderer.paper.text(comment, { x: 0, y: attr.y + 7, "text-anchor": "start", "font-size": "14px", fill: "rgba(0,0,255,.4)", stroke: "rgba(0,0,255,.4)" });
}

export default printDebugBox;
