import renderText from './text.ts';
import glyphs from '../creation/glyphs.ts';
import elementGroup from './group-elements.ts';
import type { DrawRenderer } from './draw-renderer.ts';

/** How to draw a symbol. */
export interface PrintSymbolOptions {
	scalex?: number | undefined;
	scaley?: number | undefined;
	klass?: string | undefined;
	stroke?: string | undefined;
	fill?: string | undefined;
	name?: string | undefined;
}

/**
 * assumes this.y is set appropriately
 * if symbol is a multichar string without a . (as in scripts.staccato) 1 symbol per char is assumed
 * not scaled if not in printgroup
 */
function printSymbol(renderer: DrawRenderer, x: number, offset: number, symbol: string | null | undefined, options: PrintSymbolOptions): SVGPathElement | SVGGElement | null | undefined {
	// TODO-PER: what happened to scalex, and scaley? That might have been a bug introduced in refactoring
	let el: SVGPathElement | null | undefined;
	let ycorr: number;
	if (!symbol) return null;
	if (symbol.length > 1 && symbol.indexOf(".") < 0) {
		const groupClass = elementGroup.isInGroup() ? '' : options.klass // If this is already in a group then don't repeat the classes for the sub-group)
		renderer.paper.openGroup({ "data-name": options.name, klass: groupClass });
		let dx = 0;
		for (let i = 0; i < symbol.length; i++) {
			const s = symbol.charAt(i);
			ycorr = glyphs.getYCorr(s);
			el = glyphs.printSymbol(x + dx, renderer.calcY(offset + ycorr), s, renderer.paper, { stroke: options.stroke, fill: options.fill });
			if (el) {
				if (i < symbol.length - 1)
					dx += kernSymbols(s, symbol.charAt(i + 1), glyphs.getSymbolWidth(s));
			} else {
				renderText(renderer, { x: x, y: renderer.y, text: "no symbol:" + symbol, type: "debugfont", klass: 'debug-msg', anchor: 'start' }, false);
			}
		}
		const g = renderer.paper.closeGroup();
		return g;
	} else {
		ycorr = glyphs.getYCorr(symbol);
		if (elementGroup.isInGroup()) {
			el = glyphs.printSymbol(x, renderer.calcY(offset + ycorr), symbol, renderer.paper, { "data-name": options.name });
		} else {
			el = glyphs.printSymbol(x, renderer.calcY(offset + ycorr), symbol, renderer.paper, { klass: options.klass, stroke: options.stroke, fill: options.fill, "data-name": options.name });
		}
		if (el) {
			return el;
		}
		renderText(renderer, { x: x, y: renderer.y, text: "no symbol:" + symbol, type: "debugfont", klass: 'debug-msg', anchor: 'start' }, false);
		return null;
	}
}

function kernSymbols(lastSymbol: string, thisSymbol: string, lastSymbolWidth: number): number {
	// This is just some adjustments to make it look better.
	let width = lastSymbolWidth;
	if (lastSymbol === 'f' && thisSymbol === 'f')
		width = width * 2 / 3;
	if (lastSymbol === 'p' && thisSymbol === 'p')
		width = width * 5 / 6;
	if (lastSymbol === 'f' && thisSymbol === 'z')
		width = width * 5 / 8;
	return width;
}

export default printSymbol;
