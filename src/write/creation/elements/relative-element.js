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
//     chordPos: the position of the note in its chord.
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

class RelativeElement {
	constructor(c, dx, w, pitch, opt) {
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
		if (this.pitch2 !== undefined && this.pitch2 > this.top) this.top = this.pitch2;
		this.bottom = pitch;
		if (this.pitch2 !== undefined && this.pitch2 < this.bottom) this.bottom = this.pitch2;
		if (opt.thickness) {
			this.top += opt.thickness / 2;
			this.bottom -= opt.thickness / 2;
		}
		if (opt.stemHeight) {
			if (opt.stemHeight > 0)
				this.top += opt.stemHeight;
			else
				this.bottom += opt.stemHeight;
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

	getChordDim() {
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

	invertLane(total) {
		if (this.lane === undefined)
			this.lane = 0;
		this.lane = total - this.lane - 1;
	}

	putChordInLane(i) {
		this.lane = i;
		// Add some extra space to account for the character's descenders.
		if (this.chordHeightAbove)
			this.chordHeightAbove = (this.height * 1.25) * this.lane;
		else
			this.chordHeightBelow = (this.height * 1.25) * this.lane;
	}

	getLane() {
		if (this.lane === undefined)
			return 0;
		return this.lane;
	}

	setX(x) {
		this.x = x + this.dx;
	}
}

export default RelativeElement;
