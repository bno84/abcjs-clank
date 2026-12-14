//    abc_parse_book.ts: parses a string representing ABC Music Notation into a usable internal structure.

import parseCommon from './abc_common.ts';

/** One tune of a book. */
export interface BookTune {
	/** The tune, after the book's directives. */
	abc: string;
	/** Where the tune starts in the book, counting the white space at the start of the book. */
	startPos: number;
	/** The tune as written, without the book's directives. */
	pure: string;
	/** The text of the first T: field; "" without one. */
	title: string;
	/** The text after the X: of the tune. */
	id: string;
}

/** A string of ABC split into tunes. */
export interface Book {
	/** The `%%` directives before the first X:, one per line. Every tune starts with them. */
	header: string;
	tunes: BookTune[];
}

function bookParser(book: string): Book {
	let directives = "";
	const initialWhiteSpace = book.match(/(\s*)/)
	book = parseCommon.strip(book);
	const tuneStrings = book.split("\nX:");
	// Put back the X: that we lost when splitting the tunes.
	for (let i = 1; i < tuneStrings.length; i++)
		tuneStrings[i] = "X:" + tuneStrings[i];
	// Keep track of the character position each tune starts with. If the string starts with white space, count that, too.
	let pos = initialWhiteSpace ? initialWhiteSpace[0].length : 0;
	const pieces: Array<{ abc: string; startPos: number }> = [];
	tuneStrings.forEach(function(tune) {
		pieces.push({ abc: tune, startPos: pos});
		pos += tune.length + 1; // We also lost a newline when splitting, so count that.
	});
	const dir = pieces[0];
	if (pieces.length > 1 && dir && !parseCommon.startsWith(dir.abc, 'X:')) {	// If there is only one tune, the X: might be missing, otherwise assume the top of the file is "intertune"
		// There could be file-wide directives in this, if so, we need to insert it into each tune. We can probably get away with
		// just looking for file-wide directives here (before the first tune) and inserting them at the bottom of each tune, since
		// the tune is parsed all at once. The directives will be seen before the engraver begins processing.
		pieces.shift();
		const arrDir = dir.abc.split('\n');
		arrDir.forEach(function(line) {
			if (parseCommon.startsWith(line, '%%'))
				directives += line + '\n';
		});
	}
	const header = directives;

	// Now, the tune ends at a blank line, so truncate it if needed. There may be "intertune" stuff.
	const tunes = pieces.map(function(piece): BookTune {
		let pure = piece.abc;
		const m = pure.match(/\n[ \t]*\n/) // blank line includes lines with only white space.
		const end = m?.index ?? -1
		if (end > 0)
			pure = pure.substring(0, end);

		// for the user's convenience, parse and store the title separately. The title is between the first T: and the next \n
		let title = "";
		const afterTitle = pure.split("T:")[1];
		if (afterTitle !== undefined)
			title = parseCommon.strip(afterTitle.split("\n")[0] ?? "");

		// for the user's convenience, parse and store the id separately. The id is between the first X: and the next \n
		const id = pure.substring(2, pure.indexOf("\n"));
		return { abc: directives + pure, startPos: piece.startPos, pure: pure, title: title, id: parseCommon.strip(id) };
	});

	return {
		header: header,
		tunes: tunes
	};
}

export default bookParser;
