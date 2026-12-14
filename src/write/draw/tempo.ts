// drawTempo: draws a tempo mark: the text before it, a note, "= bpm", and the
// text after it, each next to the one before. The parts that are not there are left out.

import drawRelativeElement from './relative.ts';
import renderText from './text.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type TempoElement from '../creation/elements/tempo-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function drawTempo(renderer: DrawRenderer, params: TempoElement): void {
	// The layout sets the x.
	let x = params.x as number;
	if (params.pitch === undefined)
		window.console.error("Tempo Element y-coordinate not set.");

	//var tempoGroup;
	params.tempo.el_type = "tempo";
	//	renderer.wrapInAbsElem(params.tempo, "abcjs-tempo", function () {
	//renderer.paper.openGroup({klass: renderer.controller.classes.generate("tempo wha")});
	// The text is aligned with extra room for descenders but numbers look like they are a little too high, so bump it a little.
	// An unset pitch is logged above, and the text goes to NaN as before.
	const y = renderer.calcY(params.pitch as number) + 2;
	let text;
	let size;
	if (params.tempo.preString) {
		text = renderText(renderer, { x: x, y: y, text: params.tempo.preString, type: 'tempofont', klass: 'abcjs-tempo', anchor: "start", noClass: true, name: "pre" }, true);
		// The tempo font has no box, so this is the text element and not a group.
		size = renderer.controller.getTextSize.calc(params.tempo.preString, 'tempofont', 'tempo', text as SVGTextElement);
		const preWidth = size.width;
		const charWidth = preWidth / params.tempo.preString.length; // Just get some average number to increase the spacing.
		x += preWidth + charWidth;
	}
	if (params.note) {
		params.note.setX(x);
		for (let i = 0; i < params.note.children.length; i++)
			drawRelativeElement(renderer, params.note.children[i] as RelativeElement, x);
		x += (params.note.w + 5);
		const str = "= " + String(params.tempo.bpm);
		text = renderText(renderer, { x: x, y: y, text: str, type: 'tempofont', klass: 'abcjs-tempo', anchor: "start", noClass: true, name: "beats" });
		size = renderer.controller.getTextSize.calc(str, 'tempofont', 'tempo', text as SVGTextElement);
		const postWidth = size.width;
		const charWidth2 = postWidth / str.length; // Just get some average number to increase the spacing.
		x += postWidth + charWidth2;
	}
	if (params.tempo.postString) {
		renderText(renderer, { x: x, y: y, text: params.tempo.postString, type: 'tempofont', klass: 'abcjs-tempo', anchor: "start", noClass: true, name: "post" }, true);
	}
	//tempoGroup = renderer.paper.closeGroup();
	//	});
	//return [tempoGroup];
}

export default drawTempo;
