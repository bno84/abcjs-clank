// printStaffLine: draws one line of a staff at a pitch, from x1 to x2.
// dy is the half thickness of the line. Also used for ledger lines.
//
// The pitch is relative to the staff that is being drawn, so the line is put
// at renderer.calcY(pitch). The class and the name are optional: they go on
// the line as its `class` and `data-name` attributes. The line is drawn by
// printLine, which also handles Firefox.

import printLine from './print-line.ts';
import type { DrawRenderer } from './draw-renderer.ts';

function printStaffLine(renderer: DrawRenderer, x1: number, x2: number, pitch: number, klass: string | null | undefined, name: string | null | undefined, dy: number): SVGLineElement | SVGPathElement {
	const y = renderer.calcY(pitch);
	return printLine(renderer, x1, x2, y, klass, name, dy);
}

export default printStaffLine;
