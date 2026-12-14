//    abc_tokenizer.ts: tokenizes an ABC Music Notation string to support abc_parse.

import parseCommon from './abc_common.ts';
import type { AccidentalName, BarType, Mode } from '../data/model.ts';
import type { MultilineVars, ParseKeyAccidental } from './parse-state.ts';

// ---- Tokens ----

interface TokenBase {
	/** The text of the token; for a quote, without the quotes. */
	token: string;
	/** Where the token is in the tokenized line. */
	start: number;
	end: number;
}

/** A quoted string. */
export interface QuoteToken extends TokenBase {
	type: 'quote';
}

/** A run of letters, or of non-space characters with `alphaUntilWhiteSpace`. */
export interface AlphaToken extends TokenBase {
	type: 'alpha';
	/** Whether a number follows right after, as in `V1`. */
	continueId: boolean;
}

export interface NumberToken extends TokenBase {
	type: 'number';
	/** The value of an integer; null when the number has a decimal point. */
	intt: number | null;
	floatt: number;
	/** Whether a letter follows right after, as in `1cm`. */
	continueId: boolean;
}

/** Any other single character. */
export interface PunctToken extends TokenBase {
	type: 'punct';
}

export type Token = QuoteToken | AlphaToken | NumberToken | PunctToken;

/** What the scanning methods return: the characters consumed and the element found, or `len` 0 when there is none. */
export type Scanned<T> = { len: number; token: T } | { len: 0; token?: undefined };

/** A key pitch, normalized to upper case. */
export type KeyPitch = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

/** A bar line, a warning for a broken one, or `len` 0 when there is none. */
export type ScannedBarLine = { len: number; token: BarType; warn?: undefined } | { len: number; warn: string; token?: undefined } | { len: 0; token?: undefined; warn?: undefined };

/** The value of a voice property, or an error such as a missing close quote. */
export type VoiceToken = { len: number; token: string; err?: undefined } | { len: number; err: string; token?: undefined };

/** The accidentals written after a key name, and a warning if they end early. */
export interface KeyAccidentalsScan {
	accs?: ParseKeyAccidental[] | undefined;
	warn?: string;
}

/** A number at the start of a string, and how many characters it takes; `digits` is 0 when there is none. */
export type ScannedNumber = { value: number; digits: number } | { digits: 0; value?: undefined };

/** A measurement, such as `2.5cm`, in points; `used` is the number of tokens it took, 0 when there is none. */
export interface Measurement {
	used: number;
	value?: number;
}

// The text of the first token. A call, so that TypeScript does not keep a narrowed `tokens[0]` after a shift.
function firstToken(tokens: Token[]): string | undefined {
	return tokens[0]?.token;
}

/**
 * The first token, for callers that have checked that there is one. A call,
 * like firstToken, so that a narrowed `tokens[0]` is not kept after a shift.
 */
export function peekToken(tokens: Token[]): Token {
	return tokens[0] as Token;
}

/** Removes and returns the first token, for callers that have checked that there is one. */
export function shiftToken(tokens: Token[]): Token {
	return tokens.shift() as Token;
}

function finished(str: string, i: number): boolean {
	return i >= str.length;
}

function isLetter(ch: string | undefined): boolean {
	return ch !== undefined && ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z'));
}

function isNumber(ch: string | undefined): boolean {
	return ch !== undefined && (ch >= '0' && ch <= '9');
}

// A digit other than 0, which can start an ending after a bar line.
function isEndingDigit(ch: string | undefined): boolean {
	return ch !== undefined && ch >= '1' && ch <= '9';
}

