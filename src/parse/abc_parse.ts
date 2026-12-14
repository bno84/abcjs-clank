//    abc_parse.ts: parses a string representing ABC Music Notation into a usable internal structure.

import parseCommon from './abc_common.ts';
import parseDirective from './abc_parse_directive.ts';
import ParseHeader from './abc_parse_header.ts';
import ParseMusic from './abc_parse_music.ts';
import Tokenizer from './abc_tokenizer.ts';
import * as wrap from './wrap_lines.ts';
import chordGrid from './chord-grid.ts';

import Tune from '../data/abc_tune.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { Font, FontName, Formatting, LyricSyllable, NotePositioning, Staff, TuneLine, Voice } from '../data/model.ts';
import TuneBuilder from './tune-builder.ts';
import type { BuildVoice } from './tune-builder.ts';
import type { MultilineVars, ParseWarning, PendingNote, PositionName, RunningFontName } from './parse-state.ts';

/** The options of `renderAbc` and `renderEngine` that change parsing. */
export interface ParseOptions {
	/** Stop when the header is finished. */
	header_only?: boolean;
	/** Stop at the first warning. */
	stop_on_warning?: boolean;
	/** Format for the page instead of the browser. */
	print?: boolean;
	/** Formatting directives, as `%%` directives without the `%%`. */
	format?: Record<string, unknown>;
	/** Put the next measure at the end of each line. */
	hint_measures?: boolean;
	/** Transpose the key signature, chords and notes by this number of half steps. */
	visualTranspose?: number;
	/** For each run of music lines, the zero-based numbers of the measures that end a line. */
	lineBreaks?: number[][];
	/** Make a chord grid (see `TuneData.chordGrid`). */
	chordGrid?: 'withMusic' | 'noMusic';
}

/** A lyric syllable, or a mark to skip to the next note, slur or bar (`*`, `_`, `|`, a lone `-`). */
type WordItem = (LyricSyllable & { skip?: undefined }) | { skip: true; to: 'next' | 'slur' | 'bar'; divider?: LyricSyllable['divider'] };

function addPositioning(el: PendingNote, type: PositionName, value: NonNullable<NotePositioning[PositionName]>): void {
	if (!el.positioning) el.positioning = {};
	el.positioning[type] = value;
}

function addFont(el: PendingNote, type: FontName, value: Font): void {
	if (!el.fonts) el.fonts = {};
	el.fonts[type] = value;
}

