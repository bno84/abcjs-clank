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

import type { Formatting, SubtitleLine } from '../../../data/model.ts';
import type GetTextSize from '../../helpers/get-text-size.ts';
import type { TextBlockRow } from '../add-text-if.ts';

class Subtitle {
	declare rows: TextBlockRow[];

	constructor(spaceAbove: number | undefined, formatting: Formatting, info: SubtitleLine['subtitle'], center: number, paddingLeft: number, getTextSize: GetTextSize) {
		this.rows = [];
		if (spaceAbove)
			this.rows.push({ move: spaceAbove });
		const tAnchor = formatting.titleleft ? 'start' : 'middle';
		const tLeft = formatting.titleleft ? paddingLeft : center;
		// Runs of text in different fonts crash when drawn, as upstream (see UPSTREAM-BUGS.md).
		const text = info.text as string;
		this.rows.push({ left: tLeft, text: text, font: 'subtitlefont', klass: 'text subtitle', anchor: tAnchor, startChar: info.startChar, endChar: info.endChar, absElemType: "subtitle", name: "subtitle" });
		const size = getTextSize.calc(text, 'subtitlefont', 'text subtitle');
		this.rows.push({ move: size.height });
	}
}

export default Subtitle;
