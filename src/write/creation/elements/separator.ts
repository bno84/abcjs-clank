// Separator: the rows for a %%sep line, drawn by non-music.js: the space
// above, the line, and the space below.
//
// spaceAbove, spaceBelow: the room around the line. Leave out or pass 0 for none.
// lineLength: the length of the line.

import type { TextBlockRow } from '../add-text-if.ts';

class Separator {
	declare rows: TextBlockRow[];

	constructor(spaceAbove: number | undefined, lineLength: number, spaceBelow: number | undefined) {
		this.rows = [];
		if (spaceAbove)
			this.rows.push({ move: spaceAbove });
		this.rows.push({ separator: lineLength, absElemType: "separator" });
		if (spaceBelow)
			this.rows.push({ move: spaceBelow });
	}
}

export default Separator;
