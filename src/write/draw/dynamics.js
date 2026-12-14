// drawDynamics: draws a dynamic mark, such as p or ff, from its glyphs. The
// params say where: anchor.x for the x, and the pitch. Returns the elements drawn.

import printSymbol from './print-symbol.js';

function drawDynamics(renderer, params, selectables) {
	if (params.pitch === undefined)
		window.console.error("Dynamic Element y-coordinate not set.");
	const scalex = 1;
	const scaley = 1;
	const el = printSymbol(renderer, params.anchor.x, params.pitch, params.dec, {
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
