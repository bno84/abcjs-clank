/** The numbers that the class names of the element being drawn are made from; null while not in a line, voice, measure or note. */
export interface ClassCounters {
	line: number | null;
	measure: number | null;
	measureTotal: number;
	voice: number | null;
	note: number | null;
}

export interface ClassesOptions {
	shouldAddClasses: boolean | undefined;
}

/**
 * Counts where the drawing is, to name the classes of the elements.
 * The counters are null while not in a line, voice, measure or note.
 */
class Classes {
	shouldAddClasses: boolean | undefined;
	lineNumber: number | null = null;
	voiceNumber: number | null = null;
	measureNumber: number | null = null;
	/** How many measures each line has, by line. Lines of non-music things have no entry. */
	measureTotalPerLine: number[] = [];
	noteNumber: number | null = null;

	/** `options.shouldAddClasses`: whether generate returns any class names at all. */
	constructor(options: ClassesOptions) {
		this.shouldAddClasses = options.shouldAddClasses;
		this.reset();
	}

	/** Starts over: not in any line. */
	reset(): void {
		this.lineNumber = null;
		this.voiceNumber = null;
		this.measureNumber = null;
		this.measureTotalPerLine = [];
		this.noteNumber = null;
	}

	incrLine(): void {
		if (this.lineNumber === null)
			this.lineNumber = 0;
		else
			this.lineNumber++;
		this.voiceNumber = null;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	incrVoice(): void {
		if (this.voiceNumber === null)
			this.voiceNumber = 0;
		else
			this.voiceNumber++;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	isInMeasure(): boolean {
		return this.measureNumber !== null;
	}

	newMeasure(): void {
		// Without a line, the total used to go to a property of the array named "null", which nothing reads.
		if (this.measureNumber && this.lineNumber !== null)
			this.measureTotalPerLine[this.lineNumber] = this.measureNumber;
		this.measureNumber = null;
		this.noteNumber = null;
	}

	startMeasure(): void {
		this.measureNumber = 0;
		this.noteNumber = 0;
	}

	incrMeasure(): void {
		this.measureNumber = (this.measureNumber ?? 0) + 1;
		this.noteNumber = 0;
	}

	incrNote(): void {
		this.noteNumber = (this.noteNumber ?? 0) + 1;
	}

	/** The number of measures in the lines before this one, and in this line so far. */
	measureTotal(): number {
		let total = 0;
		for (let i = 0; i < (this.lineNumber ?? 0); i++)
			total += this.measureTotalPerLine[i] || 0; // This can be null when non-music things are present.
		if (this.measureNumber)
			total += this.measureNumber;
		return total;
	}

	/** The counters now, with the number of measures drawn so far in all lines. */
	getCurrent(): ClassCounters {
		return {
			line: this.lineNumber,
			measure: this.measureNumber,
			measureTotal: this.measureTotal(),
			voice: this.voiceNumber,
			note: this.noteNumber
		};
	}

	/** The class names for an element with the class(es) `c`, each with the "abcjs-" prefix. Nothing if classes are not wanted. */
	generate(c?: string): string {
		if (!this.shouldAddClasses)
			return "";
		let ret: string[] = [];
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
			ret = ret.join(' ').split(' ').map(function (name) {
				if (name.indexOf('abcjs-') !== 0 && name.length > 0) // if the prefix doesn't already exist and the class is not blank.
					return 'abcjs-' + name;
				return name;
			});
		}
		return ret.join(' ');
	}
}

export default Classes;
