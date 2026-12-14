//    abc_parse_header.ts: parses a the header fields from a string representing ABC Music Notation into a usable internal structure.

import parseCommon from './abc_common.ts';
import parseDirective from './abc_parse_directive.ts';
import parseKeyVoice from './abc_parse_key_voice.ts';
import { peekToken, shiftToken } from './abc_tokenizer.ts';
import type Tokenizer from './abc_tokenizer.ts';
import type { Tune } from '../data/abc_tune.ts';
import type { Meter, MeterValue, RichText, Tempo, TempoProperties } from '../data/model.ts';
import type { MetaTextField, MultilineVars, ParseTuneBuilder, StaffInfo, Warn } from './parse-state.ts';

/**
 * What the header field parsers return: the characters they used, and for
 * Q: and V: fields the field letter and its text; for V:, also whether the
 * voice needs a new line.
 */
export type HeaderFieldResult = [used: number] | [used: number, field: string, value: string] |
	[used: number, field: string, value: string, needsNewLine: boolean | undefined];

/** What parseHeader found that the caller handles: music, a new line, or s: and w: lines. */
export interface HeaderLineResult {
	regular?: true;
	newline?: true;
	symbols?: true;
	words?: true;
}

/** A Q: field: a tempo to use now, one to resolve when the meter is known, or none after a warning. */
type TempoResult = { type: 'immediate' | 'delaySet'; tempo: Tempo } | { type: 'none'; tempo?: undefined };

/** A meter fraction while it is parsed: its value, and the numbers as written. */
interface ParsedFraction {
	value: number;
	num: string;
	den?: string;
}

/** A syntax error in a field; its message becomes the warning. */
class FieldError extends Error {}

// The warning for what a field parser threw: the message of a FieldError,
// or the TypeError of a field that ends early, which upstream passes on as
// it is and which the warning turns into a string.
function fieldWarning(e: unknown): string {
	return e instanceof FieldError ? e.message : e as string;
}

// The denominator of the first fraction of a specified meter: NaN for a
// meter without one, such as `M:3`. A specified meter has a fraction.
function firstDenominator(meter: Meter): number {
	const first = (meter.value as MeterValue[])[0] as MeterValue;
	return parseInt(String(first.den));
}

const tempoString: Record<string, number> = {

	larghissimo: 20,
	adagissimo: 24,
	sostenuto: 28,
	grave: 32,
	largo: 40,
	lento: 50,
	larghetto: 60,
	adagio: 68,
	adagietto: 74,
	andante: 80,
	andantino: 88,
	"marcia moderato": 84,
	"andante moderato": 100,
	moderato: 112,
	allegretto: 116,
	"allegro moderato": 120,
	allegro: 126,
	animato: 132,
	agitato: 140,
	veloce: 148,
	"mosso vivo": 156,
	vivace: 164,
	vivacissimo: 172,
	allegrissimo: 176,
	presto: 184,
	prestissimo: 210,
};

const metaTextHeaders: Record<string, MetaTextField | 'unalignedWords'> = {
	A: 'author',
	B: 'book',
	C: 'composer',
	D: 'discography',
	F: 'url',
	G: 'group',
	I: 'instruction',
	N: 'notes',
	O: 'origin',
	R: 'rhythm',
	S: 'source',
	W: 'unalignedWords',
	Z: 'transcription'
};

// The parser's state, from the constructor.
let tokenizer: Tokenizer;
let warn: Warn;
let multilineVars: MultilineVars;
let tune: Tune;
let tuneBuilder: ParseTuneBuilder;

class ParseHeader {
	constructor(tokenizer_: Tokenizer, warn_: Warn, multilineVars_: MultilineVars, tune_: Tune, tuneBuilder_: ParseTuneBuilder) {
		tokenizer = tokenizer_;
		warn = warn_;
		multilineVars = multilineVars_;
		tune = tune_;
		tuneBuilder = tuneBuilder_;
		this.reset(tokenizer, warn, multilineVars, tune);
	}

	reset(tokenizer: Tokenizer, warn: Warn, multilineVars: MultilineVars, tune: Tune): void {
		parseKeyVoice.initialize(tokenizer, warn, multilineVars, tune, tuneBuilder);
		parseDirective.initialize(tokenizer, warn, multilineVars, tune, tuneBuilder);
	}