function substInChord(str: string): string {
	str = str.replace(/\\n/g, "\n");
	str = str.replace(/\\"/g, '"');
	return str;
}

const charMap: Record<string, string> = {
	"`a": 'à', "'a": "á", "^a": "â", "~a": "ã", "\"a": "ä", "oa": "å", "aa": "å", "=a": "ā", "ua": "ă", ";a": "ą",
	"`e": 'è', "'e": "é", "^e": "ê", "\"e": "ë", "=e": "ē", "ue": "ĕ", ";e": "ę", ".e": "ė",
	"`i": 'ì', "'i": "í", "^i": "î", "\"i": "ï", "=i": "ī", "ui": "ĭ", ";i": "į",
	"`o": 'ò', "'o": "ó", "^o": "ô", "~o": "õ", "\"o": "ö", "=o": "ō", "uo": "ŏ", "/o": "ø",
	"`u": 'ù', "'u": "ú", "^u": "û", "~u": "ũ", "\"u": "ü", "ou": "ů", "=u": "ū", "uu": "ŭ", ";u": "ų",
	"`A": 'À', "'A": "Á", "^A": "Â", "~A": "Ã", "\"A": "Ä", "oA": "Å", "AA": "Å", "=A": "Ā", "uA": "Ă", ";A": "Ą",
	"`E": 'È', "'E": "É", "^E": "Ê", "\"E": "Ë", "=E": "Ē", "uE": "Ĕ", ";E": "Ę", ".E": "Ė",
	"`I": 'Ì', "'I": "Í", "^I": "Î", "~I": "Ĩ", "\"I": "Ï", "=I": "Ī", "uI": "Ĭ", ";I": "Į", ".I": "İ",
	"`O": 'Ò', "'O": "Ó", "^O": "Ô", "~O": "Õ", "\"O": "Ö", "=O": "Ō", "uO": "Ŏ", "/O": "Ø",
	"`U": 'Ù', "'U": "Ú", "^U": "Û", "~U": "Ũ", "\"U": "Ü", "oU": "Ů", "=U": "Ū", "uU": "Ŭ", ";U": "Ų",
	"ae": "æ", "AE": "Æ", "oe": "œ", "OE": "Œ", "ss": "ß",
	"'c": "ć", "^c": "ĉ", "uc": "č", "cc": "ç", ".c": "ċ", "cC": "Ç", "'C": "Ć", "^C": "Ĉ", "uC": "Č", ".C": "Ċ",
	"~N": "Ñ", "~n": "ñ",
	"=s": "š", "vs": "š",
	"DH": "Ð", "dh": "ð",
	"HO": "Ő", "Ho": "ő", "HU": "Ű", "Hu": "ű",
	"'Y": "Ý", "'y": "ý", "^Y": "Ŷ", "^y": "ŷ", "\"Y": "Ÿ", "\"y": "ÿ",
	"vS": "Š", "vZ": "Ž", "vz": 'ž'

// More chars: Ĳ ĳ Ď ď Đ đ Ĝ ĝ Ğ ğ Ġ ġ Ģ ģ Ĥ ĥ Ħ ħ Ĵ ĵ Ķ ķ ĸ Ĺ ĺ Ļ ļ Ľ ľ Ŀ ŀ Ł ł Ń ń Ņ ņ Ň ň ŉ Ŋ ŋ Ŕ ŕ Ŗ ŗ Ř ř Ś ś Ŝ ŝ Ş ş Š Ţ ţ Ť ť Ŧ ŧ Ŵ ŵ Ź ź Ż ż Ž
};
const charMap1: Record<string, string> = {
	"#": "♯",
	"b": "♭",
	"=": "♮"
};
const charMap2: Record<string, string> = {
	"201": "♯",
	"202": "♭",
	"203": "♮",
	"241": "¡",
	"242": "¢", "252": "a", "262": "2", "272": "o", "302": "Â", "312": "Ê", "322": "Ò", "332": "Ú", "342": "â", "352": "ê", "362": "ò", "372": "ú",
	"243": "£", "253": "«", "263": "3", "273": "»", "303": "Ã", "313": "Ë", "323": "Ó", "333": "Û", "343": "ã", "353": "ë", "363": "ó", "373": "û",
	"244": "¤", "254": "¬", "264": "  ́", "274": "1⁄4", "304": "Ä", "314": "Ì", "324": "Ô", "334": "Ü", "344": "ä", "354": "ì", "364": "ô", "374": "ü",
	"245": "¥", "255": "-", "265": "μ", "275": "1⁄2", "305": "Å", "315": "Í", "325": "Õ", "335": "Ý",  "345": "å", "355": "í", "365": "õ", "375": "ý",
	"246": "¦", "256": "®", "266": "¶", "276": "3⁄4", "306": "Æ", "316": "Î", "326": "Ö", "336": "Þ", "346": "æ", "356": "î", "366": "ö", "376": "þ",
	"247": "§", "257": " ̄", "267": "·", "277": "¿", "307": "Ç", "317": "Ï", "327": "×", "337": "ß", "347": "ç", "357": "ï", "367": "÷", "377": "ÿ",
	"250": " ̈", "260": "°", "270": " ̧", "300": "À", "310": "È", "320": "Ð", "330": "Ø", "340": "à", "350": "è", "360": "ð", "370": "ø",
	"251": "©", "261": "±", "271": "1", "301": "Á", "311": "É", "321": "Ñ", "331": "Ù", "341": "á", "351": "é", "361": "ñ", "371": "ù" };

//
// MAE 10 Jan 2023 - For better handling of tunes that have tune numbers in front of them.
//
// Previous version would take:
// 21. Woman of the House, The
// and return:
// The 21. Woman of the House
// 
// This fix results in:
// 21. The Woman of the House
//
// Also added additional checks and handlers for lower case ", the" and ", a" since I found several tune collections with those tune name constructs
//
// Find an optional title number at the start of a tune title
function getTitleNumber(str: string): string | null | undefined {

  const regex = /^(\d+)\./;

  // Use the exec method to search for the pattern in the string
  const match = regex.exec(str);

  // Check if a match is found
  if (match) {

	// The matched number is captured in the first group (index 1)
	const foundNumber = match[1];
	return foundNumber;

  } else {

	// Return null if no match is found
	return null;
	
  }

}

const thePatterns = [
	{ match: /,\s*The$/, replace: "The " },
	{ match: /,\s*the$/, replace: "the " },
	{ match: /,\s*A$/, replace: "A " },
	{ match: /,\s*a$/, replace: "a " },
	{ match: /,\s*An$/, replace: "An " },
	{ match: /,\s*an$/, replace: "an " },
	{ match: /,\s*Da$/, replace: "Da " },
	{ match: /,\s*La$/, replace: "La " },
	{ match: /,\s*Le$/, replace: "Le " },
	{ match: /,\s*Les$/, replace: "Les " },
	{ match: /,\s*Ye$/, replace: "Ye " },
]

// this is a series of functions that get a particular element out of the passed stream.
// the return is the number of characters consumed, so 0 means that the element wasn't found.
// also returned is the element found. This may be a different length because spaces may be consumed that aren't part of the string.
// The return structure for most calls is { len: num_chars_consumed, token: str }
class Tokenizer {
	/** The index of the next line that nextLine returns. */
	lineIndex: number;
	lines: string[];
	multilineVars: MultilineVars;

	constructor(lines: string[], multilineVars: MultilineVars) {
		this.lineIndex = 0
		this.lines = lines
		this.multilineVars = multilineVars;
	}

	skipWhiteSpace(str: string): number {
		for (let i = 0; i < str.length; i++) {
		  if (!this.isWhiteSpace(str[i]))
				return i;
		}
		return str.length;	// It must have been all white space
	}
	eatWhiteSpace(line: string, index: number): number {
		let i: number;
		for (i = index; i < line.length; i++) {
		  if (!this.isWhiteSpace(line[i]))
				return i-index;
		}
		return i-index;
	}

	// This just gets the basic pitch letter, ignoring leading spaces, and normalizing it to a capital
	getKeyPitch(str: string): Scanned<KeyPitch> {
		const i = this.skipWhiteSpace(str);
		if (finished(str, i))
			return {len: 0};
		switch (str[i]) {
			case 'A':return {len: i+1, token: 'A'};
			case 'B':return {len: i+1, token: 'B'};
			case 'C':return {len: i+1, token: 'C'};
			case 'D':return {len: i+1, token: 'D'};
			case 'E':return {len: i+1, token: 'E'};
			case 'F':return {len: i+1, token: 'F'};
			case 'G':return {len: i+1, token: 'G'};
//			case 'a':return {len: i+1, token: 'A'};
//			case 'b':return {len: i+1, token: 'B'};
//			case 'c':return {len: i+1, token: 'C'};
//			case 'd':return {len: i+1, token: 'D'};
//			case 'e':return {len: i+1, token: 'E'};
//			case 'f':return {len: i+1, token: 'F'};
//			case 'g':return {len: i+1, token: 'G'};
		}
		return {len: 0};
	}

	// This just gets the basic accidental, ignoring leading spaces, and only the ones that appear in a key
	getSharpFlat(str: string): Scanned<'#' | 'b'> {
		if (str === 'bass')
			return {len: 0};
		switch (str[0]) {
			case '#':return {len: 1, token: '#'};
			case 'b':return {len: 1, token: 'b'};
		}
		return {len: 0};
	}

	getMode(str: string): Scanned<Mode> {
		const skipAlpha = function(str: string, start: number) {
			// This returns the index of the next non-alphabetic char, or the entire length of the string if not found.
		  while (start < str.length && isLetter(str[start]))
				start++;
			return start;
		};

		const i = this.skipWhiteSpace(str);
		if (finished(str, i))
			return {len: 0};
		let firstThree = str.substring(i,i+3).toLowerCase();
		if (firstThree.length > 1 && firstThree[1] === ' ' || firstThree[1] === '^' || firstThree[1] === '_' || firstThree[1] === '=') firstThree = firstThree.charAt(0);	// This will handle the case of 'm'
		switch (firstThree) {
			case 'mix':return {len: skipAlpha(str, i), token: 'Mix'};
			case 'dor':return {len: skipAlpha(str, i), token: 'Dor'};
			case 'phr':return {len: skipAlpha(str, i), token: 'Phr'};
			case 'lyd':return {len: skipAlpha(str, i), token: 'Lyd'};
			case 'loc':return {len: skipAlpha(str, i), token: 'Loc'};
			case 'aeo':return {len: skipAlpha(str, i), token: 'm'};
			case 'maj':return {len: skipAlpha(str, i), token: ''};
			case 'ion':return {len: skipAlpha(str, i), token: ''};
			case 'min':return {len: skipAlpha(str, i), token: 'm'};
			case 'm':return {len: skipAlpha(str, i), token: 'm'};
		}
		return {len: 0};
	}

	// This returns one of the legal bar lines
	// This is called alot and there is no obvious tokenable items, so this is broken apart.
	getBarLine(line: string, i: number): ScannedBarLine {
		switch (line[i]) {
			case ']':
				++i;
				switch (line[i]) {
					case '|': return {len: 2, token: "bar_thick_thin"};
					case '[':
						++i;
						if (isEndingDigit(line[i]) || line[i] === '"')
							return {len: 2, token: "bar_invisible"};
						return {len: 1, warn: "Unknown bar symbol"};
					default:
						return {len: 1, token: "bar_invisible"};
				}
			case ':':
				++i;
				switch (line[i]) {
					case ':': return {len: 2, token: "bar_dbl_repeat"};
					case '|':	// :|
						++i;
						switch (line[i]) {
							case ']':	// :|]
								++i;
								switch (line[i]) {
									case '|':	// :|]|
										++i;
										if (line[i] === ':')  return {len: 5, token: "bar_dbl_repeat"};
										return {len: 3, token: "bar_right_repeat"};
									default:
										return {len: 3, token: "bar_right_repeat"};
								}
							case '|':	// :||
								++i;
								if (line[i] === ':')  return {len: 4, token: "bar_dbl_repeat"};
								return {len: 3, token: "bar_right_repeat"};
							default:
								return {len: 2, token: "bar_right_repeat"};
						}
					default:
						return {len: 1, warn: "Unknown bar symbol"};
				}
			case '[':	// [
				++i;
				if (line[i] === '|') {	// [|
					++i;
					switch (line[i]) {
						case ':': return {len: 3, token: "bar_left_repeat"};
						case ']': return {len: 3, token: "bar_invisible"};
						default: return {len: 2, token: "bar_thick_thin"};
					}
				} else {
					if (isEndingDigit(line[i]) || line[i] === '"')
						return {len: 1, token: "bar_invisible"};
					return {len: 0};
				}
			case '|':	// |
				++i;
				switch (line[i]) {
					case ']': return {len: 2, token: "bar_thin_thick"};
					case '|': // ||
						++i;
						if (line[i] === ':') return {len: 3, token: "bar_left_repeat"};
						return {len: 2, token: "bar_thin_thin"};
					case ':': {	// |:
						let colons = 0;
						while (line[i+colons] === ':') colons++;
						return { len: 1+colons, token: "bar_left_repeat"};
					}
					default: return {len: 1, token: "bar_thin"};
				}
		}
		return {len: 0};
	}

	// this returns all the characters in the string that match one of the characters in the legalChars string
	getTokenOf(str: string, legalChars: string): { len: number; token: string } {
		let i: number;
		for (i = 0; i < str.length; i++) {
			if (legalChars.indexOf(str.charAt(i)) < 0)
				return {len: i, token: str.substring(0, i)};
		}
		return {len: i, token: str};
	}

	getToken(str: string, start: number, end: number): string {
		// This returns the next set of chars that doesn't contain spaces
		let i = start;
		while (i < end && !this.isWhiteSpace(str[i]))
			i++;
		return str.substring(start, i);
	}

	// The staff position of a pitch such as `c'` or `B,,` at the start of the tokens, which it removes. The tokens must not be empty.
	getPitchFromTokens(tokens: Token[]): { position: number; warn?: undefined } | { warn: string; position?: undefined } {
		const pitches: Record<string, number> = {A: 5, B: 6, C: 0, D: 1, E: 2, F: 3, G: 4, a: 12, b: 13, c: 7, d: 8, e: 9, f: 10, g: 11};
		const first = tokens[0] as Token; // the callers check that there is a token
		const position = pitches[first.token];
		if (position === undefined)
			return { warn: "Pitch expected. Found: " + first.token };
		const ret = { position };
		tokens.shift();
		while (tokens.length) {
			switch (firstToken(tokens)) {
				case ',': ret.position -= 7; tokens.shift(); break;
				case '\'': ret.position += 7; tokens.shift(); break;
				default: return ret;
			}
		}
		return ret;
	}

	getKeyAccidentals2(tokens: Token[]): KeyAccidentalsScan {
		let accs: ParseKeyAccidental[] | undefined;
		// find and strip off all accidentals in the token list
		while (tokens.length > 0) {
			let acc: AccidentalName;
			if (tokens[0]?.token === '^') {
				acc = 'sharp';
				tokens.shift();
				if (tokens.length === 0) return {accs: accs, warn: 'Expected note name after ' + acc};
				switch (firstToken(tokens)) {
					case '^': acc = 'dblsharp'; tokens.shift(); break;
					case '/': acc = 'quartersharp'; tokens.shift(); break;
				}
			} else if (tokens[0]?.token === '=') {
				acc = 'natural';
				tokens.shift();
			} else if (tokens[0]?.token === '_') {
				acc = 'flat';
				tokens.shift();
				if (tokens.length === 0) return {accs: accs, warn: 'Expected note name after ' + acc};
				switch (firstToken(tokens)) {
					case '_': acc = 'dblflat'; tokens.shift(); break;
					case '/': acc = 'quarterflat'; tokens.shift(); break;
				}
			} else {
				// Not an accidental, we'll assume that a later parse will recognize it.
				return { accs: accs };
			}
			if (tokens.length === 0) return {accs: accs, warn: 'Expected note name after ' + acc};
			const next = tokens.at(0) as Token; // there is one, see above
			switch (next.token[0])
			{
				case 'a':
				case 'b':
				case 'c':
				case 'd':
				case 'e':
				case 'f':
				case 'g':
				case 'A':
				case 'B':
				case 'C':
				case 'D':
				case 'E':
				case 'F':
				case 'G':
					if (accs === undefined)
						accs = [];
					accs.push({ acc: acc, note: next.token.charAt(0) });
					if (next.token.length === 1)
						tokens.shift();
					else
						next.token = next.token.substring(1);
					break;
				default:
					return {accs: accs, warn: 'Expected note name after ' + acc + ' Found: ' + next.token };
			}
		}
		return { accs: accs };
	}

	isWhiteSpace(ch: string | undefined): boolean {
		return ch === ' ' || ch === '\t' || ch === '\x12';
	}

	getMeat(line: string, start: number, end: number): { start: number; end: number } {
		// This removes any comments starting with '%' and trims the ends of the string so that there are no leading or trailing spaces.
		// it returns just the start and end characters that contain the meat.
		const comment = line.indexOf('%', start);
		if (comment >= 0 && comment < end)
			end = comment;
		while (start < end && (line[start] === ' ' || line[start] === '\t' || line[start] === '\x12'))
			start++;
		while (start < end && (line[end-1] === ' ' || line[end-1] === '\t' || line[end-1] === '\x12'))
			end--;
		return {start: start, end: end};
	}



	tokenize(line: string, start: number, end: number, alphaUntilWhiteSpace?: boolean): Token[] {
		// this returns all the tokens inside the passed string. A token is a punctuation mark, a string of digits, a string of letters.
		//  Quoted strings are one token.
		//  If there is a minus sign next to a number, then it is included in the number.
		// If there is a period immediately after a number, with a number immediately following, then a float is returned.
		// The type of token is returned: quote, alpha, number, punct
		// If alphaUntilWhiteSpace is true, then the behavior of the alpha token changes.

		const ret = this.getMeat(line, start, end);
		start = ret.start;
		end = ret.end;
		const tokens: Token[] = [];
		let i: number | undefined;
		while (start < end) {
			if (line[start] === '"') {
				i = start+1;
				while (i < end && line[i] !== '"') i++;
				tokens.push({ type: 'quote', token: line.substring(start+1, i), start: start+1, end: i});
				i++;
			} else if (isLetter(line[start])) {
				i = start+1;
				if (alphaUntilWhiteSpace)
					while (i < end && !this.isWhiteSpace(line[i])) i++;
				else
					while (i < end && isLetter(line[i])) i++;
				tokens.push({ type: 'alpha', token: line.substring(start, i), continueId: isNumber(line[i]), start: start, end: i});
			// `i` is where the previous token ends, which is `start`, so line[i+1] is the next character.
			// Before the first token, i is undefined, so a first token like `.5` or `-5` is punctuation.
			} else if (line[start] === '.' && isNumber(i === undefined ? undefined : line[i+1])) {
				i = start+1;
				const int2 = null;
				while (i < end && isNumber(line[i])) i++;

				const float2 = parseFloat(line.substring(start, i));
				tokens.push({ type: 'number', token: line.substring(start, i), intt: int2, floatt: float2, continueId: isLetter(line[i]), start: start, end: i});
			} else if (isNumber(line[start]) || (line[start] === '-' && isNumber(i === undefined ? undefined : line[i+1]))) {
				i = start+1;
				let intt: number | null = null;
				while (i < end && isNumber(line[i])) i++;
				if (line[i] === '.' && isNumber(line[i+1])) {
					i++;
					while (i < end && isNumber(line[i])) i++;
				} else
					intt = parseInt(line.substring(start, i));

				const floatt = parseFloat(line.substring(start, i));
				tokens.push({ type: 'number', token: line.substring(start, i), intt: intt, floatt: floatt, continueId: isLetter(line[i]), start: start, end: i});
			} else if (line[start] === ' ' || line[start] === '\t') {
				i = start+1;
			} else {
				tokens.push({ type: 'punct', token: line.charAt(start), start: start, end: start+1});
				i = start+1;
			}
			start = i;
		}
		return tokens;
	}

	getVoiceToken(line: string, start: number, end: number): VoiceToken {
		// This finds the next token. A token is delimited by a space or an equal sign. If it starts with a quote, then the portion between the quotes is returned.
		let i = start;
		while (i < end && this.isWhiteSpace(line[i]) || line[i] === '=')
			i++;

		if (line[i] === '"') {
			const close = line.indexOf('"', i+1);
			if (close === -1 || close >= end)
				return {len: 1, err: "Missing close quote"};
			return {len: close-start+1, token: this.translateString(line.substring(i+1, close))};
		} else {
			let ii = i;
			while (ii < end && !this.isWhiteSpace(line[ii]) && line[ii] !== '=')
				ii++;
			return {len: ii-start+1, token: line.substring(i, ii)};
		}
	}

	translateString(str: string): string {
		const arr = str.split('\\');
		if (arr.length === 1) return str;
		let out: string | null = null;
		for (const s of arr) {
			if (out === null)
				out = s;
			else {
				let c = charMap[s.substring(0, 2)];
				if (c !== undefined)
					out += c + s.substring(2);
				else {
					c = charMap2[s.substring(0, 3)];
					if (c !== undefined)
						out += c + s.substring(3);
					else {
						c = charMap1[s.substring(0, 1)];
						if (c !== undefined)
							out += c + s.substring(1);
						else
							out += "\\" + s;
					}
				}
			}
		}
		return out as string; // arr has at least two parts
	}
	getNumber(line: string, index: number): { num: number; index: number } {
		let num = 0;
		while (index < line.length) {
			switch (line[index]) {
				case '0':num = num*10;index++;break;
				case '1':num = num*10+1;index++;break;
				case '2':num = num*10+2;index++;break;
				case '3':num = num*10+3;index++;break;
				case '4':num = num*10+4;index++;break;
				case '5':num = num*10+5;index++;break;
				case '6':num = num*10+6;index++;break;
				case '7':num = num*10+7;index++;break;
				case '8':num = num*10+8;index++;break;
				case '9':num = num*10+9;index++;break;
				default:
					return {num: num, index: index};
			}
		}
		return {num: num, index: index};
	}

	getFraction(line: string, index: number): { value: number; index: number } {
		let num = 1;
		let den = 1;
		if (line[index] !== '/') {
			const ret = this.getNumber(line, index);
			num = ret.num;
			index = ret.index;
		}
		if (line[index] === '/') {
			index++;
			if (line[index] === '/') {
				let div = 0.5;
				while (line[index++] === '/')
					div = div /2;
				return {value: num * div, index: index-1};
			} else {
				const iSave = index;
				const ret2 = this.getNumber(line, index);
				if (ret2.num === 0 && iSave === index)	// If we didn't use any characters, it is an implied 2
					ret2.num = 2;
				if (ret2.num !== 0)
					den = ret2.num;
				index = ret2.index;
			}
		}

		return {value: num/den, index: index};
	}

	theReverser(str: string): string {

    for (let i = 0; i < thePatterns.length; i++) {
		const thisPattern = thePatterns[i] as { match: RegExp; replace: string } // i is in range
		const match = str.match(thisPattern.match)
		if (match) {
			const theTitleNumber = getTitleNumber(str);
			if (theTitleNumber){
		
			  //console.log("theReverser The titlenumber:"+theTitleNumber); 
		
			  str = str.replace(theTitleNumber+".","");
			  str = str.trim();
			}
			const len = match[0].length
			let result = thisPattern.replace + str.substring(0, str.length - len);
		
			if (theTitleNumber){
			  result = theTitleNumber+". "+result;
			}
			
			return result;

		}
	}

    return str;

	}

	stripComment(str: string): string {
		const i = str.indexOf('%');
		if (i >= 0)
			return parseCommon.strip(str.substring(0, i));
		return parseCommon.strip(str);
	}

	getInt(str: string): ScannedNumber {
		// This parses the beginning of the string for a number and returns { value: num, digits: num }
		// If digits is 0, then the string didn't point to a number.
		const x = parseInt(str);
		if (isNaN(x))
			return {digits: 0};
		const s = "" + x;
		const i = str.indexOf(s);	// This is to account for leading spaces
		return {value: x, digits: i+s.length};
	}

	getFloat(str: string): ScannedNumber {
		// This parses the beginning of the string for a number and returns { value: num, digits: num }
		// If digits is 0, then the string didn't point to a number.
		const x = parseFloat(str);
		if (isNaN(x))
			return {digits: 0};
		const s = "" + x;
		const i = str.indexOf(s);	// This is to account for leading spaces
		return {value: x, digits: i+s.length};
	}

	getMeasurement(tokens: Token[]): Measurement {
		if (tokens.length === 0) return { used: 0 };
		let used = 1;
		let num = '';
		if (tokens[0]?.token === '-') {
			tokens.shift();
			if (tokens.length === 0) return { used: 0 };
			num = '-';
			used++;
		}
		else if (tokens[0]?.type !== 'number') return { used: 0 };
		num += shiftToken(tokens).token;
		if (tokens.length === 0) return { used: 1, value: parseInt(num) };
		let x = shiftToken(tokens);
		if (x.token === '.') {
			used++;
			if (tokens.length === 0) return { used: used, value: parseInt(num) };
			if (tokens.at(0)?.type === 'number') {
				x = shiftToken(tokens);
				num = num + '.' + x.token;
				used++;
				if (tokens.length === 0) return { used: used, value: parseFloat(num) };
			}
			x = shiftToken(tokens);
		}
		switch (x.token) {
			case 'pt': return { used: used+1, value: parseFloat(num) };
			case 'px': return { used: used+1, value: parseFloat(num) };
			case 'cm': return { used: used+1, value: parseFloat(num)/2.54*72 };
			case 'in': return { used: used+1, value: parseFloat(num)*72 };
			default: tokens.unshift(x); return { used: used, value: parseFloat(num) };
		}
	}
	getBrackettedSubstring(line: string, i: number, maxErrorChars: number, _matchChar?: string): [number, string, boolean] {
		// This extracts the sub string by looking at the first character and searching for that
		// character later in the line (or search for the optional _matchChar).
		// For instance, if the first character is a quote it will look for
		// the end quote. If the end of the line is reached, then only up to the default number
		// of characters are returned, so that a missing end quote won't eat up the entire line.
		// It returns the substring and the number of characters consumed.
		// The number of characters consumed is normally two more than the size of the substring,
		// but in the error case it might not be.
		const matchChar = _matchChar || line[i];
		let pos = i+1;
		let esc = false;
		while ((pos < line.length) && (esc || line[pos] !== matchChar)) {
			esc = line[pos] === '\\';
			++pos;
		}
		if (line[pos] === matchChar)
			return [pos-i+1,substInChord(line.substring(i+1, pos)), true];
		else	// we hit the end of line, so we'll just pick an arbitrary num of chars so the line doesn't disappear.
		{
			pos = i+maxErrorChars;
			if (pos > line.length-1)
				pos = line.length-1;
			return [pos-i+1, substInChord(line.substring(i+1, pos)), false];
		}
	}

	peekLine(): string | undefined {
		return this.lines[this.lineIndex]
	}

	nextLine(): string | null {
		if (this.lineIndex > 0) {
			this.multilineVars.iChar += (this.lines[this.lineIndex-1] as string).length + 1; // the line before the next one
		}
		if (this.lineIndex < this.lines.length) {
			const result = this.lines[this.lineIndex] as string // lineIndex is in range
			this.lineIndex++
			return result
		}
		return null
	}
}

export default Tokenizer;