function createMultilineVars(): MultilineVars {
	// reset() sets the fields before anything reads them.
	return {
		reset: function() {
			const fields = this as unknown as Record<string, unknown>;
			for (const property in fields) {
				if (Object.hasOwn(fields, property) && typeof fields[property] !== "function") {
					// eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- clears every field, set or not
					delete fields[property];
				}
			}
			this.iChar = 0;
			this.key = {accidentals: [], root: 'none', acc: '', mode: '' };
			this.meter = null; // if no meter is specified, free meter is assumed
			this.origMeter = null;	// this is for new voices that are created after we set the meter.
			this.hasMainTitle = false;
			this.default_length = 0.125;
			this.clef = { type: 'treble', verticalPos: 0 };
			this.octave = 0;
			this.next_note_duration = 0;
			this.start_new_line = true;
			this.is_in_header = true;
			this.partForNextLine = {};
			this.tempoForNextLine = [];
			this.havent_set_length = true;
			this.voices = {};
			this.staves = [];
			this.macros = {};
			this.currBarNumber = 1;
			this.barCounter = {};
			this.ignoredDecorations = [];
			this.score_is_present = false;	// Can't have original V: lines when there is the score directive
			this.inEnding = false;
			this.inTie = [];
			this.inTieChord = {};
			this.vocalPosition = "auto";
			this.dynamicPosition = "auto";
			this.chordPosition = "auto";
			this.ornamentPosition = "auto";
			this.volumePosition = "auto";
			this.openSlurs = [];
			this.freegchord = false;
			this.endingHoldOver = {};
		},
		differentFont: function(type: RunningFontName, defaultFonts: Formatting) {
			if (this[type].decoration !== defaultFonts[type].decoration) return true;
			if (this[type].face !== defaultFonts[type].face) return true;
			if (this[type].size !== defaultFonts[type].size) return true;
			if (this[type].style !== defaultFonts[type].style) return true;
			if (this[type].weight !== defaultFonts[type].weight) return true;
			return false;
		},
		addFormattingOptions: function(el: PendingNote, defaultFonts: Formatting, elType: 'note' | 'bar') {
			if (elType === 'note') {
				if (this.vocalPosition !== 'auto') addPositioning(el, 'vocalPosition', this.vocalPosition);
				if (this.dynamicPosition !== 'auto') addPositioning(el, 'dynamicPosition', this.dynamicPosition);
				if (this.chordPosition !== 'auto') addPositioning(el, 'chordPosition', this.chordPosition);
				if (this.ornamentPosition !== 'auto') addPositioning(el, 'ornamentPosition', this.ornamentPosition);
				if (this.volumePosition !== 'auto') addPositioning(el, 'volumePosition', this.volumePosition);
				if (this.differentFont("annotationfont", defaultFonts)) addFont(el, 'annotationfont', this.annotationfont);
				if (this.differentFont("gchordfont", defaultFonts)) addFont(el, 'gchordfont', this.gchordfont);
				if (this.differentFont("vocalfont", defaultFonts)) addFont(el, 'vocalfont', this.vocalfont);
				if (this.differentFont("tripletfont", defaultFonts)) addFont(el, 'tripletfont', this.tripletfont);
			} else {
				if (this.dynamicPosition !== 'auto') addPositioning(el, 'dynamicPosition', this.dynamicPosition);
				if (this.chordPosition !== 'auto') addPositioning(el, 'chordPosition', this.chordPosition);
				if (this.ornamentPosition !== 'auto') addPositioning(el, 'ornamentPosition', this.ornamentPosition);
				if (this.volumePosition !== 'auto') addPositioning(el, 'volumePosition', this.volumePosition);
				if (this.differentFont("measurefont", defaultFonts)) addFont(el, 'measurefont', this.measurefont);
				if (this.differentFont("repeatfont", defaultFonts)) addFont(el, 'repeatfont', this.repeatfont);
			}
		},
		duplicateStartEndingHoldOvers: function() {
			const inTie: boolean[][] = [];
			const inTieChord: Record<number, boolean | undefined> = {};
			this.endingHoldOver = {
				inTie: inTie,
				inTieChord: inTieChord
			};
			for (let i = 0; i < this.inTie.length; i++) {
				const holdOver: boolean[] = [];
				inTie.push(holdOver);
				const voiceTies = this.inTie[i];
				if (voiceTies) { // if a voice is suppressed there might be a gap in the array.
					for (const tie of voiceTies) {
						holdOver.push(tie);
					}
				}
			}
			for (const key in this.inTieChord) {
				if (Object.hasOwn(this.inTieChord, key))
					inTieChord[key] = this.inTieChord[key];
			}
		},
		restoreStartEndingHoldOvers: function() {
			const holdOver = this.endingHoldOver;
			if (!holdOver.inTie)
				return;
			this.inTie = [];
			this.inTieChord = {};
			for (const voiceTies of holdOver.inTie) {
				const ties: boolean[] = [];
				this.inTie.push(ties);
				for (const tie of voiceTies) {
					ties.push(tie);
				}
			}
			const inTieChord = holdOver.inTieChord ?? {}; // set with inTie
			for (const key in inTieChord) {
				if (Object.hasOwn(inTieChord, key))
					this.inTieChord[key] = inTieChord[key];
			}
		},
	} as MultilineVars;
}

function encode(str: string): string {
	let ret = str.replaceAll('\x12', ' ');
	ret = ret.replace(/&/g, '&amp;');
	ret = ret.replace(/</g, '&lt;');
	return ret.replace(/>/g, '&gt;');
}

function appendLastMeasure(voice: Voice, nextVoice: Voice): void {
	voice.push({
		el_type: 'hint'
	});
	for (const element of nextVoice) {
		const hint = Object.assign({},element);
		voice.push(hint);
		if (element.el_type === 'bar')
				return;
	}
}

function addHintMeasure(staff: Staff[], nextStaff: Staff[]): void {
	for (let i = 0; i < staff.length; i++) {
		const stave = staff[i] as Staff;
		const nextStave = nextStaff[i];
		if (nextStave) { // Be sure there is the same number of staves on the next line.
			for (let j = 0; j < nextStave.voices.length; j++) {
				const nextVoice = nextStave.voices[j] as Voice;
				const voice = stave.voices[j];
				if (voice) { // Be sure there are the same number of voices on the previous line.
					appendLastMeasure(voice, nextVoice);
				}
			}
		}
	}
}

