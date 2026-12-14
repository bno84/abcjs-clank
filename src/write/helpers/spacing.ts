// The measurements that the layout is in, in pixels.
export interface Spacing {
	FONTSIZE: number;
	STEP: number;
	SPACE: number;
}

const spacing: Spacing = {
	// The size of the font that the glyphs are drawn at.
	FONTSIZE: 30,
	// The height of one step of the staff: half the distance between two lines.
	STEP: 30 * 93 / 720,
	// The horizontal space the engraver adds between elements.
	SPACE: 10,
};

export default spacing;