	setTitle(title: RichText, origSize: number): void {
		if (multilineVars.hasMainTitle)
			tuneBuilder.addSubtitle(title, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+origSize+2});	// display secondary title
		else
		{
			tuneBuilder.addMetaText("title", title, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+origSize+2});
			multilineVars.hasMainTitle = true;
		}
	}

	setMeter(line: string): Meter | null {
		line = tokenizer.stripComment(line);
		if (line === 'C') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'common_time'};
		} else if (line === 'C|') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'cut_time'};
		} else if (line === 'o') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'tempus_perfectum'};
		} else if (line === 'c') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'tempus_imperfectum'};
		} else if (line === 'o.') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'tempus_perfectum_prolatio'};
		} else if (line === 'c.') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return {type: 'tempus_imperfectum_prolatio'};
		} else if (line.length === 0 || line.toLowerCase() === 'none') {
			if (multilineVars.havent_set_length) {
				multilineVars.default_length = 0.125;
				multilineVars.havent_set_length = false;
			}
			return null;
		}
		else
		{
			const tokens = tokenizer.tokenize(line, 0, line.length);
			// the form is [open_paren] decimal [ plus|dot decimal ]... [close_paren] slash decimal [plus same_as_before]
			try {
				// A meter that ends early, such as `M:(` or `M:3/`, reads past
				// the last token and throws a TypeError, as upstream does.
				const parseNum = function(): ParsedFraction {
					// handles this much: [open_paren] decimal [ plus|dot decimal ]... [close_paren]
					const ret: ParsedFraction = {value: 0, num: ""};

					let tok = shiftToken(tokens);
					if (tok.token === '(')
						tok = shiftToken(tokens);
					for (;;) {
						if (tok.type !== 'number') throw new FieldError("Expected top number of meter");
						ret.value += parseInt(tok.token);
						ret.num += tok.token;
						if (tokens.length === 0 || peekToken(tokens).token === '/') return ret;
						tok = shiftToken(tokens);
						if (tok.token === ')') {
							if (tokens.length === 0 || peekToken(tokens).token === '/') return ret;
							throw new FieldError("Unexpected paren in meter");
						}
						if (tok.token !== '.' && tok.token !== '+') throw new FieldError("Expected top number of meter");
						ret.num += tok.token;
						if (tokens.length === 0) throw new FieldError("Expected top number of meter");
						tok = shiftToken(tokens);
					}
				};

				const parseFraction = function(): ParsedFraction {
					// handles this much: parseNum slash decimal
					const ret = parseNum();
					if (tokens.length === 0) return ret;
					let tok = shiftToken(tokens);
					if (tok.token !== '/') throw new FieldError("Expected slash in meter");
					tok = shiftToken(tokens);
					if (tok.type !== 'number') throw new FieldError("Expected bottom number of meter");
					ret.den = tok.token;
					ret.value = ret.value / parseInt(ret.den);
					return ret;
				};

				if (tokens.length === 0) throw new FieldError("Expected meter definition in M: line");
				const meterValues: MeterValue[] = [ ];
				const meter: Meter = {type: 'specified', value: meterValues};
				let totalLength = 0;
				for (;;) {
					const ret = parseFraction();
					totalLength += ret.value;
					const mv: MeterValue = { num: ret.num };
					if (ret.den !== undefined)
						mv.den = ret.den;
					meterValues.push(mv);
					if (tokens.length === 0) break;
					//var tok = tokens.shift();
					//if (tok.token !== '+') throw new FieldError("Extra characters in M: line");
				}

				if (multilineVars.havent_set_length) {
					multilineVars.default_length = totalLength < 0.75 ? 0.0625 : 0.125;
					multilineVars.havent_set_length = false;
				}
				return meter;
			} catch (e) {
				warn(fieldWarning(e), line, 0);
			}
		}
		return null;
	}

	calcTempo<T extends TempoProperties>(relTempo: T): T {
		let dur = 1/4;
		if (multilineVars.meter && multilineVars.meter.type === 'specified') {
			dur = 1 / firstDenominator(multilineVars.meter);
		} else if (multilineVars.origMeter && multilineVars.origMeter.type === 'specified') {
			dur = 1 / firstDenominator(multilineVars.origMeter);
		}
		//var dur = multilineVars.default_length ? multilineVars.default_length : 1;
		// Upstream compares the index with the array, which turns it into a
		// number at each step: one length is scaled, and when the scaled
		// length is more than 1, as for `Q:C3=40` in 3/2, the next step
		// writes NaN past its end. Several lengths, or none, are not scaled.
		for (let i = 0; i < Number(relTempo.duration); i++) {
			const duration = relTempo.duration as number[];
			duration[i] = dur * (duration[i] as number);
		}
		return relTempo;
	}

	resolveTempo(): void {
		if (multilineVars.tempo) {	// If there's a tempo waiting to be resolved
			this.calcTempo(multilineVars.tempo);
			tune.metaText.tempo = multilineVars.tempo;
			delete multilineVars.tempo;
		}
	}

	addUserDefinition(line: string, start: number, end: number): void {
		const equals = line.indexOf('=', start);
		if (equals === -1) {
			warn("Need an = in a macro definition", line, start);
			return;
		}

		const before = parseCommon.strip(line.substring(start, equals));
		const after = parseCommon.strip(line.substring(equals+1));

		if (before.length !== 1) {
			warn("Macro definitions can only be one character", line, start);
			return;
		}
		const legalChars = "HIJKLMNOPQRSTUVWXYhijklmnopqrstuvw~";
		if (legalChars.indexOf(before) === -1) {
			warn("Macro definitions must be H-Y, h-w, or tilde", line, start);
			return;
		}
		if (after.length === 0) {
			warn("Missing macro definition", line, start);
			return;
		}
		multilineVars.macros[before] = after;
	}

	setDefaultLength(line: string, start: number, end: number): void {
		const len = line.substring(start, end).replace(/ /g, "");
		const len_arr = len.split('/');
		if (len_arr.length === 2) {
			const n = parseInt(len_arr[0] as string);
			const d = parseInt(len_arr[1] as string);
			if (d > 0) {
				multilineVars.default_length = n / d;	// a whole note is 1
				multilineVars.havent_set_length = false;
			}
		} else if (len_arr.length === 1 && len_arr[0] === '1') {
			multilineVars.default_length = 1;
			multilineVars.havent_set_length = false;
		}
	}



	setTempo(line: string, start: number, end: number, iChar: number): TempoResult {
		//Q - tempo; can be used to specify the notes per minute, e.g. If
		//the meter denominator is a 4 note then Q:120 or Q:C=120
		//is 120 quarter notes per minute. Similarly  Q:C3=40 would be 40
		//dotted half notes per minute. An absolute tempo may also be
		//set, e.g. Q:1/8=120 is 120 eighth notes per minute,
		//irrespective of the meter's denominator.
		//
		// This is either a number, "C=number", "Cnumber=number", or fraction [fraction...]=number
		// It depends on the M: field, which may either not be present, or may appear after this.
		// If M: is not present, an eighth note is used.
		// That means that this field can't be calculated until the end, if it is the first three types, since we don't know if we'll see an M: field.
		// So, if it is the fourth type, set it here, otherwise, save the info in the multilineVars.
		// The temporary variables we keep are the duration and the bpm. In the first two forms, the duration is 1.
		// In addition, a quoted string may both precede and follow. If a quoted string is present, then the duration part is optional.
		try {
			const tokens = tokenizer.tokenize(line, start, end);

			if (tokens.length === 0) throw new FieldError("Missing parameter in Q: field");

			// A field that ends early reads past the last token and throws a
			// TypeError, which becomes the warning's message, as upstream does.
			const tempo: Tempo = { startChar: iChar+start-2, endChar: iChar+end };
			let delaySet = true;
			let token = shiftToken(tokens);
			if (token.type === 'quote') {
				tempo.preString = token.token;
				token = shiftToken(tokens);
				if (tokens.length === 0) {	// It's ok to just get a string for the tempo
					// If the string is a well-known tempo, put in the bpm
					const bpm = tempoString[tempo.preString.toLowerCase()];
					if (bpm) {
						tempo.bpm = bpm;
						tempo.suppressBpm = true;
					}
					return {type: 'immediate', tempo: tempo};
				}
			}
			if (token.type === 'alpha' && token.token === 'C')	 { // either type 2 or type 3
				if (tokens.length === 0) throw new FieldError("Missing tempo after C in Q: field");
				token = shiftToken(tokens);
				if (token.type === 'punct' && token.token === '=') {
					// This is a type 2 format. The duration is an implied 1
					if (tokens.length === 0) throw new FieldError("Missing tempo after = in Q: field");
					token = shiftToken(tokens);
					if (token.type !== 'number') throw new FieldError("Expected number after = in Q: field");
					tempo.duration = [1];
					tempo.bpm = parseInt(token.token);
				} else if (token.type === 'number') {
					// This is a type 3 format.
					tempo.duration = [parseInt(token.token)];
					if (tokens.length === 0) throw new FieldError("Missing = after duration in Q: field");
					token = shiftToken(tokens);
					if (token.type !== 'punct' || token.token !== '=') throw new FieldError("Expected = after duration in Q: field");
					if (tokens.length === 0) throw new FieldError("Missing tempo after = in Q: field");
					token = shiftToken(tokens);
					if (token.type !== 'number') throw new FieldError("Expected number after = in Q: field");
					tempo.bpm = parseInt(token.token);
				} else throw new FieldError("Expected number or equal after C in Q: field");

			} else if (token.type === 'number') {	// either type 1 or type 4
				let num = parseInt(token.token);
				if (tokens.length === 0 || tokens[0]?.type === 'quote') {
					// This is type 1
					tempo.duration = [1];
					tempo.bpm = num;
				} else {	// This is type 4
					delaySet = false;
					token = shiftToken(tokens);
					if (token.type !== 'punct' && token.token !== '/') throw new FieldError("Expected fraction in Q: field");
					token = shiftToken(tokens);
					if (token.type !== 'number') throw new FieldError("Expected fraction in Q: field");
					let den = parseInt(token.token);
					const durations = [num/den];
					tempo.duration = durations;
					// We got the first fraction, keep getting more as long as we find them.
					while (tokens.length > 0  && peekToken(tokens).token !== '=' && peekToken(tokens).type !== 'quote') {
						token = shiftToken(tokens);
						if (token.type !== 'number') throw new FieldError("Expected fraction in Q: field");
						num = parseInt(token.token);
						token = shiftToken(tokens);
						if (token.type !== 'punct' && token.token !== '/') throw new FieldError("Expected fraction in Q: field");
						token = shiftToken(tokens);
						if (token.type !== 'number') throw new FieldError("Expected fraction in Q: field");
						den = parseInt(token.token);
						durations.push(num/den);
					}
					token = shiftToken(tokens);
					if (token.type !== 'punct' && token.token !== '=') throw new FieldError("Expected = in Q: field");
					token = shiftToken(tokens);
					if (token.type !== 'number') throw new FieldError("Expected tempo in Q: field");
					tempo.bpm = parseInt(token.token);
				}
			} else throw new FieldError("Unknown value in Q: field");
			if (tokens.length !== 0) {
				token = shiftToken(tokens);
				if (token.type === 'quote') {
					tempo.postString = token.token;
					token = shiftToken(tokens);
				}
				if (tokens.length !== 0) throw new FieldError("Unexpected string at end of Q: field");
			}
			if (multilineVars.printTempo === false)
				tempo.suppress = true;
			return {type: delaySet?'delaySet':'immediate', tempo: tempo};
		} catch (msg) {
			warn(fieldWarning(msg), line, start);
			return {type: 'none'};
		}
	}

	/** Parses an inline field, such as `[K:G]`, at `line[i]`, after white space. */
	letter_to_inline_header(line: string, i: number, startLine: boolean): HeaderFieldResult {
		let needsNewLine;
		const ws = tokenizer.eatWhiteSpace(line, i);
		i +=ws;
		if (line.length >= i+5 && line[i] === '[' && line[i+2] === ':') {
			const e = line.indexOf(']', i);
			const startChar = multilineVars.iChar + i;
			const endChar = multilineVars.iChar + e + 1;
			switch(line.substring(i, i+3))
			{
				case "[I:": {
					const err = parseDirective.addDirective(line.substring(i+3, e));
					if (err) warn(err, line, i);
					return [ e-i+1+ws ];
				}
				case "[M:": {
					const meter = this.setMeter(line.substring(i+3, e));
					if (startLine && multilineVars.currentVoice && meter)
						(multilineVars.staves[multilineVars.currentVoice.staffNum] as StaffInfo).meter = meter;
					else if (tuneBuilder.hasBeginMusic() && meter)
						tuneBuilder.appendStartingElement('meter', startChar, endChar, meter);
					else
						multilineVars.meter = meter;
					return [ e-i+1+ws ];
				}
				case "[K:": {
					const result = parseKeyVoice.parseKey(line.substring(i+3, e), true);
					if (result.foundClef && tuneBuilder.hasBeginMusic())
						tuneBuilder.appendStartingElement('clef', startChar, endChar, multilineVars.clef);
					if (result.foundKey && tuneBuilder.hasBeginMusic())
						tuneBuilder.appendStartingElement('key', startChar, endChar, parseKeyVoice.fixKey(multilineVars.clef, multilineVars.key));
					return [ e-i+1+ws ];
				}
				case "[P:": {
					const part = parseDirective.parseFontChangeLine(line.substring(i+3, e))
					if (startLine || tune.lines.length <= tune.lineNum)
						multilineVars.partForNextLine = { title: part, startChar: startChar, endChar: endChar };
					else
						tuneBuilder.appendElement('part', startChar, endChar, {title: part});
					return [ e-i+1+ws ];
				}
				case "[L:":
					this.setDefaultLength(line, i+3, e);
					return [ e-i+1+ws ];
				case "[Q:":
					if (e > 0) {
						const tempo = this.setTempo(line, i+3, e, multilineVars.iChar);
						if (tempo.type === 'delaySet') {
							if (tuneBuilder.hasBeginMusic())
								tuneBuilder.appendElement('tempo', startChar, endChar, this.calcTempo(tempo.tempo));
							else
								multilineVars.tempoForNextLine = ['tempo', startChar, endChar, this.calcTempo(tempo.tempo)]
						} else if (tempo.type === 'immediate') {
							if (!startLine && tuneBuilder.hasBeginMusic())
								tuneBuilder.appendElement('tempo', startChar, endChar, tempo.tempo);
							else
								multilineVars.tempoForNextLine = ['tempo', startChar, endChar, tempo.tempo]
						}
						return [ e-i+1+ws, line.charAt(i+1), line.substring(i+3, e)];
					}
					break;
				case "[V:":
					if (e > 0) {
						needsNewLine = parseKeyVoice.parseVoice(line, i+3, e);
						//startNewLine();
						return [ e-i+1+ws, line.charAt(i+1), line.substring(i+3, e), needsNewLine];
					}
					break;
				case "[r:":
					return [ e-i+1+ws ];

				default:
					// TODO: complain about unhandled header
			}
		}
		return [ 0 ];
	}

	/** Parses a field that starts a line of music at `line[i]`, such as `K:G`. */
	letter_to_body_header(line: string, i: number): HeaderFieldResult {
		let needsNewLine;
		if (line.length >= i+3) {
			switch(line.substring(i, i+2))
			{
				case "I:": {
					const err = parseDirective.addDirective(line.substring(i+2));
					if (err) warn(err, line, i);
					return [ line.length ];
				}
				case "M:": {
					const meter = this.setMeter(line.substring(i+2));
					if (tuneBuilder.hasBeginMusic() && meter)
						tuneBuilder.appendStartingElement('meter', multilineVars.iChar + i, multilineVars.iChar + line.length, meter);
					return [ line.length ];
				}
				case "K:": {
					const result = parseKeyVoice.parseKey(line.substring(i+2), tuneBuilder.hasBeginMusic());
					if (result.foundClef && tuneBuilder.hasBeginMusic() && multilineVars.keywarn !== false)
						tuneBuilder.appendStartingElement('clef', multilineVars.iChar + i, multilineVars.iChar + line.length, multilineVars.clef);
					if (result.foundKey && tuneBuilder.hasBeginMusic() && multilineVars.keywarn !== false)
						tuneBuilder.appendStartingElement('key', multilineVars.iChar + i, multilineVars.iChar + line.length, parseKeyVoice.fixKey(multilineVars.clef, multilineVars.key));
					return [ line.length ];
				}
				case "P:":
					if (tuneBuilder.hasBeginMusic())
						tuneBuilder.appendElement('part', multilineVars.iChar + i, multilineVars.iChar + line.length, {title: line.substring(i+2)});
					return [ line.length ];
				case "L:":
					this.setDefaultLength(line, i+2, line.length);
					return [ line.length ];
				case "Q:": {
					let e = line.indexOf('\x12', i+2);
					if (e === -1) e = line.length;
					const tempo = this.setTempo(line, i+2, e, multilineVars.iChar);
					if (tempo.type === 'delaySet') tuneBuilder.appendElement('tempo', multilineVars.iChar + i, multilineVars.iChar + line.length, this.calcTempo(tempo.tempo));
					else if (tempo.type === 'immediate') tuneBuilder.appendElement('tempo', multilineVars.iChar + i, multilineVars.iChar + line.length, tempo.tempo);
				return [ e, line.charAt(i), parseCommon.strip(line.substring(i+2))];
				}
				case "V:":
					needsNewLine = parseKeyVoice.parseVoice(line, i+2, line.length);
//						startNewLine();
					return [ line.length, line.charAt(i), parseCommon.strip(line.substring(i+2)), needsNewLine];
				default:
					// TODO: complain about unhandled header
			}
		}
		return [ 0 ];
	}

	/** Parses a header field line, or a field line in the music. */
	parseHeader(line: string): HeaderLineResult {
		const field = metaTextHeaders[line.charAt(0)];
		const origSize = line.length-2
		let restOfLine = tokenizer.translateString(tokenizer.stripComment(line.substring(2)))
		if (field === 'unalignedWords' || field === 'notes') {
			// These fields can be multi-line
			tuneBuilder.addMetaTextArray(field, parseDirective.parseFontChangeLine(restOfLine), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+line.length});
		} else if (field !== undefined) {
			// these fields are single line
			tuneBuilder.addMetaText(field, parseDirective.parseFontChangeLine(restOfLine), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+line.length});
		} else {
			const startChar = multilineVars.iChar;
			const endChar = startChar + line.length;
			switch(line[0])
			{
				case  'H':
					// History is a little different because once it starts it continues until another header field is encountered
					tuneBuilder.addMetaTextArray("history", parseDirective.parseFontChangeLine(restOfLine), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+line.length});
					{
						let next = tokenizer.peekLine()
						while (next && next[1] !== ':') {
							tokenizer.nextLine()
							tuneBuilder.addMetaTextArray("history", parseDirective.parseFontChangeLine(tokenizer.translateString(tokenizer.stripComment(next))), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+next.length});
							next = tokenizer.peekLine()
						}
					}
					break;
				case  'K': {
					// since the key is the last thing that can happen in the header, we can resolve the tempo now
					this.resolveTempo();
					const result = parseKeyVoice.parseKey(line.substring(2), false);
					if (!multilineVars.is_in_header && tuneBuilder.hasBeginMusic() && multilineVars.keywarn !== false) {
						if (result.foundClef)
							tuneBuilder.appendStartingElement('clef', startChar, endChar, multilineVars.clef);
						if (result.foundKey)
							tuneBuilder.appendStartingElement('key', startChar, endChar, parseKeyVoice.fixKey(multilineVars.clef, multilineVars.key));
					}
					multilineVars.is_in_header = false;	// The first key signifies the end of the header.
					break;
				}
				case  'L':
					this.setDefaultLength(line, 2, line.length);
					break;
				case  'M':
					multilineVars.origMeter = multilineVars.meter = this.setMeter(line.substring(2));
					break;
				case  'P':
					// TODO-PER: There is more to do with parts, but the writer doesn't care.
					if (multilineVars.is_in_header)
						tuneBuilder.addMetaText("partOrder", parseDirective.parseFontChangeLine(restOfLine), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+line.length});
					else
						multilineVars.partForNextLine = { title: restOfLine, startChar: startChar, endChar: endChar};
					break;
				case  'Q': {
					const tempo = this.setTempo(line, 2, line.length, multilineVars.iChar);
					if (tempo.type === 'delaySet') multilineVars.tempo = tempo.tempo;
					else if (tempo.type === 'immediate') {
						if (!tune.metaText.tempo)
							tune.metaText.tempo = tempo.tempo;
						else
							multilineVars.tempoForNextLine = ['tempo', startChar, endChar, tempo.tempo]
					}
					break;
				}
				case  'T':
					if (multilineVars.titlecaps)
						restOfLine = restOfLine.toUpperCase();		
					this.setTitle(parseDirective.parseFontChangeLine(tokenizer.theReverser(restOfLine)), origSize);
					break;
				case 'U':
					this.addUserDefinition(line, 2, line.length);
					break;
				case  'V':
					parseKeyVoice.parseVoice(line, 2, line.length);
					if (!multilineVars.is_in_header)
						return {newline: true};
					break;
				case  's':
					return {symbols: true};
				case  'w':
					return {words: true};
				case 'X':
					break;
				case 'E':
				case 'm':
					warn("Ignored header", line, 0);
					break;
				default:
					return {regular: true};
			}
		}
		return {};
	}
}

export default ParseHeader;
