// drawDynamics: draws a dynamic mark, such as p or ff, from its glyphs. The
// params say where: anchor.x for the x, and the pitch. Returns the elements drawn.

import printSymbol from './print-symbol.ts';
import type DynamicDecoration from '../creation/elements/dynamic-decoration.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawDynamics(renderer: DrawRenderer, params: DynamicDecoration, selectables: Selectables): Array<SVGElement | null | undefined> {
	if (params.pitch === undefined)
		window.console.error("Dynamic Element y-coordinate not set.");
	const scalex = 1;
	const scaley = 1;
	// An unset pitch is logged above, and the symbol goes to NaN as before.
	const el = printSymbol(renderer, params.anchor.x, params.pitch as number, params.dec, {
		scalex: scalex,
		scaley: scaley,
		klass: renderer.controller.classes.generate('decoration dynamics'),
		fill: renderer.foregroundColor,
		stroke: "none",
		name: "dynamics"
	});
	selectables.wrapSvgEl({ el_type: "dynamicDecoration", startChar: -1, endChar: -1, decoration: params.dec }, el);
	return [el];
}

export default drawDynamics;