class Parse {
	tune = new Tune();
	tuneBuilder = new TuneBuilder(this.tune);
	// Set by parse().
	tokenizer!: Tokenizer;
	header!: ParseHeader;
	music!: ParseMusic;
	// The text of a w: or s: line that continues on the next line.
	wordsContinuation = '';
	symbolContinuation = '';
	multilineVars = createMultilineVars();

	/** The parsed tune, with the tune's methods. */
	getTune(): TuneObject {
		const tune = this.tune;
		/* eslint-disable @typescript-eslint/unbound-method -- the methods run with the returned object as `this` */
		const t: TuneObject = {
			formatting: tune.formatting,
			lines: tune.lines,
			media: tune.media,
			metaText: tune.metaText,
			metaTextInfo: tune.metaTextInfo,
			version: tune.version,

			addElementToEvents: tune.addElementToEvents,
			addUsefulCallbackInfo: tune.addUsefulCallbackInfo,
			getTotalTime: tune.getTotalTime,
			getTotalBeats: tune.getTotalBeats,
			getBarLength: tune.getBarLength,
			getBeatLength: tune.getBeatLength,
			getBeatsPerMeasure: tune.getBeatsPerMeasure,
			getBpm: tune.getBpm,
			getMeter: tune.getMeter,
			getMeterFraction: tune.getMeterFraction,
			getPickupLength: tune.getPickupLength,
			getKeySignature: tune.getKeySignature,
			getElementFromChar: tune.getElementFromChar,
			makeVoicesArray: tune.makeVoicesArray,
			millisecondsPerMeasure: tune.millisecondsPerMeasure,
			setupEvents: tune.setupEvents,
			setTiming: tune.setTiming,
			setUpAudio: tune.setUpAudio,
			deline: tune.deline,
			findSelectableElement: tune.findSelectableElement,
			getSelectableArray: tune.getSelectableArray,
		};
		/* eslint-enable @typescript-eslint/unbound-method */
		// A tune keeps the line breaks and chord grid of the tune parsed before it
		// when it has none of its own (see UPSTREAM-BUGS.md).
		if (tune.lineBreaks)
			t.lineBreaks = tune.lineBreaks;
		if (tune.visualTranspose)
			t.visualTranspose = tune.visualTranspose;
		if (tune.chordGrid)
			t.chordGrid = tune.chordGrid
		return t;
	}

	addWarning(str: string): void {
		const multilineVars = this.multilineVars;
		if (!multilineVars.warnings)
			multilineVars.warnings = [];
		multilineVars.warnings.push(str);
	}

	addWarningObject(warningObject: ParseWarning): void {
		const multilineVars = this.multilineVars;
		if (!multilineVars.warningObjects)
			multilineVars.warningObjects = [];
		multilineVars.warningObjects.push(warningObject);
	}

	// Some directive warnings give no line and column: then the column is NaN,
	// as upstream (see UPSTREAM-BUGS.md).
	warn = (str: string, line?: string, col_num?: number): void => {
		if (!line) line = " ";
		const col = col_num as number;
		let bad_char = line[col];
		if (bad_char === ' ' || !bad_char)
			bad_char = "SPACE";
		const clean_line = encode(line.substring(col - 64, col)) + '<span style="text-decoration:underline;font-size:1.3em;font-weight:bold;">' + bad_char + '</span>' + encode(line.substring(col + 1).substring(0,64));
		this.addWarning("Music Line:" + this.tokenizer.lineIndex + ":" + (col+1) + ': ' + str + ":  " + clean_line);
		this.addWarningObject({message:str, line:line, startChar: this.multilineVars.iChar + col, column: col});
	};

	/** The warnings of the last tune parsed, if any. */
	getWarnings(): string[] | undefined {
		return this.multilineVars.warnings;
	}

