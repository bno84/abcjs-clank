import sprintf from './sprintf.ts';
import roundNumber from './round-number.ts';
import type { ClassCounters } from '../helpers/classes.ts';
import type TieElem from '../creation/elements/tie-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawTie(renderer: DrawRenderer, params: TieElem, linestartx: number, lineendx: number, selectables: Selectables): SVGPathElement[] {
	layout(params, linestartx, lineendx);

	let klass = '';
	if (params.anchor1) {
		const counters = params.anchor1.parent.counters as ClassCounters;
		klass += 'abcjs-start-m' + String(counters.measure) + '-n' + String(counters.note);
	} else
		klass += 'abcjs-start-edge';
	if (params.anchor2) {
		const counters = params.anchor2.parent.counters as ClassCounters;
		klass += ' abcjs-end-m' + String(counters.measure) + '-n' + String(counters.note);
	} else
		klass += ' abcjs-end-edge';
	if (params.hint)
		klass = "abcjs-hint";
	const fudgeY = params.fixedY ? 1.5 : 0; // TODO-PER: This just compensates for drawArc, which contains too much knowledge of ties and slurs.
	const el = drawArc(renderer, params.startX, params.endX, params.startY + fudgeY, params.endY + fudgeY, params.above, klass, params.isTie, params.dotted);
	let startChar = -1
	// This gets the start and end points of the contents of the slur. We assume that the parenthesis are just to the outside of that.
	if (params.anchor1 && !params.isTie)
		startChar = (params.anchor1.parent.abcelem.startChar as number) - 1
	let endChar = -1
	if (params.anchor2 && !params.isTie)
		endChar = (params.anchor2.parent.abcelem.endChar as number) + 1

	selectables.wrapSvgEl({ el_type: "slur", startChar: startChar, endChar: endChar }, el);
	return [el];
}

// TODO-PER: I think params part should have been done earlier in the layout pass.
function layout(params: TieElem, lineStartX: number, lineEndX: number): void {
	// We now have all of the input variables set, so we can figure out the start and ending x,y coordinates, and finalize the direction of the arc.

	// Ties and slurs are handled a little differently, so do calculations for them separately.
	if (!params.anchor1 || !params.anchor2)
		params.isTie = true; // if the slur goes off the end of the line, then draw it like a tie
	else if (params.anchor1.pitch === params.anchor2.pitch && params.internalNotes.length === 0)
		params.isTie = true;
	else
		params.isTie = false;

	if (params.isTie) {
		params.calcTieDirection();
		params.calcX(lineStartX, lineEndX);
		params.calcTieY();

	} else {
		params.calcSlurDirection();
		params.calcX(lineStartX, lineEndX);
		params.calcSlurY();
	}
	params.avoidCollisionAbove();
}

function drawArc(renderer: DrawRenderer, x1: number, x2: number, pitch1: number, pitch2: number, above: boolean, klass: string, isTie: boolean | undefined, dotted: boolean | undefined): SVGPathElement {
	// If it is a tie vs. a slur, draw it shallower.
	const spacing = isTie ? 1.2 : 1.5;

	x1 = roundNumber(x1 + 6);
	x2 = roundNumber(x2 + 4);
	pitch1 = pitch1 + ((above) ? spacing : -spacing);
	pitch2 = pitch2 + ((above) ? spacing : -spacing);
	const y1 = roundNumber(renderer.calcY(pitch1));
	const y2 = roundNumber(renderer.calcY(pitch2));

	//unit direction vector
	const dx = x2 - x1;
	const dy = y2 - y1;
	const norm = Math.sqrt(dx * dx + dy * dy);
	const ux = dx / norm;
	const uy = dy / norm;

	const flatten = norm / 3.5;
	const maxFlatten = isTie ? 10 : 25;  // If it is a tie vs. a slur, draw it shallower.
	const curve = ((above) ? -1 : 1) * Math.min(maxFlatten, Math.max(4, flatten));

	const controlx1 = roundNumber(x1 + flatten * ux - curve * uy);
	const controly1 = roundNumber(y1 + flatten * uy + curve * ux);
	const controlx2 = roundNumber(x2 - flatten * ux - curve * uy);
	const controly2 = roundNumber(y2 - flatten * uy + curve * ux);
	const thickness = 2;
	if (klass)
		klass += ' slur';
	else
		klass = 'slur';
	klass += isTie ? ' tie' : ' legato';
	let ret;
	if (dotted) {
		klass += ' dotted';
		const pathString2 = sprintf("M %f %f C %f %f %f %f %f %f", x1, y1,
			controlx1, controly1, controlx2, controly2, x2, y2);
		ret = renderer.paper.path({ path: pathString2, stroke: renderer.foregroundColor, fill: "none", 'stroke-dasharray': "5 5", 'class': renderer.controller.classes.generate(klass), "data-name": isTie ? "tie" : "slur" });
	} else {
		const pathString = sprintf("M %f %f C %f %f %f %f %f %f C %f %f %f %f %f %f z", x1, y1,
			controlx1, controly1, controlx2, controly2, x2, y2,
			roundNumber(controlx2 - thickness * uy), roundNumber(controly2 + thickness * ux), roundNumber(controlx1 - thickness * uy), roundNumber(controly1 + thickness * ux), x1, y1);
		ret = renderer.paper.path({ path: pathString, stroke: "none", fill: renderer.foregroundColor, 'class': renderer.controller.classes.generate(klass), "data-name": isTie ? "tie" : "slur" });
	}

	return ret;
}

export default drawTie;
