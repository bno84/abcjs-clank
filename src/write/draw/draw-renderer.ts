// The part of the renderer that the drawing code uses, and of the controller
// that is reached through it. The renderer and the controller are JavaScript,
// so this describes them from the drawing side.

import type { TuneData } from '../../data/model.ts';
import type Classes from '../helpers/classes.ts';
import type GetFontAndAttr from '../helpers/get-font-and-attr.ts';
import type GetTextSize from '../helpers/get-text-size.ts';
import type Svg from '../svg.ts';

/** The page margins, in pixels. */
export interface DrawPadding {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

/** The vertical spaces that the drawing code reads, in pixels. */
export interface DrawSpacing {
	music: number;
	staffSeparation: number;
}

/** The engraver controller, as far as drawing is concerned. */
export interface DrawController {
	classes: Classes;
	getFontAndAttr: GetFontAndAttr;
	getTextSize: GetTextSize;
	/** The width of the staff, in pixels. */
	width: number;
	renderer: DrawRenderer;
}

/** The renderer: the paper that the music is drawn on, and the position on it. */
export interface DrawRenderer {
	paper: Svg;
	controller: DrawController;
	/** The current vertical position, in pixels. */
	y: number;
	padding: DrawPadding;
	spacing: DrawSpacing;
	lineThickness: number;
	foregroundColor: string;
	isPrint: boolean;
	firefox: boolean;
	ariaLabel?: string;
	abctune: TuneData | null;
	/** The `showDebug` option: which of "box" and "grid" to draw. */
	showDebug?: string | string[];
	/** The bottom of the staff being drawn; set by drawVoice, and not read. */
	staffbottom?: number;
	/** The y for a pitch on the staff being drawn. */
	calcY(ofs: number): number;
	yToPitch(ofs: number): number;
	moveY(em: number, numLines?: number): void;
	absolutemoveY(y: number): void;
}