	addWords(line: BuildVoice | null, words: string): void {
		if (words.indexOf('\x12') >= 0) {
			this.wordsContinuation += words
			return
		}
		words = this.wordsContinuation + words
		this.wordsContinuation = ''

		if (!line) { this.warn("Can't add words before the first line of music", undefined, 0); return; }
		words = parseCommon.strip(words);
		if (words[words.length-1] !== '-')
			words = words + ' ';	// Just makes it easier to parse below, since every word has a divider after it.
		const word_list: WordItem[] = [];
		// first make a list of words from the string we are passed. A word is divided on either a space or dash.
		let last_divider = 0;
		let replace = false;
		const addWord = (i: number): boolean => {
			let word = parseCommon.strip(words.substring(last_divider, i));
			word = word.replace(/\\([-_*|~])/g, '$1')
			last_divider = i+1;
			if (word.length > 0) {
				if (replace)
					word = word.replace(/~/g, ' ');
				const char = words[i];
				const div = char === '_' || char === '-' ? char : ' ';
				word_list.push({syllable: this.tokenizer.translateString(word), divider: div});
				replace = false;
				return true;
			}
			return false;
		};
		let escNext = false;
		for (let i = 0; i < words.length; i++) {
			switch (words[i]) {
				case ' ':
				case '\x12':
					addWord(i);
					break;
				case '-':
					if (!escNext && !addWord(i) && word_list.length > 0) {
						(parseCommon.last(word_list) as WordItem).divider = '-';
						word_list.push({skip: true, to: 'next'});
					}
					break;
				case '_':
					if (!escNext) {
						addWord(i);
						word_list.push({skip: true, to: 'slur'});
					}
					break;
				case '*':
					if (!escNext) {
						addWord(i);
						word_list.push({skip: true, to: 'next'});
					}
					break;
				case '|':
					if (!escNext) {
						addWord(i);
						word_list.push({skip: true, to: 'bar'});
					}
					break;
				case '~':
					if (!escNext) {
						replace = true;
					}
					break;
			}
			escNext = words[i] === '\\'
		}

		// (Upstream also checks that a note's pitches are not null, which they
		// never are, and an inSlur flag that is always false.)
		line.forEach(function(el) {
			const word = word_list[0];
			if (word !== undefined) {
				if (word.skip) {
					switch (word.to) {
						case 'next': if (el.el_type === 'note') word_list.shift(); break;
						case 'slur': if (el.el_type === 'note') word_list.shift(); break;
						case 'bar': if (el.el_type === 'bar') word_list.shift(); break;
					}
					if (el.el_type !== 'bar') {
						// Every item but bars gets an empty syllable, not only notes.
						const item = el as { lyric?: LyricSyllable[] };
						if (item.lyric === undefined)
							item.lyric = [{syllable: "", divider: " "}];
						else
							item.lyric.push({syllable: "", divider: " "});
					}
				} else {
					if (el.el_type === 'note' && el.rest === undefined) {
						const lyric = word_list.shift() as LyricSyllable; // the word checked above
						if (lyric.syllable)
							lyric.syllable = lyric.syllable.replace(/ +/g,'\xA0');
						if (el.lyric === undefined)
							el.lyric = [ lyric ];
						else
							el.lyric.push(lyric);
					}
				}
			}
		});
	}

	addSymbols(line: BuildVoice | null, words: string): void {
		if (words.indexOf('\x12') >= 0) {
			this.symbolContinuation += words
			return
		}
		words = this.symbolContinuation + words
		this.symbolContinuation = ''

		// TODO-PER: Currently copied from w: line. This needs to be read as symbols instead.
		if (!line) { this.warn("Can't add symbols before the first line of music", undefined, 0); return; }
		words = parseCommon.strip(words);
		if (words[words.length-1] !== '-')
			words = words + ' ';	// Just makes it easier to parse below, since every word has a divider after it.
		const word_list: WordItem[] = [];
		// first make a list of words from the string we are passed. A word is divided on either a space or dash.
		let last_divider = 0;
		let replace = false;
		const addWord = (i: number): boolean => {
			let word = parseCommon.strip(words.substring(last_divider, i));
			last_divider = i+1;
			if (word.length > 0) {
				if (replace)
					word = word.replace(/~/g, ' ');
				const char = words[i];
				const div = char === '_' || char === '-' ? char : ' ';
				word_list.push({syllable: this.tokenizer.translateString(word), divider: div});
				replace = false;
				return true;
			}
			return false;
		};
		for (let i = 0; i < words.length; i++) {
			switch (words[i]) {
				case ' ':
				case '\x12':
					addWord(i);
					break;
				case '-':
					if (!addWord(i) && word_list.length > 0) {
						(parseCommon.last(word_list) as WordItem).divider = '-';
						word_list.push({skip: true, to: 'next'});
					}
					break;
				case '_':
					addWord(i);
					word_list.push({skip: true, to: 'slur'});
					break;
				case '*':
					addWord(i);
					word_list.push({skip: true, to: 'next'});
					break;
				case '|':
					addWord(i);
					word_list.push({skip: true, to: 'bar'});
					break;
				case '~':
					replace = true;
					break;
			}
		}

		// (Upstream also checks that a note's pitches are not null, which they
		// never are, and an inSlur flag that is always false.)
		line.forEach(function(el) {
			const word = word_list[0];
			if (word !== undefined) {
				if (word.skip) {
					switch (word.to) {
						case 'next': if (el.el_type === 'note') word_list.shift(); break;
						case 'slur': if (el.el_type === 'note') word_list.shift(); break;
						case 'bar': if (el.el_type === 'bar') word_list.shift(); break;
					}
				} else {
					if (el.el_type === 'note' && el.rest === undefined) {
						const lyric = word_list.shift() as LyricSyllable; // the word checked above
						if (el.lyric === undefined)
							el.lyric = [ lyric ];
						else
							el.lyric.push(lyric);
					}
				}
			}
		});
	}

