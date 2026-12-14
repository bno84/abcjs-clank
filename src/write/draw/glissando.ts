// drawGlissando: draws a glissando as a squiggly line between two note heads.
// The line is made of a start, a number of repeated wiggles, and an end.
//
// The anchors are the two notes. The line goes from the center of the first
// note head to the center of the second, with a margin at each end, so the
// squiggles never touch the note heads. A glissando needs at least one head on
// each of the notes; otherwise it is logged as an error.

import sprintf from './sprintf.ts';
import printPath from './print-path.ts';
import roundNumber from './round-number.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type GlissandoElem from '../creation/elements/glissando-element.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawGlissando(renderer: DrawRenderer, params: GlissandoElem, selectables: Selectables): SVGPathElement[] {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; heads is always an array
	if (!params.anchor1 || !params.anchor2 || !params.anchor1.heads || !params.anchor2.heads || params.anchor1.heads.length === 0 || params.anchor2.heads.length === 0)
		window.console.error("Glissando Element not set.");

	// Anchors that are not set are logged above, and fail here as before.
	const anchor1 = params.anchor1 as AbsoluteElement;
	const anchor2 = params.anchor2 as AbsoluteElement;
	const margin = 4;
	const leftY = renderer.calcY((anchor1.heads[0] as RelativeElement).pitch as number)
	const rightY = renderer.calcY((anchor2.heads[0] as RelativeElement).pitch as number)
	const leftX = anchor1.x + anchor1.w / 2
	const rightX = anchor2.x + anchor2.w / 2
	
	const len = lineLength(leftX, leftY, rightX, rightY)
	const marginLeft = anchor1.w / 2 + margin
	const marginRight = anchor2.w / 2 + margin
	const s = slope(leftX, leftY, rightX, rightY)
	const leftYAdj = getY(leftY, s, marginLeft)
	const num = numSquigglies(len - marginLeft - marginRight)

	const el = drawSquiggly(renderer, leftX + marginLeft, leftYAdj, num, s)
	selectables.wrapSvgEl({ el_type: "glissando", startChar: -1, endChar: -1 }, el);
	return [el];
}

function lineLength(leftX: number, leftY: number, rightX: number, rightY: number): number {
	// The length from notehead center to notehead center.
	const w = rightX - leftX
	const h = rightY - leftY
	return Math.sqrt(w * w + h * h)
}

function slope(leftX: number, leftY: number, rightX: number, rightY: number): number {
	return (rightY - leftY) / (rightX - leftX)
}

function getY(y: number, slope: number, xOfs: number): number {
	return roundNumber(y + (xOfs) * slope);
}

function numSquigglies(length: number): number {
	const endLen = 5; // The width of the end - that is, the non repeating part
	return Math.max(2, Math.floor((length - endLen * 2) / 6));
}

type Offsets = Array<[number, number]>;

const leftStart: Offsets = [[3.5, -4.8]]
const right: Offsets = [[1.5, -1], [.3, -.3], [-3.5, 3.8]]
const leftEnd: Offsets = [[-1.5, 2]]
const top: Offsets = [[3, 4], [3, -4]]
const bottom: Offsets = [[-3, 4], [-3, -4]]

function segment(arr: Offsets, slope: number): string {
	let ret = "";
	for (const [dx, dy] of arr) {
		ret += 'l' + dx + ' ' + getY(dy, slope, dx)
	}
	return ret
}

function drawSquiggly(renderer: DrawRenderer, x: number, y: number, num: number, slope: number): SVGPathElement {
	let p = sprintf("M %f %f", x, y);
	p += segment(leftStart, slope)
	let i
	for (i = 0; i < num; i++) {
		p += segment(top, slope)
	}
	p += segment(right, slope)
	for (i = 0; i < num; i++)
		p += segment(bottom, slope)
	p += segment(leftEnd, slope) + 'z'
	return printPath(renderer, { path: p, highlight: "stroke", stroke: renderer.foregroundColor, 'class': renderer.controller.classes.generate('decoration'), "data-name": "glissando" });
}

export default drawGlissando;
