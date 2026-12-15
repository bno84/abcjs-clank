//    abc_relative_element.js: Definition of the RelativeElement class.

// A RelativeElement is one thing that is drawn for an AbsoluteElement: a glyph, a
// line, or some text. Its x position is relative to the absolute element, and its
// y position is a pitch. See absolute-element for how they are placed.
//
// The parameters are:
//   c: what to draw: the name of a glyph, text, a number, or rich text for a part.
//      null for lines and stems.
//   dx: the x position, relative to the absolute element.
//   w: the minimum width taken up by this element (can include gratuitous space).
//   pitch: the y position, by pitch. Undefined for text that is placed above or
//      below the staff after the line is laid out.
//   opt: the options, all optional. Leaving one out, or passing 0 or "", uses its default:
//     type: what the element is, which decides how it is drawn: "symbol" (the
//        default), "debug", "lyric", "chord", "text", "part", "decoration",
//        "barNumber", "multimeasure-text", "stem", "bar", "none", "ledger" or
//        "tabNumber".
//     scalex, scaley: the scale of the glyph. Default 1.
//     pitch2: the other end of a line, such as a stem or bar.
//     linewidth: the width of a line.
//     klass: an extra class.
//     chordPos: the position of the note in its chord, counted from 1; null for a note alone.
//     anchor: how text is aligned. Default "middle".
//     thickness: the height of the element, centered on the pitch.
//     stemHeight: the length of a stem, added to the top, or the bottom when negative.
//     top, bottom: the vertical extent, if not the pitch.
//     dim: the font and attributes of text.
//     position: where text goes: "above", "below", "left", "right", or
//        "relative" for a chord with an explicit offset.
//     voiceNumber: the voice of a lyric.
//     height: the height of text, in pitches. Default 4.
//     name: the name of the element. Default c, or else the type.
//     realWidth: the width of text, if not w.
//
// Text that goes above or below the staff sets one of chordHeightAbove,
// chordHeightBelow, lyricHeightAbove, lyricHeightBelow or partHeightAbove to its
// height. The absolute element uses them to make room for it.
// Others add to it: parent is the absolute element it was added to. A note head
// gets a stemDir and highestVert, and drawing sets graphelem to what was drawn.

import type { ChordPlacement, RichTextPart } from '../../../data/model.ts';
import type { FontAndAttr } from '../../helpers/get-font-and-attr.ts';
import type AbsoluteElement from './absolute-element.ts';

/** What a relative element is, as the layout and drawRelativeElement tell them apart. */
export type RelativeElementType = 'symbol' | 'debug' | 'lyric' | 'chord' | 'text' | 'part' | 'decoration' |
	'barNumber' | 'multimeasure-text' | 'stem' | 'bar' | 'none' | 'ledger' | 'tabNumber';

/** Where text is put relative to its note; "relative" for a chord with an explicit offset. */
export type RelativePosition = ChordPlacement | 'relative' | 'hidden';

/** What a relative element shows: a glyph name, text, a number, or rich text for a part. Null for lines and stems. */
export type RelativeContent = string | number | RichTextPart[] | null;

/** The options, as described above. */
export interface RelativeElementOptions {
	scalex?: number | undefined;
	scaley?: number | undefined;
	type?: RelativeElementType | undefined;
	pitch2?: number | undefined;
	linewidth?: number | undefined;
	klass?: string | undefined;
	chordPos?: number | null | undefined;
	anchor?: string | undefined;
	thickness?: number | undefined;
	stemHeight?: number | undefined;
	dim?: FontAndAttr | undefined;
	position?: RelativePosition | undefined;
	voiceNumber?: number | undefined;
	height?: number | undefined;
	top?: number | undefined;
	bottom?: number | undefined;
	name?: string | undefined;
	realWidth?: number | undefined;
}

/** Which way a stem points. */
export type StemDirection = 'up' | 'down' | 'none';

/** A relative element after it is added to an absolute element. */
export type PlacedRelativeElement = RelativeElement & { parent: AbsoluteElement };

class RelativeElement {
	declare x: number;
	declare c: RelativeContent;
	declare dx: number;
	declare w: number;
	declare pitch: number | undefined;
	declare scalex: number;
	declare scaley: number;
	declare type: RelativeElementType;
	declare pitch2: number | undefined;
	declare linewidth: number | undefined;
	declare klass: string | undefined;
	declare chordPos: number | null | undefined;
	declare anchor: string;
	declare top: number | undefined;
	declare bottom: number | undefined;
	declare dim?: FontAndAttr;
	declare position?: RelativePosition;
	declare voiceNumber?: number;
	declare height: number;
	declare name: string | number | RichTextPart[];
	declare realWidth: number;
	declare centerVertically: boolean;
	/** A grace note, for a tablature number. */
	declare isGrace?: boolean;
	/** A tablature number for a note with an accidental. */
	declare isAltered?: boolean;
	/** The offset with the note head that it shares with the first voice; set by the layout. */
	declare adjustedWidth?: number;
	declare chordHeightAbove?: number;
	declare chordHeightBelow?: number;
	declare lyricHeightAbove?: number;
	declare lyricHeightBelow?: number;
	declare partHeightAbove?: number;
	/** The lane of a chord or annotation, when several share a note. */
	declare lane?: number;