	parseLine(line: string): void {
		if (parseCommon.startsWith(line, '%%')) {
			const err = parseDirective.addDirective(line.substring(2));
			if (err) this.warn(err, line, 2);
			return;
		}

		const i = line.indexOf('%');
		if (i >= 0)
			line = line.substring(0, i);
		line = line.replace(/\s+$/, '');

		if (line.length === 0)
			return;

		if (this.wordsContinuation) {
			this.addWords(this.tuneBuilder.getCurrentVoice(), line.substring(2));
			return
		}
		if (this.symbolContinuation) {
			this.addSymbols(this.tuneBuilder.getCurrentVoice(), line.substring(2));
			return
		}
		if (line.length < 2 || line[1] !== ':' || this.music.lineContinuation) {
			this.music.parseMusic(line);
			return
		}

		const ret = this.header.parseHeader(line);
		if (ret.regular)
			this.music.parseMusic(line);
		if (ret.newline)
			this.music.startNewLine();
		if (ret.words)
			this.addWords(this.tuneBuilder.getCurrentVoice(), line.substring(2));
		if (ret.symbols)
			this.addSymbols(this.tuneBuilder.getCurrentVoice(), line.substring(2));
	}

	addHintMeasures(): void {
		const lines = this.tune.lines;
		for (let i = 0; i < lines.length; i++) {
			const line = (lines[i] as TuneLine).staff;
			if (line) {
				let j = i+1;
				while (j < lines.length && (lines[j] as TuneLine).staff === undefined)
					j++;
				const nextLine = lines[j]?.staff;
				if (j < lines.length && nextLine) {
					addHintMeasure(line, nextLine);
				}
			}
		}
	}

