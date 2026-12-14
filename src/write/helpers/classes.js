/**
 * Counts where the drawing is, to name the classes of the elements.
 * The counters are null while not in a line, voice, measure or note.
 */
class Classes {
	/** `options.shouldAddClasses`: whether generate returns any class names at all. */
	constructor(options) {
		this.shouldAddClasses = options.shouldAddClasses;
		this.reset();
	}

	/** Starts over: not in any line. */
	reset() {
		this.lineNumber = null;
		this.voiceNumber = null;
		this.measureNumber = null;
		this.measureTotalPerLine = [];
		this.noteNumber = null;
	}

	incrLine() {
		if (this.lineNumber === null)
			this.lineNumber = 0;
		else
			this.lineNumber++;
		this.voiceNumber = null;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	incrVoice() {
		if (this.voiceNumber === null)
			this.voiceNumber = 0;
		else
			this.voiceNumber++;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	isInMeasure() {
		return this.measureNumber !== null;
	}

	newMeasure() {
		if (this.measureNumber)
			this.measureTotalPerLine[this.lineNumber] = this.measureNumber;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	startMeasure() {
		this.measureNumber = 0;
		this.noteNumber = 0;
	}

	incrMeasure() {
		this.measureNumber++;
		this.noteNumber = 0;
	}

	incrNote() {
		this.noteNumber++;
	}

	/** The number of measures in the lines before this one, and in this line so far. */
	measureTotal() {
		let total = 0;
		for (let i = 0; i < this.lineNumber; i++)
			total += this.measureTotalPerLine[i] ? this.measureTotalPerLine[i] : 0; // This can be null when non-music things are present.
		if (this.measureNumber)
			total += this.measureNumber;
		return total;
	}

	/** The counters now, with the number of measures drawn so far in all lines. */
	getCurrent() {
		return {
			line: this.lineNumber,
			measure: this.measureNumber,
			measureTotal: this.measureTotal(),
			voice: this.voiceNumber,
			note: this.noteNumber
		};
	}

	/** The class names for an element with the class(es) `c`, each with the "abcjs-" prefix. Nothing if classes are not wanted. */
	generate(c) {
		if (!this.shouldAddClasses)
			return "";
		let ret = [];
		if (c && c.length > 0) ret.push(c);
		if (c === "abcjs-tab-number") // TODO-PER-HACK! straighten out the tablature
			return ret.join(' ');
		if (c === "text instrument-name")
			return "abcjs-text abcjs-instrument-name";
		if (this.lineNumber !== null) ret.push("l" + this.lineNumber);
		if (this.measureNumber !== null) ret.push("m" + this.measureNumber);
		if (this.measureNumber !== null) ret.push("mm" + this.measureTotal()); // measureNumber is null between measures so this is still the test for measureTotal
		if (this.voiceNumber !== null) ret.push("v" + this.voiceNumber);
		if (c && (c.indexOf('note') >= 0 || c.indexOf('rest') >= 0 || c.indexOf('lyric') >= 0) && this.noteNumber !== null) ret.push("n" + this.noteNumber);
		// add a prefix to all classes that abcjs adds.
		if (ret.length > 0) {
			// Some strings are compound classes - that is, specify more than one class in a string.
			ret = ret.join(' ').split(' ');
			for (let i = 0; i < ret.length; i++) {
				if (ret[i].indexOf('abcjs-') !== 0 && ret[i].length > 0) // if the prefix doesn't already exist and the class is not blank.
					ret[i] = 'abcjs-' + ret[i];
			}
		}
		return ret.join(' ');
	}
}

export default Classes;