	// Set by others, as described above.
	declare parent?: AbsoluteElement;
	declare stemDir?: StemDirection | null;
	declare highestVert?: number | undefined;
	declare graphelem?: SVGElement | null | undefined;

	constructor(c: RelativeContent, dx: number, w: number, pitch: number | undefined, opt?: RelativeElementOptions) {
		opt = opt || {};
		this.x = 0;
		this.c = c;      // character or path or string
		this.dx = dx;    // relative x position
		this.w = w;      // minimum width taken up by this element (can include gratuitous space)
		this.pitch = pitch; // relative y position by pitch
		this.scalex = opt.scalex || 1; // should the character/path be scaled?
		this.scaley = opt.scaley || 1; // should the character/path be scaled?
		this.type = opt.type || "symbol"; // cheap types.
		this.pitch2 = opt.pitch2;
		this.linewidth = opt.linewidth;
		this.klass = opt.klass;
		this.chordPos = opt.chordPos;
		this.anchor = opt.anchor ? opt.anchor : 'middle';
		this.top = pitch;
		// Without a pitch, these comparisons are false.
		if (this.pitch2 !== undefined && this.pitch2 > (this.top as number)) this.top = this.pitch2;
		this.bottom = pitch;
		if (this.pitch2 !== undefined && this.pitch2 < (this.bottom as number)) this.bottom = this.pitch2;
		// A thickness or stem height comes with a pitch; without one, the result is NaN, as upstream.
		if (opt.thickness) {
			this.top = (this.top as number) + opt.thickness / 2;
			this.bottom = (this.bottom as number) - opt.thickness / 2;
		}
		if (opt.stemHeight) {
			if (opt.stemHeight > 0)
				this.top = (this.top as number) + opt.stemHeight;
			else
				this.bottom = (this.bottom as number) + opt.stemHeight;
		}
		if (opt.dim)
			this.dim = opt.dim;
		if (opt.position)
			this.position = opt.position;
		if (opt.voiceNumber !== undefined)
			this.voiceNumber = opt.voiceNumber;
		this.height = opt.height ? opt.height : 4; // The +1 is to give a little bit of padding.
		if (opt.top)
			this.top = opt.top;
		if (opt.bottom)
			this.bottom = opt.bottom;
		if (opt.name)
			this.name = opt.name;
		else if (this.c)
			this.name = this.c;
		else
			this.name = this.type;
		if (opt.realWidth)
			this.realWidth = opt.realWidth;
		else
			this.realWidth = this.w;
		this.centerVertically = false;
		switch (this.type) {
			case "debug":
				this.chordHeightAbove = this.height;
				break;
			case "lyric":
				if (opt.position && opt.position === 'below')
					this.lyricHeightBelow = this.height;
				else
					this.lyricHeightAbove = this.height;
				break;
			case "chord":
				if (opt.position && opt.position === 'below')
					this.chordHeightBelow = this.height;
				else
					this.chordHeightAbove = this.height;
				break;
			case "text":
				if (this.pitch === undefined) {
					if (opt.position && opt.position === 'below')
						this.chordHeightBelow = this.height;
					else
						this.chordHeightAbove = this.height;
				} else
					this.centerVertically = true;
				break;
			case "part": this.partHeightAbove = this.height; break;
		}
	}

	/** The horizontal extent of a chord or annotation, or null for other elements. */
	getChordDim(): { left: number; right: number } | null {
		if (this.type === "debug")
			return null;
		if (!this.chordHeightAbove && !this.chordHeightBelow)
			return null;
		// Chords are centered, annotations are left justified.
		// NOTE: the font reports extra space to the left and right anyway, so there is a built in margin.
		// We add a little margin so that items can't touch - we use half the font size as the margin, so that is 1/4 on each side.
		// if there is only one character that we're printing, use half of that margin.
		// var margin = this.dim.font.size/4;
		// if (this.c.length === 1)
		// 	margin = margin / 2;
		const margin = 0;

		const offset = this.type === "chord" ? this.realWidth / 2 : 0;
		const left = this.x - offset - margin;
		const right = left + this.realWidth + margin;
		return { left: left, right: right };
	}

	invertLane(total: number): void {
		if (this.lane === undefined)
			this.lane = 0;
		this.lane = total - this.lane - 1;
	}

	putChordInLane(i: number): void {
		this.lane = i;
		// Add some extra space to account for the character's descenders.
		if (this.chordHeightAbove)
			this.chordHeightAbove = (this.height * 1.25) * this.lane;
		else
			this.chordHeightBelow = (this.height * 1.25) * this.lane;
	}

	getLane(): number {
		if (this.lane === undefined)
			return 0;
		return this.lane;
	}

	setX(x: number): void {
		this.x = x + this.dx;
	}
}

export default RelativeElement;
