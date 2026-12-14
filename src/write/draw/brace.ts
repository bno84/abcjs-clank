// drawBrace: draws the brace or bracket that joins staves at the left, with the
// name of the staves written beside it if there is one. Returns what it drew.

import sprintf from './sprintf.ts';
import spacing from '../helpers/spacing.ts';
import renderText from './text.ts';
import type BraceElem from '../creation/elements/brace-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

/** Seven numbers: the offsets of the points of a curve. */
type CurveOffsets = [number, number, number, number, number, number, number];

function drawBrace(renderer: DrawRenderer, params: BraceElem, selectables: Selectables): SVGElement | null | undefined {
	// The absoluteY number is the spot where the note on the first ledger line is drawn (i.e. middle C if treble clef)
	// The STEP offset here moves it to the top and bottom lines
	const startY = (params.startVoice.staff.absoluteY as number) - spacing.STEP * 10;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a missing staff
	if (params.endVoice && params.endVoice.staff)
		params.endY = (params.endVoice.staff.absoluteY as number) - spacing.STEP * 2;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a missing staff
	else if (params.lastContinuedVoice && params.lastContinuedVoice.staff)
		params.endY = (params.lastContinuedVoice.staff.absoluteY as number) - spacing.STEP * 2;
	else
		params.endY = (params.startVoice.staff.absoluteY as number) - spacing.STEP * 2;
	// The layout sets the x.
	return draw(renderer, params.x as number, startY, params.endY, params.type, params.header, selectables);
}

function straightPath(renderer: DrawRenderer, xLeft: number, yTop: number, yBottom: number, type: string): SVGPathElement {
	xLeft += spacing.STEP;
	const xLineWidth = spacing.STEP * 0.75;
	const yOverlap = spacing.STEP * 0.75;
	const height = yBottom - yTop;
	// Straight line
	let pathString = sprintf("M %f %f l %f %f l %f %f l %f %f z",
		xLeft, yTop - yOverlap, // top left line
		0, height + yOverlap * 2, // bottom left line
		xLineWidth, 0, // bottom right line
		0, - (height + yOverlap * 2) // top right line
	);
	// Top arm
	const wCurve = spacing.STEP * 2;
	const hCurve = spacing.STEP;
	pathString += sprintf("M %f %f q %f %f %f %f q %f %f %f %f z",
		xLeft + xLineWidth, yTop - yOverlap, // top left arm
		wCurve * 0.6, hCurve * 0.2,
		wCurve, -hCurve, // right point
		-wCurve * 0.1, hCurve * 0.3,
		-wCurve, hCurve + spacing.STEP // left bottom
	);
	// Bottom arm
	pathString += sprintf("M %f %f q %f %f %f %f q %f %f %f %f z",
		xLeft + xLineWidth, yTop + yOverlap + height, // bottom left arm
		wCurve * 0.6, -hCurve * 0.2,
		wCurve, hCurve, // right point
		-wCurve * 0.1, -hCurve * 0.3,
		-wCurve, -hCurve - spacing.STEP // left bottom
	);
	return renderer.paper.path({ path: pathString, stroke: renderer.foregroundColor, fill: renderer.foregroundColor, 'class': renderer.controller.classes.generate(type), "data-name": type });
}

function curvyPath(renderer: DrawRenderer, xLeft: number, yTop: number, yBottom: number, type: string): SVGPathElement {
	const yHeight = yBottom - yTop;

	let pathString = curve(xLeft,
		yTop,
		[7.5, -8, 21, 0, 18.5, -10.5, 7.5],
		[0, yHeight / 5.5, yHeight / 3.14, yHeight / 2, yHeight / 2.93, yHeight / 4.88, 0]);

	pathString += curve(xLeft,
		yTop,
		[0, 17.5, -7.5, 6.6, -5, 20, 0],
		[yHeight / 2, yHeight / 1.46, yHeight / 1.22, yHeight, yHeight / 1.19, yHeight / 1.42, yHeight / 2]);

	return renderer.paper.path({ path: pathString, stroke: renderer.foregroundColor, fill: renderer.foregroundColor, 'class': renderer.controller.classes.generate(type), "data-name": type });
}

function curve(xLeft: number, yTop: number, xCurve: CurveOffsets, yCurve: CurveOffsets): string {
	return sprintf("M %f %f C %f %f %f %f %f %f C %f %f %f %f %f %f z",
		xLeft + xCurve[0], yTop + yCurve[0],
		xLeft + xCurve[1], yTop + yCurve[1],
		xLeft + xCurve[2], yTop + yCurve[2],
		xLeft + xCurve[3], yTop + yCurve[3],
		xLeft + xCurve[4], yTop + yCurve[4],
		xLeft + xCurve[5], yTop + yCurve[5],
		xLeft + xCurve[6], yTop + yCurve[6]);
}

function draw(renderer: DrawRenderer, xLeft: number, yTop: number, yBottom: number, type: 'brace' | 'bracket', header: string | undefined, selectables: Selectables): SVGElement | null | undefined {//Tony
	let ret: SVGElement | null | undefined;
	if (header) {
		renderer.paper.openGroup({ klass: renderer.controller.classes.generate("staff-extra voice-name"), "data-name": type });
		let position = yTop + (yBottom - yTop) / 2;
		position = position - renderer.controller.getTextSize.baselineToCenter(header, "voicefont", 'staff-extra voice-name', 0, 1);

		renderText(renderer, {
			x: renderer.padding.left,
			y: position,
			text: header,
			type: 'voicefont',
			klass: 'staff-extra voice-name',
			anchor: 'start',
			centerVertically: true
		});
	}
	if (type === "brace")
		ret = curvyPath(renderer, xLeft, yTop, yBottom, type);
	else
		ret = straightPath(renderer, xLeft, yTop, yBottom, type);
	if (header) {
		ret = renderer.paper.closeGroup();
	}
	selectables.wrapSvgEl({ el_type: type, startChar: -1, endChar: -1 }, ret);

	return ret;
}
export default drawBrace;
