// Subtitle: the rows for a subtitle between lines of music, drawn by
// non-music.js. Subtitles above the music are part of TopText instead.
//
// spaceAbove: the room above it.
// formatting.titleleft: put it at the left, rather than centered.
// info: the subtitle and where it is in the ABC.
// center: the x position of the middle of the page.
// paddingLeft: the left margin, for a subtitle at the left.
// getTextSize: measures the subtitle, to move down by its height.
//
// The rows are a move down by spaceAbove, if any, the subtitle in the
// subtitle font, and a move down by its height.

class Subtitle {
	constructor(spaceAbove, formatting, info, center, paddingLeft, getTextSize) {
		this.rows = [];
		if (spaceAbove)
			this.rows.push({ move: spaceAbove });
		const tAnchor = formatting.titleleft ? 'start' : 'middle';
		const tLeft = formatting.titleleft ? paddingLeft : center;
		this.rows.push({ left: tLeft, text: info.text, font: 'subtitlefont', klass: 'text subtitle', anchor: tAnchor, startChar: info.startChar, endChar: info.endChar, absElemType: "subtitle", name: "subtitle" });
		const size = getTextSize.calc(info.text, 'subtitlefont', 'text subtitle');
		this.rows.push({ move: size.height });
	}
}

export default Subtitle;