	parse(strTune: string, switches?: ParseOptions, startPos?: number): void {
		// the switches are optional and cause a difference in the way the tune is parsed.
		// switches.header_only : stop parsing when the header is finished
		// switches.stop_on_warning : stop at the first warning encountered.
		// switches.print: format for the page instead of the browser.
		// switches.format: a hash of the desired formatting commands.
		// switches.hint_measures: put the next measure at the end of the current line.
		// switches.transpose: change the key signature, chords, and notes by a number of half-steps.
		if (!switches) switches = {};
		if (!startPos) startPos = 0;
		const tune = this.tune;
		const tuneBuilder = this.tuneBuilder;
		const multilineVars = this.multilineVars;
		tuneBuilder.reset();

		// Take care of whatever line endings come our way
		// Tack on newline temporarily to make the last line continuation work
		strTune = strTune.replace(/\r\n?/g, '\n') + '\n';

		// get rid of latex commands. If a line starts with a backslash, then it is replaced by spaces to keep the character count the same.
		const arr = strTune.split("\n\\");
		if (arr.length > 1) {
			for (let i2 = 1; i2 < arr.length; i2++) {
				while ((arr[i2] as string).length > 0 && (arr[i2] as string)[0] !== "\n") {
					arr[i2] = (arr[i2] as string).slice(1);
					arr[i2-1] += ' ';
				}
			}
			strTune = arr.join("  "); //. the split removed two characters, so this puts them back
		}
		// If there is an escaped percent, then temporarily change it so it doesn't affect the processing.
		strTune = strTune.replace(/\\%/g,"​％")
		// take care of line continuations right away, but keep the same number of characters
		strTune = strTune.replace(/\\([ \t]*)(%.*)*\n/g, function(all: string, backslash: string, comment: string | undefined){
			const padding = comment ? Array(comment.length +1).join(' ') : "";
			return backslash + "\x12" + padding + '\n';
		});
		const lines = strTune.split('\n')
		if ((parseCommon.last(lines) as string).length === 0)	// remove the blank line we added above.
			lines.pop();
		this.tokenizer = new Tokenizer(lines, multilineVars);
		this.header = new ParseHeader(this.tokenizer, this.warn, multilineVars, tune, tuneBuilder);
		this.music = new ParseMusic(this.tokenizer, this.warn, multilineVars, tune, tuneBuilder, this.header);

		if (switches.print)
			tune.media = 'print';
		multilineVars.reset();
		multilineVars.iChar = startPos;
		if (switches.visualTranspose) {
			multilineVars.globalTranspose = parseInt(String(switches.visualTranspose));
			if (multilineVars.globalTranspose === 0)
				multilineVars.globalTranspose = undefined;
			else
				tuneBuilder.setVisualTranspose(switches.visualTranspose);
		} else
			multilineVars.globalTranspose = undefined;
		if (switches.lineBreaks) {
			// The line break numbers are 0-based and they reflect the last measure of the current line.
			multilineVars.lineBreaks = switches.lineBreaks;
			//multilineVars.continueall = true;
		}
		this.header.reset(this.tokenizer, this.warn, multilineVars, tune);

		try {
			if (switches.format) {
				parseDirective.globalFormatting(switches.format);
			}
			let line = this.tokenizer.nextLine();
			while (line) {
				if (switches.header_only && !multilineVars.is_in_header)
					// eslint-disable-next-line @typescript-eslint/only-throw-error -- caught below
					throw "normal_abort";
				if (switches.stop_on_warning && multilineVars.warnings)
					// eslint-disable-next-line @typescript-eslint/only-throw-error -- caught below
					throw "normal_abort";

				const wasInHeader = multilineVars.is_in_header;
				this.parseLine(line);
				if (wasInHeader && !multilineVars.is_in_header) {
					tuneBuilder.setRunningFont("annotationfont", multilineVars.annotationfont);
					tuneBuilder.setRunningFont("gchordfont", multilineVars.gchordfont);
					tuneBuilder.setRunningFont("tripletfont", multilineVars.tripletfont);
					tuneBuilder.setRunningFont("vocalfont", multilineVars.vocalfont);
				}
				line = this.tokenizer.nextLine();
			}

			if (this.wordsContinuation) {
				this.addWords(tuneBuilder.getCurrentVoice(), '');
			}
			if (this.symbolContinuation) {
				this.addSymbols(tuneBuilder.getCurrentVoice(), '');
			}
			multilineVars.openSlurs = tuneBuilder.cleanUp(multilineVars.barsperstaff, multilineVars.staffnonote, multilineVars.openSlurs);

		} catch (err) {
			if (err !== "normal_abort")
				throw err;
		}

		let ph = 11*72;
		let pl = 8.5*72;
		switch (multilineVars.papersize) {
			//case "letter": ph = 11*72; pl = 8.5*72; break;
			case "legal": ph = 14*72; pl = 8.5*72; break;
			case "A4": ph = 11.7*72; pl = 8.3*72; break;
		}
		if (multilineVars.landscape) {
			const x = ph;
			ph = pl;
			pl = x;
		}
		if (!tune.formatting.pagewidth)
			tune.formatting.pagewidth = pl;
		if (!tune.formatting.pageheight)
			tune.formatting.pageheight = ph;

		if (switches.hint_measures) {
			this.addHintMeasures();
		}

		wrap.wrapLines(tune, multilineVars.lineBreaks, multilineVars.barNumbers);
		if (switches.chordGrid) {
			try {
				tune.chordGrid = chordGrid(tune)
			} catch(err) {
				// chordGrid throws Errors.
				switch ((err as Error).message) {
					case "notCommonTime":
						this.warn("Chord grid only works for 2/2 and 4/4 time.", undefined, 0)
						break;
					case "noChords":
						this.warn("No chords are found in the tune.", undefined, 0)
						break;
					default:
						this.warn((err as Error).message, undefined, 0)
				}

			}
		}
	}
}

export default Parse;
