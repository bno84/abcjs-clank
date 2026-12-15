
import TabNote from './tab-note.ts';

const notes = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/** A string of the instrument, as the notes from its open note up to the next string. An invalid tuning is an `error`. */
export type TabNoteList = string[] & { error?: string };

function tabNotes(fromNote: string, toNote: string): TabNoteList {
	//console.log("INIT TabNotes")
	let fromN = new TabNote(fromNote);
	const toN = new TabNote(toNote);
	// check that toN is not lower than fromN
	if (toN.isLowerThan(fromN)) {
		const from = fromN.emit();
		const tn = toN.emit();
		const failed: TabNoteList = [];
		failed.error = 'Invalid string Instrument tuning : ' +
			tn + ' string lower than ' + from + ' string';
		return failed;
	}
	const buildReturned: TabNoteList = [];
	const startIndex = notes.indexOf(fromN.name);
	const toIndex = notes.indexOf(toN.name);
	if ((startIndex == -1) || (toIndex == -1)) {
		return buildReturned;
	}
	let finished = false;
	while (!finished) {
		buildReturned.push(fromN.emit());
		fromN = fromN.nextNote();
		if (fromN.sameNoteAs(toN)) {
			finished = true;
		}
	}
	return buildReturned;
}

export default tabNotes;
