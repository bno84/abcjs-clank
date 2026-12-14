import parseCommon from './abc_common.ts';
import { peekToken, shiftToken } from './abc_tokenizer.ts';
import type Tokenizer from './abc_tokenizer.ts';
import type { NumberToken, Token } from './abc_tokenizer.ts';
import type { Tune } from '../data/abc_tune.ts';
import type { BracePosition, DrumMap, Font, FontName, HeaderFooter, MidiParams, PercMapEntry, RichText, RichTextPart } from '../data/model.ts';
import type { MultilineVars, ParseTuneBuilder, PositionChoice, PositionName, StaffInfo, VoiceInfo, Warn } from './parse-state.ts';

/** A font without its size, as a PostScript font name gives it. */
type FontStyle = Omit<Font, 'size' | 'box'>;

/** A font directive, or `setfont` for `%%setfont-n`. */
type FontCommand = FontName | 'setfont';

/** The directives that set a measurement in the tune's formatting. */
type MeasurementDirective = 'botmargin' | 'botspace' | 'composerspace' | 'indent' | 'leftmargin' | 'linesep' |
	'musicspace' | 'partsspace' | 'pageheight' | 'pagewidth' | 'rightmargin' | 'stafftopmargin' | 'staffsep' |
	'staffwidth' | 'subtitlespace' | 'sysstaffsep' | 'systemsep' | 'textspace' | 'titlespace' | 'topmargin' |
	'topspace' | 'vocalspace' | 'wordsspace';

/** A value, or the error message for a directive. */
type ValueOrError<T> = { value: T; error?: undefined } | { error: string; value?: undefined };

// The parser's state, from initialize.
let tokenizer: Tokenizer;
let warn: Warn;
let multilineVars: MultilineVars;
let tune: Tune;
let tuneBuilder: ParseTuneBuilder;
function initialize(tokenizer_: Tokenizer, warn_: Warn, multilineVars_: MultilineVars, tune_: Tune, tuneBuilder_: ParseTuneBuilder): void {
	tokenizer = tokenizer_;
	warn = warn_;
	multilineVars = multilineVars_;
	tune = tune_;
	tuneBuilder = tuneBuilder_;
	initializeFonts();
}

function initializeFonts(): void {
	multilineVars.annotationfont  = { face: "Helvetica", size: 12, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.gchordfont  = { face: "Helvetica", size: 12, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.historyfont  = { face: "\"Times New Roman\"", size: 16, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.infofont  = { face: "\"Times New Roman\"", size: 14, weight: "normal", style: "italic", decoration: "none" };
	multilineVars.measurefont  = { face: "\"Times New Roman\"", size: 14, weight: "normal", style: "italic", decoration: "none" };
	multilineVars.partsfont  = { face: "\"Times New Roman\"", size: 15, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.repeatfont  = { face: "\"Times New Roman\"", size: 13, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.textfont  = { face: "\"Times New Roman\"", size: 16, weight: "normal", style: "normal", decoration: "none" };
	multilineVars.tripletfont = {face: "Times", size: 11, weight: "normal", style: "italic", decoration: "none"};
	multilineVars.vocalfont  = { face: "\"Times New Roman\"", size: 13, weight: "bold", style: "normal", decoration: "none" };
	multilineVars.wordsfont  = { face: "\"Times New Roman\"", size: 16, weight: "normal", style: "normal", decoration: "none" };

	// These fonts are global for the entire tune.
	tune.formatting.composerfont  = { face: "\"Times New Roman\"", size: 14, weight: "normal", style: "italic", decoration: "none" };
	tune.formatting.subtitlefont  = { face: "\"Times New Roman\"", size: 16, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.tempofont  = { face: "\"Times New Roman\"", size: 15, weight: "bold", style: "normal", decoration: "none" };
	tune.formatting.titlefont  = { face: "\"Times New Roman\"", size: 20, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.footerfont  = { face: "\"Times New Roman\"", size: 12, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.headerfont  = { face: "\"Times New Roman\"", size: 12, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.voicefont  = { face: "\"Times New Roman\"", size: 13, weight: "bold", style: "normal", decoration: "none" };
	tune.formatting.tablabelfont  = { face: "\"Trebuchet MS\"", size: 16, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.tabnumberfont = { face: "\"Arial\"", size: 11, weight: "normal", style: "normal", decoration: "none" };
	tune.formatting.tabgracefont = { face: "\"Arial\"", size: 8, weight: "normal", style: "normal", decoration: "none" };

	// these are the default fonts for these element types. In the printer, these fonts might change as the tune progresses.
	tune.formatting.annotationfont  = multilineVars.annotationfont;
	tune.formatting.gchordfont  = multilineVars.gchordfont;
	tune.formatting.historyfont  = multilineVars.historyfont;
	tune.formatting.infofont  = multilineVars.infofont;
	tune.formatting.measurefont  = multilineVars.measurefont;
	tune.formatting.partsfont  = multilineVars.partsfont;
	tune.formatting.repeatfont  = multilineVars.repeatfont;
	tune.formatting.textfont  = multilineVars.textfont;
	tune.formatting.tripletfont  = multilineVars.tripletfont;
	tune.formatting.vocalfont  = multilineVars.vocalfont;
	tune.formatting.wordsfont  = multilineVars.wordsfont;
}

const fontTypeCanHaveBox: Partial<Record<FontCommand, true>> = { gchordfont: true, measurefont: true, partsfont: true, annotationfont: true, composerfont: true, historyfont: true, infofont: true, subtitlefont: true, textfont: true, titlefont: true, voicefont: true  };

function fontTranslation(fontFace: string): FontStyle | null {
	// This translates Postscript fonts for a web alternative.
	// Note that the postscript fonts contain italic and bold info in them, so what is returned is a hash.

	switch (fontFace) {
		case "Arial-Italic":
			return { face: "Arial", weight: "normal", style: "italic", decoration: "none" };
		case "Arial-Bold":
			return { face: "Arial", weight: "bold", style: "normal", decoration: "none" };
		case "Bookman-Demi":
			return { face: "Bookman,serif", weight: "bold", style: "normal", decoration: "none" };
		case "Bookman-DemiItalic":
			return { face: "Bookman,serif", weight: "bold", style: "italic", decoration: "none" };
		case "Bookman-Light":
			return { face: "Bookman,serif", weight: "normal", style: "normal", decoration: "none" };
		case "Bookman-LightItalic":
			return { face: "Bookman,serif", weight: "normal", style: "italic", decoration: "none" };
		case "Courier":
			return { face: "\"Courier New\"", weight: "normal", style: "normal", decoration: "none" };
		case "Courier-Oblique":
			return { face: "\"Courier New\"", weight: "normal", style: "italic", decoration: "none" };
		case "Courier-Bold":
			return { face: "\"Courier New\"", weight: "bold", style: "normal", decoration: "none" };
		case "Courier-BoldOblique":
			return { face: "\"Courier New\"", weight: "bold", style: "italic", decoration: "none" };
		case "AvantGarde-Book":
			return { face: "AvantGarde,Arial", weight: "normal", style: "normal", decoration: "none" };
		case "AvantGarde-BookOblique":
			return { face: "AvantGarde,Arial", weight: "normal", style: "italic", decoration: "none" };
		case "AvantGarde-Demi":
		case "Avant-Garde-Demi":
			return { face: "AvantGarde,Arial", weight: "bold", style: "normal", decoration: "none" };
		case "AvantGarde-DemiOblique":
			return { face: "AvantGarde,Arial", weight: "bold", style: "italic", decoration: "none" };
		case "Helvetica-Oblique":
			return { face: "Helvetica", weight: "normal", style: "italic", decoration: "none" };
		case "Helvetica-Bold":
			return { face: "Helvetica", weight: "bold", style: "normal", decoration: "none" };
		case "Helvetica-BoldOblique":
			return { face: "Helvetica", weight: "bold", style: "italic", decoration: "none" };
		case "Helvetica-Narrow":
			return { face: "\"Helvetica Narrow\",Helvetica", weight: "normal", style: "normal", decoration: "none" };
		case "Helvetica-Narrow-Oblique":
			return { face: "\"Helvetica Narrow\",Helvetica", weight: "normal", style: "italic", decoration: "none" };
		case "Helvetica-Narrow-Bold":
			return { face: "\"Helvetica Narrow\",Helvetica", weight: "bold", style: "normal", decoration: "none" };
		case "Helvetica-Narrow-BoldOblique":
			return { face: "\"Helvetica Narrow\",Helvetica", weight: "bold", style: "italic", decoration: "none" };
		case "Palatino-Roman":
			return { face: "Palatino", weight: "normal", style: "normal", decoration: "none" };
		case "Palatino-Italic":
			return { face: "Palatino", weight: "normal", style: "italic", decoration: "none" };
		case "Palatino-Bold":
			return { face: "Palatino", weight: "bold", style: "normal", decoration: "none" };
		case "Palatino-BoldItalic":
			return { face: "Palatino", weight: "bold", style: "italic", decoration: "none" };
		case "NewCenturySchlbk-Roman":
			return { face: "\"New Century\",serif", weight: "normal", style: "normal", decoration: "none" };
		case "NewCenturySchlbk-Italic":
			return { face: "\"New Century\",serif", weight: "normal", style: "italic", decoration: "none" };
		case "NewCenturySchlbk-Bold":
			return { face: "\"New Century\",serif", weight: "bold", style: "normal", decoration: "none" };
		case "NewCenturySchlbk-BoldItalic":
			return { face: "\"New Century\",serif", weight: "bold", style: "italic", decoration: "none" };
		case "Times":
		case "Times-Roman":
		case "Times-Narrow":
		case "Times-Courier":
		case "Times-New-Roman":
			return { face: "\"Times New Roman\"", weight: "normal", style: "normal", decoration: "none" };
		case "Times-Italic":
		case "Times-Italics":
			return { face: "\"Times New Roman\"", weight: "normal", style: "italic", decoration: "none" };
		case "Times-Bold":
			return { face: "\"Times New Roman\"", weight: "bold", style: "normal", decoration: "none" };
		case "Times-BoldItalic":
			return { face: "\"Times New Roman\"", weight: "bold", style: "italic", decoration: "none" };
		case "ZapfChancery-MediumItalic":
			return { face: "\"Zapf Chancery\",cursive,serif", weight: "normal", style: "normal", decoration: "none" };
		default:
			return null;
	}
}

function getFontParameter(tokens: Token[], currentSetting: Font | undefined, str: string, position: number, cmd: FontCommand): Font {
	// Every font parameter has the following format:
	// <face> <utf8> <size> <modifiers> <box>
	// Where:
	// face: either a standard web font name, or a postscript font, enumerated in fontTranslation. This could also be an * or be missing if the face shouldn't change.
	// utf8: This is optional, and specifies utf8. That's all that is supported so the field is just silently ignored.
	// size: The size, in pixels. This may be omitted if the size is not changing.
	// modifiers: zero or more of "bold", "italic", "underline"
	// box: Only applies to the measure numbers, gchords, and the parts. If present, then a box is drawn around the characters.
	// If face is present, then all the modifiers are cleared. If face is absent, then the modifiers are illegal.
	// The face can be a single word, a set of words separated by hyphens, or a quoted string.
	//
	// So, in practicality, there are three types of font definitions: a number only, an asterisk and a number only, or the full definition (with an optional size).
	function processNumberOnly(): Font {
		const size = parseInt(peekToken(tokens).token);
		tokens.shift();
		if (!currentSetting) {
			warn("Can't set just the size of the font since there is no default value.", str, position);
			return { face: "\"Times New Roman\"", weight: "normal", style: "normal", decoration: "none", size: size};
		}
		if (tokens.length === 0) {
			return { face: currentSetting.face, weight: currentSetting.weight, style: currentSetting.style, decoration: currentSetting.decoration, size: size};
		}
		if (tokens.length === 1 && peekToken(tokens).token === "box" && fontTypeCanHaveBox[cmd])
			return { face: currentSetting.face, weight: currentSetting.weight, style: currentSetting.style, decoration: currentSetting.decoration, size: size, box: true};
		warn("Extra parameters in font definition.", str, position);
		return { face: currentSetting.face, weight: currentSetting.weight, style: currentSetting.style, decoration: currentSetting.decoration, size: size};
	}

	// format 1: asterisk and number only
	// The callers pass at least one token. A lone `*` throws, as upstream does.
	if (peekToken(tokens).token === '*') {
		tokens.shift();
		if (peekToken(tokens).type === 'number')
			return processNumberOnly();
		else {
			warn("Expected font size number after *.", str, position);
		}
	}

	// format 2: number only
	if (peekToken(tokens).type === 'number') {
		return processNumberOnly();
	}

	// format 3: whole definition
	const faceWords: string[] = [];
	let size: string | undefined;
	let weight: Font['weight'] = "normal";
	let style: Font['style'] = "normal";
	let decoration: Font['decoration'] = "none";
	let box = false;
	let state: 'face' | 'size' | 'modifier' | 'finished' = 'face';
	let hyphenLast = false;
	while (tokens.length) {
		const currToken = shiftToken(tokens);
		const word = currToken.token.toLowerCase();
		switch (state) {
			case 'face':
				if (hyphenLast || (word !== 'utf' && currToken.type !== 'number' && word !== "bold" && word !== "italic" && word !== "underline" && word !== "box")) {
					// hyphenLast is only set when there is a word to add to.
					if (faceWords.length > 0 && currToken.token === '-') {
						hyphenLast = true;
						faceWords[faceWords.length-1] = (faceWords[faceWords.length-1] as string) + currToken.token;
					}
					else {
						if (hyphenLast) {
							hyphenLast = false;
							faceWords[faceWords.length-1] = (faceWords[faceWords.length-1] as string) + currToken.token;
						} else
							faceWords.push(currToken.token);
					}
				} else {
					if (currToken.type === 'number') {
						if (size) {
							warn("Font size specified twice in font definition.", str, position);
						} else {
							size = currToken.token;
						}
						state = 'modifier';
					} else if (word === "bold")
						weight = "bold";
					else if (word === "italic")
						style = "italic";
					else if (word === "underline")
						decoration = "underline";
					else if (word === "box") {
						if (fontTypeCanHaveBox[cmd])
							box = true;
						else
							warn("This font style doesn't support \"box\"", str, position);
						state = "finished";
					} else if (word === "utf") {
						tokens.shift(); // this gets rid of the "8" after "utf"
						state = "size";
					} else
						warn("Unknown parameter " + currToken.token + " in font definition.", str, position);
				}
				break;
			case "size":
				if (currToken.type === 'number') {
					if (size) {
						warn("Font size specified twice in font definition.", str, position);
					} else {
						size = currToken.token;
					}
				} else {
					warn("Expected font size in font definition.", str, position);
				}
				state = 'modifier';
				break;
			case "modifier":
				if (word === "bold")
					weight = "bold";
				else if (word === "italic")
					style = "italic";
				else if (word === "underline")
					decoration = "underline";
				else if (word === "box") {
					if (fontTypeCanHaveBox[cmd])
						box = true;
					else
						warn("This font style doesn't support \"box\"", str, position);
					state = "finished";
				} else
					warn("Unknown parameter " + currToken.token + " in font definition.", str, position);
				break;
			case "finished":
				warn("Extra characters found after \"box\" in font definition.", str, position);
				break;
		}
	}

	let fontSize: number;
	if (size === undefined) {
		if (!currentSetting) {
			warn("Must specify the size of the font since there is no default value.", str, position);
			fontSize = 12;
		} else
			fontSize = currentSetting.size;
	} else
		fontSize = parseFloat(size);

	let face = faceWords.join(' ');
	if (face === '') {
		if (!currentSetting) {
			warn("Must specify the name of the font since there is no default value.", str, position);
			face = "sans-serif";
		} else
			face = currentSetting.face;
	}
	const psFont = fontTranslation(face);
	if (psFont) {
		const font: Font = {
			face: psFont.face,
			weight: psFont.weight,
			style: psFont.style,
			decoration: psFont.decoration,
			size: fontSize };
		if (box)
			font.box = true;
		return font;
	}
	const font: Font = {
		face: face,
		weight: weight,
		style: style,
		decoration: decoration,
		size: fontSize };
	if (box)
		font.box = true;
	return font;
}

function getChangingFont(cmd: FontName, tokens: Token[], str: string): string | null {
	if (tokens.length === 0)
		return "Directive \"" + cmd + "\" requires a font as a parameter.";
	const font = getFontParameter(tokens, multilineVars[cmd], str, 0, cmd);
	multilineVars[cmd] = font;
	if (multilineVars.is_in_header) // If the font appears in the header, then it becomes the default font.
		tune.formatting[cmd] = font;
	return null;
}
function getGlobalFont(cmd: FontName, tokens: Token[], str: string): string | null {
	if (tokens.length === 0)
		return "Directive \"" + cmd + "\" requires a font as a parameter.";
	tune.formatting[cmd] = getFontParameter(tokens, tune.formatting[cmd], str, 0, cmd);
	return null;
}

// Returns an error message, which the callers ignore.
function setScale(cmd: string, tokens: Token[]): string | undefined {
	let scratch = "";
	tokens.forEach(function(tok) {
		scratch += tok.token;
	});
	const num = parseFloat(scratch);
	if (isNaN(num) || num === 0)
		return "Directive \"" + cmd + "\" requires a number as a parameter.";
	tune.formatting.scale = num;
	return undefined;
}
// starts at 35
const drumNames: string[] = [
	"acoustic-bass-drum",
	"bass-drum-1",
	"side-stick",
	"acoustic-snare",
	"hand-clap",
	"electric-snare",
	"low-floor-tom",
	"closed-hi-hat",
	"high-floor-tom",
	"pedal-hi-hat",
	"low-tom",
	"open-hi-hat",
	"low-mid-tom",
	"hi-mid-tom",
	"crash-cymbal-1",
	"high-tom",
	"ride-cymbal-1",
	"chinese-cymbal",
	"ride-bell",
	"tambourine",
	"splash-cymbal",
	"cowbell",
	"crash-cymbal-2",
	"vibraslap",
	"ride-cymbal-2",
	"hi-bongo",
	"low-bongo",
	"mute-hi-conga",
	"open-hi-conga",
	"low-conga",
	"high-timbale",
	"low-timbale",
	"high-agogo",
	"low-agogo",
	"cabasa",
	"maracas",
	"short-whistle",
	"long-whistle",
	"short-guiro",
	"long-guiro",
	"claves",
	"hi-wood-block",
	"low-wood-block",
	"mute-cuica",
	"open-cuica",
	"mute-triangle",
	"open-triangle",
];

function interpretPercMap(restOfString: string): { error: string; key?: undefined } | { key: string; value: PercMapEntry; error?: undefined } {
	const tokens = restOfString.split(/\s+/); // Allow multiple spaces.
	if (tokens.length !== 2 && tokens.length !== 3)
		return { error: 'Expected parameters "abc-note", "drum-sound", and optionally "note-head"'};
	// There are two or three tokens.
	const key = tokens[0] as string;
	const sound = tokens[1] as string;
	// The percussion sound can either be a MIDI number or a drum name. If it is not a number then check for a name.
	let pitch = parseInt(sound, 10);
	if ((isNaN(pitch) || pitch < 35 || pitch > 81) && sound) {
		pitch = drumNames.indexOf(sound.toLowerCase()) + 35;
	}
	if ((isNaN(pitch) || pitch < 35 || pitch > 81))
		return { error: 'Expected drum name, received "' + sound + '"' };
	const value: PercMapEntry = { sound: pitch };
	if (tokens[2] !== undefined)
		value.noteHead = tokens[2];
	return { key: key, value: value };
}

// getMeasurement gives a value exactly when it used tokens.
function getRequiredMeasurement(cmd: string, tokens: Token[]): number | { error: string } {
	const points = tokenizer.getMeasurement(tokens);
	if (points.value === undefined || tokens.length !== 0)
		return { error: "Directive \"" + cmd + "\" requires a measurement as a parameter."};
	return points.value;
}
function oneParameterMeasurement(cmd: MeasurementDirective, tokens: Token[]): string | null {
	const points = tokenizer.getMeasurement(tokens);
	if (points.value === undefined || tokens.length !== 0)
		return "Directive \"" + cmd + "\" requires a measurement as a parameter.";
	tune.formatting[cmd] = points.value;
	return null;
}

// Reads the one integer of a directive. A number with a decimal point gives
// null, which compares as 0.
function getIntParameter(cmd: string, tokens: Token[], min?: number, max?: number): ValueOrError<number | null> {
	const token = tokens[0];
	if (tokens.length !== 1 || token?.type !== 'number')
		return { error: "Directive \"" + cmd + "\" requires a number as a parameter." };
	const i = token.intt;
	if (min !== undefined && (i ?? 0) < min)
		return { error: "Directive \"" + cmd + "\" requires a number greater than or equal to " + min + " as a parameter." };
	if (max !== undefined && (i ?? 0) > max)
		return { error: "Directive \"" + cmd + "\" requires a number less than or equal to " + max + " as a parameter." };
	return { value: i };
}

function addMultilineVar(key: 'barsperstaff' | 'barNumbers', cmd: string, tokens: Token[]): string | null {
	const i = getIntParameter(cmd, tokens);
	if (i.error !== undefined) return i.error;
	multilineVars[key] = i.value;
	return null;
}

function addMultilineVarBool(key: 'printTempo' | 'partsBox' | 'freegchord', cmd: string, tokens: Token[]): string | null {
	const token = tokens[0];
	if (tokens.length === 1 && (token?.token === 'true' || token?.token === 'false')) {
		multilineVars[key] = token.token === 'true';
		return null;
	}
	const i = getIntParameter(cmd, tokens, 0, 1);
	if (i.error !== undefined) return i.error;
	multilineVars[key] = (i.value === 1);
	return null;
}

function addMultilineVarOneParamChoice(key: PositionName, cmd: string, tokens: Token[], choices: readonly PositionChoice[]): string | null {
	if (tokens.length !== 1)
		return "Directive \"" + cmd + "\" requires one of [ " + choices.join(", ") + " ] as a parameter.";
	const choice = peekToken(tokens).token;
	const found = choices.find(function(c) { return c === choice; });
	if (found === undefined)
		return "Directive \"" + cmd + "\" requires one of [ " + choices.join(", ") + " ] as a parameter.";
	multilineVars[key] = found;
	return null;
}

const midiCmdParam0: string[] = [
	"nobarlines",
	"barlines",
	"beataccents",
	"nobeataccents",
	"droneon",
	"droneoff",
	"drumon",
	"drumoff",
	"fermatafixed",
	"fermataproportional",
	"gchordon",
	"gchordoff",
	"controlcombo",
	"temperamentnormal",
	"noportamento"
];
const midiCmdParam1String: string[] = [
	"gchord",
	"ptstress",
	"beatstring"
];
const midiCmdParam1Integer: string[] = [
	"bassvol",
	"chordvol",
	"c",
	"channel",
	"beatmod",
	"deltaloudness",
	"drumbars",
	"gracedivider",
	"makechordchannels",
	"randomchordattack",
	"chordattack",
	"stressmodel",
	"transpose",
	"rtranspose",
	"vol",
	"volinc",
	"gchordbars"	
];
const midiCmdParam1Integer1OptionalInteger: string[] = [
	"program"
];
const midiCmdParam2Integer: string[] = [
	"ratio",
	"snt",
	"bendvelocity",
	"pitchbend",
	"control",
	"temperamentlinear"
];
const midiCmdParam4Integer: string[] = [
	"beat"
];
const midiCmdParam5Integer: string[] = [
	"drone"
];
const midiCmdParam1String1Integer: string[] = [
	"portamento"
];
const midiCmdParamFraction: string[] = [
	"expand",
	"grace",
	"trim"
];
const midiCmdParam1StringVariableIntegers: string[] = [
	"drum",
	"chordname"
];
const midiCmdParam1Integer1OptionalString: string[] = [
	"bassprog", "chordprog"
];


// Whether all the tokens are numbers.
function allNumbers(tokens: Token[]): tokens is NumberToken[] {
	return tokens.every(function(t) { return t.type === "number"; });
}

function parseMidiCommand(midi: Token[], tune: Tune, restOfString: string): void {
	const midi_cmd = shiftToken(midi).token;
	const midi_params: MidiParams = [];
	let drummap: DrumMap | undefined;
	const [m0, m1, m2] = midi;
	if (midiCmdParam0.indexOf(midi_cmd) >= 0) {
		// NO PARAMETERS
		if (midi.length !== 0)
			warn("Unexpected parameter in MIDI " + midi_cmd, restOfString, 0);
	} else if (midiCmdParam1String.indexOf(midi_cmd) >= 0) {
		// ONE STRING PARAMETER
		if (midi.length !== 1 || m0 === undefined)
			warn("Expected one parameter in MIDI " + midi_cmd, restOfString, 0);
		else
			midi_params.push(m0.token);
	} else if (midiCmdParam1Integer.indexOf(midi_cmd) >= 0) {
		// ONE INT PARAMETER
		if (midi.length !== 1)
			warn("Expected one parameter in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "number")
			warn("Expected one integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else
			midi_params.push(m0.intt);
	} else if (midiCmdParam1Integer1OptionalInteger.indexOf(midi_cmd) >= 0) {
		// ONE INT PARAMETER, ONE OPTIONAL PARAMETER
		if (midi.length !== 1 && midi.length !== 2)
			warn("Expected one or two parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "number")
			warn("Expected integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else if (m1 !== undefined && m1.type !== "number")
			warn("Expected integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi_params.push(m0.intt);
			if (m1 !== undefined)
				midi_params.push(m1.intt);
		}
	} else if (midiCmdParam2Integer.indexOf(midi_cmd) >= 0) {
		// TWO INT PARAMETERS
		if (midi.length !== 2)
			warn("Expected two parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (!allNumbers(midi))
			warn("Expected two integer parameters in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi.forEach(function(t) { midi_params.push(t.intt); });
		}
	} else if (midiCmdParam1String1Integer.indexOf(midi_cmd) >= 0) {
		// ONE STRING PARAMETER, ONE INT PARAMETER
		if (midi.length !== 2)
			warn("Expected two parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "alpha" || m1?.type !== "number")
			warn("Expected one string and one integer parameters in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi_params.push(m0.token);
			midi_params.push(m1.intt);
		}
	} else if (midi_cmd === 'drummap') {
		// BUILD AN OBJECT OF ABC NOTE => MIDI NOTE
		if (midi.length === 2 && m0?.type === 'alpha' && m1?.type === 'number') {
			if (!tune.formatting.midi) tune.formatting.midi = {};
			if (!tune.formatting.midi.drummap) tune.formatting.midi.drummap = {};
			tune.formatting.midi.drummap[m0.token] = m1.intt;
			drummap = tune.formatting.midi.drummap;
		} else if (midi.length === 3 && m0?.type === 'punct' && m1?.type === 'alpha' && m2?.type === 'number') {
			if (!tune.formatting.midi) tune.formatting.midi = {};
			if (!tune.formatting.midi.drummap) tune.formatting.midi.drummap = {};
			tune.formatting.midi.drummap[m0.token+m1.token] = m2.intt;
			drummap = tune.formatting.midi.drummap;
		} else {
			warn("Expected one note name and one integer parameter in MIDI " + midi_cmd, restOfString, 0);
		}
	} else if (midiCmdParamFraction.indexOf(midi_cmd) >= 0) {
		// ONE FRACTION PARAMETER
		if (midi.length !== 3)
			warn("Expected fraction parameter in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "number" || m1?.token !== "/" || m2?.type !== "number")
			warn("Expected fraction parameter in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi_params.push(m0.intt);
			midi_params.push(m2.intt);
		}
	} else if (midiCmdParam4Integer.indexOf(midi_cmd) >= 0) {
		// FOUR INT PARAMETERS
		if (midi.length !== 4)
			warn("Expected four parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (!allNumbers(midi))
			warn("Expected four integer parameters in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi.forEach(function(t) { midi_params.push(t.intt); });
		}
	} else if (midiCmdParam5Integer.indexOf(midi_cmd) >= 0) {
		// FIVE INT PARAMETERS
		if (midi.length !== 5)
			warn("Expected five parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (!allNumbers(midi))
			warn("Expected five integer parameters in MIDI " + midi_cmd, restOfString, 0);
		else {
			midi.forEach(function(t) { midi_params.push(t.intt); });
		}
	} else if (midiCmdParam1StringVariableIntegers.indexOf(midi_cmd) >= 0) {
		// ONE STRING, VARIABLE INT PARAMETERS
		if (midi.length < 2)
			warn("Expected string parameter and at least one integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "alpha")
			warn("Expected string parameter and at least one integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else {
			let p = shiftToken(midi);
			midi_params.push(p.token);
			while (midi.length > 0) {
				p = shiftToken(midi);
				if (p.type !== "number")
					warn("Expected integer parameter in MIDI " + midi_cmd, restOfString, 0);
				// A token that is not a number has no intt: upstream adds undefined after the warning.
				midi_params.push((p as NumberToken).intt);
			}
		}
	}
    else if (midiCmdParam1Integer1OptionalString.indexOf(midi_cmd) >= 0){

      // ONE INT PARAMETER, ONE OPTIONAL string
    	if (midi.length !== 1 && midi.length !== 2) 
			warn("Expected one or two parameters in MIDI " + midi_cmd, restOfString, 0);
		else if (m0?.type !== "number") 
			warn("Expected integer parameter in MIDI " + midi_cmd, restOfString, 0);
		else if (m1 !== undefined && m1.type !== "alpha") 
			warn("Expected alpha parameter in MIDI " + midi_cmd, restOfString, 0);
		else {
        	midi_params.push(m0.intt);

        // Currently only bassprog and chordprog with optional octave shifts use this path
        if (m1 !== undefined){
          const cmd = m1.token;
          if (cmd.indexOf("octave=") != -1){
            let octave = parseInt(cmd.replace("octave=",""));
            if (!isNaN(octave)){
              // Limit range from -1 to 3 octaves
              if (octave < -1){
				warn("Expected octave= in MIDI " + midi_cmd + ' to be >= -1 (recv:'+octave+')');
                octave = -1;
              }
              if (octave > 3){
				warn("Expected octave= in MIDI " + midi_cmd + ' to be <= 3 (recv:'+octave+')');
                octave = 3;
              }
              midi_params.push(octave);
            } else
            warn("Expected octave value in MIDI" + midi_cmd);
          }
          else{
            warn("Expected octave= in MIDI" + midi_cmd);
          }
        }
      }
    }

	const params = drummap ?? midi_params;
	if (tuneBuilder.hasBeginMusic())
		tuneBuilder.appendElement('midi', -1, -1, { cmd: midi_cmd, params: params });
	else {
		if (tune.formatting.midi === undefined)
			tune.formatting.midi = {};
		tune.formatting.midi[midi_cmd] = params;
	}
}

/**
 * Splits text at the font changes of `%%setfont`: `$1` to `$9` change to
 * that font, `$0` back to the normal font, and `$$` is a dollar sign.
 * Without `%%setfont` or font changes, the text stays a string.
 */
function parseFontChangeLine(textstr: string): RichText {
	// We don't want to match two dollar signs, so change those temporarily
	textstr = textstr.replace(/\$\$/g,"\x03")
	const textParts = textstr.split('$');
	const setfont = multilineVars.setfont;
	if (textParts.length > 1 && setfont) {
		const textarr: RichTextPart[] = [ ];
		if (textParts[0] !== '') // did the original string start with `$`?
			textarr.push({ text: textParts[0] as string })
		for (const textPart of textParts.slice(1)) {
			if (textPart.charAt(0) === '0')
				textarr.push({ text: textPart.substring(1).replaceAll("\x03", "$$") });
			else {
				const whichFont = parseInt(textPart.charAt(0),10)
				const font = setfont[whichFont];
				if (font)
					textarr.push({font: font, text: textPart.substring(1).replaceAll("\x03", "$$") });
				else
					// Text that starts with a `$` and a font that is not set has no part before it: upstream throws.
					(textarr[textarr.length-1] as RichTextPart).text += '$' + textPart.replaceAll("\x03", "$$");
			}				
		}
		return textarr;
	}
	return textstr.replaceAll("\x03", "$$");
}

const positionChoices: readonly PositionChoice[] = [ 'auto', 'above', 'below', 'hidden' ];
/**
 * Parses a `%%` directive or an `I:` field, without the `%%` or `I:`.
 * Returns an error message, or null.
 */
function addDirective(str: string): string | null {
	const tokens = tokenizer.tokenize(str, 0, str.length);	// 3 or more % in a row, or just spaces after %% is just a comment
	const first = tokens[0];
	if (tokens.length === 0 || first?.type !== 'alpha') return null;
	let restOfString = str.substring(str.indexOf(first.token)+first.token.length);
	restOfString = tokenizer.stripComment(restOfString);
	const cmd = shiftToken(tokens).token.toLowerCase();
	let scratch: string | null;
	let line: string | null;
	switch (cmd)
	{
		// The following directives were added to abc_parser_lint, but haven't been implemented here.
		// Most of them are direct translations from the directives that will be parsed in. See abcm2ps's format.txt for info on each of these.
		//					alignbars: { type: "number", optional: true },
		//					aligncomposer: { type: "string", Enum: [ 'left', 'center','right' ], optional: true },
		//					bstemdown: { type: "boolean", optional: true },
		//					continueall: { type: "boolean", optional: true },
		//					dynalign: { type: "boolean", optional: true },
		//					exprabove: { type: "boolean", optional: true },
		//					exprbelow: { type: "boolean", optional: true },
		//					gchordbox: { type: "boolean", optional: true },
		//					gracespacebefore: { type: "number", optional: true },
		//					gracespaceinside: { type: "number", optional: true },
		//					gracespaceafter: { type: "number", optional: true },
		//					infospace: { type: "number", optional: true },
		//					lineskipfac: { type: "number", optional: true },
		//					maxshrink: { type: "number", optional: true },
		//					maxstaffsep: { type: "number", optional: true },
		//					maxsysstaffsep: { type: "number", optional: true },
		//					notespacingfactor: { type: "number", optional: true },
		//					parskipfac: { type: "number", optional: true },
		//					slurheight: { type: "number", optional: true },
		//					splittune: { type: "boolean", optional: true },
		//					squarebreve: { type: "boolean", optional: true },
		//					stemheight: { type: "number", optional: true },
		//					straightflags: { type: "boolean", optional: true },
		//					stretchstaff: { type: "boolean", optional: true },
		//					titleformat: { type: "string", optional: true },
		case "bagpipes":tune.formatting.bagpipes = true;break;
		case "flatbeams":tune.formatting.flatbeams = true;break;
		case "jazzchords":tune.formatting.jazzchords = true;break;
		case "accentAbove":tune.formatting.accentAbove = true;break;
		case "germanAlphabet":tune.formatting.germanAlphabet = true;break;
		case "landscape":multilineVars.landscape = true;break;
		case "papersize":multilineVars.papersize = restOfString;break;
		case "graceslurs": {
			if (tokens.length !== 1)
				return "Directive graceslurs requires one parameter: 0 or 1";
			const value = peekToken(tokens).token;
			if (value === '0' || value === 'false')
				tune.formatting.graceSlurs = false;
			else if (value === '1' || value === 'true')
				tune.formatting.graceSlurs = true;
			else
				return "Directive graceslurs requires one parameter: 0 or 1 (received " + value + ')';
			break;
		}
		case "lineThickness": {
			const lt = parseStretchLast(tokens);
			if (lt.value !== undefined)
				tune.formatting.lineThickness = lt.value;
			if (lt.error !== undefined)
				return lt.error;
			break;
		}
		case "stretchlast": {
			const sl = parseStretchLast(tokens);
			if (sl.value !== undefined)
				tune.formatting.stretchlast = sl.value;
			if (sl.error !== undefined)
				return sl.error;
			break;
		}
		case "titlecaps":multilineVars.titlecaps = true;break;
		case "titleleft":tune.formatting.titleleft = true;break;
		case "measurebox":tune.formatting.measurebox = true;break;

		case "vocal": return addMultilineVarOneParamChoice("vocalPosition", cmd, tokens, positionChoices);
		case "dynamic": return addMultilineVarOneParamChoice("dynamicPosition", cmd, tokens, positionChoices);
		case "gchord": return addMultilineVarOneParamChoice("chordPosition", cmd, tokens, positionChoices);
		case "ornament": return addMultilineVarOneParamChoice("ornamentPosition", cmd, tokens, positionChoices);
		case "volume": return addMultilineVarOneParamChoice("volumePosition", cmd, tokens, positionChoices);

		case "botmargin":
		case "botspace":
		case "composerspace":
		case "indent":
		case "leftmargin":
		case "linesep":
		case "musicspace":
		case "partsspace":
		case "pageheight":
		case "pagewidth":
		case "rightmargin":
		case "stafftopmargin":
		case "staffsep":
		case "staffwidth":
		case "subtitlespace":
		case "sysstaffsep":
		case "systemsep":
		case "textspace":
		case "titlespace":
		case "topmargin":
		case "topspace":
		case "vocalspace":
		case "wordsspace":
			return oneParameterMeasurement(cmd, tokens);
		case "voicescale": {
			const voiceScale = tokens[0];
			if (tokens.length !== 1 || voiceScale?.type !== 'number')
				return "voicescale requires one float as a parameter";
			if (multilineVars.currentVoice) {
				multilineVars.currentVoice.scale = voiceScale.floatt;
				tuneBuilder.changeVoiceScale(multilineVars.currentVoice.scale);
			}
			return null;
		}
		case "voicecolor": {
			if (tokens.length !== 1) // this could either be of type alpha or quote, but it's ok if it is a number
				return "voicecolor requires one string as a parameter";
			const voiceColor = peekToken(tokens);
			if (multilineVars.currentVoice) {
				multilineVars.currentVoice.color = voiceColor.token;
				tuneBuilder.changeVoiceColor(multilineVars.currentVoice.color);
			}
			return null;
		}
		case "vskip": {
			// Upstream rounds the error object to NaN, which has no error
			// to return: a value that is not a measurement gives no warning,
			// and the NaN space is never added.
			const measurement = getRequiredMeasurement(cmd, tokens);
			const vskip = Math.round(typeof measurement === 'number' ? measurement : NaN);
			tuneBuilder.addSpacing(vskip);
			return null;
		}
		case "scale":
			setScale(cmd, tokens);
			break;
		case "sep": {
			if (tokens.length === 0)
				tuneBuilder.addSeparator(14,14,85, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+5}); // If no parameters are given, then there is a default size.
			else {
				// getMeasurement gives a value exactly when it used tokens.
				let points = tokenizer.getMeasurement(tokens);
				if (points.value === undefined)
					return "Directive \"" + cmd + "\" requires 3 numbers: space above, space below, length of line";
				const spaceAbove = points.value;

				points = tokenizer.getMeasurement(tokens);
				if (points.value === undefined)
					return "Directive \"" + cmd + "\" requires 3 numbers: space above, space below, length of line";
				const spaceBelow = points.value;

				points = tokenizer.getMeasurement(tokens);
				if (points.value === undefined || tokens.length !== 0)
					return "Directive \"" + cmd + "\" requires 3 numbers: space above, space below, length of line";
				const lenLine = points.value;
				tuneBuilder.addSeparator(spaceAbove, spaceBelow, lenLine, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+restOfString.length});
			}
			break;
		}
		case "barsperstaff":
			scratch = addMultilineVar('barsperstaff', cmd, tokens);
			if (scratch !== null) return scratch;
			break;
		case "staffnonote": {
			// The sense of the boolean is opposite here. "0" means true.
			if (tokens.length !== 1)
				return "Directive staffnonote requires one parameter: 0 or 1";
			const value = peekToken(tokens).token;
			if (value === '0')
				multilineVars.staffnonote = true;
			else if (value === '1')
				multilineVars.staffnonote = false;
			else
				return "Directive staffnonote requires one parameter: 0 or 1 (received " + value + ')';
			break;
		}
		case "printtempo":
			scratch = addMultilineVarBool('printTempo', cmd, tokens);
			if (scratch !== null) return scratch;
			break;
		case "partsbox":
			scratch = addMultilineVarBool('partsBox', cmd, tokens);
			if (scratch !== null) return scratch;
			multilineVars.partsfont.box = multilineVars.partsBox;
			break;
		case "freegchord":
			scratch = addMultilineVarBool('freegchord', cmd, tokens);
			if (scratch !== null) return scratch;
			break;
		case "measurenb":
		case "barnumbers":
			scratch = addMultilineVar('barNumbers', cmd, tokens);
			if (scratch !== null) return scratch;
			break;
		case "setbarnb": {
			const barNumber = tokens[0];
			if (tokens.length !== 1 || barNumber?.type !== 'number') {
				return 'Directive setbarnb requires a number as a parameter.';
			}
			// Null for a number with a decimal point, which upstream passes on.
			multilineVars.currBarNumber = tuneBuilder.setBarNumberImmediate(barNumber.intt as number);
			break;
		}
		case "keywarn": {
			const keywarn = tokens[0];
			if (tokens.length !== 1 || keywarn?.type !== 'number' || (keywarn.intt !== 1 && keywarn.intt !== 0)) {
				return 'Directive ' + cmd + ' requires 0 or 1 as a parameter.';
			}
			multilineVars[cmd] = keywarn.intt === 1
			break;
		}
		case "begintext": {
			let textBlock = '';
			line = tokenizer.nextLine();
			while(line && line.indexOf('%%endtext') !== 0) {
	          // MAE 9 May 2025 - for text blocks with just white space
	          if (parseCommon.startsWith(line, "%%")){

	            let theLine = line.substring(2);
	            theLine = theLine.trim() + "\n";
	            textBlock += theLine;

	          }
	          else{
	            textBlock += line.trim() + "\n";
	          }
				line = tokenizer.nextLine();
			}
			tuneBuilder.addText(textBlock, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+textBlock.length+7});
			break;
		}
		case "continueall":
			multilineVars.continueall = true;
			break;
		case "beginps":
			line = tokenizer.nextLine();
			// The loop does not read `line` again: upstream never ends it
			// when the line after %%beginps is not %%endps.
			while(line && line.indexOf('%%endps') !== 0) {
				tokenizer.nextLine();
			}
			warn("Postscript ignored", str, 0);
			break;
		case "deco":
			if (restOfString.length > 0)
				multilineVars.ignoredDecorations.push(restOfString.substring(0, restOfString.indexOf(' ')));
			warn("Decoration redefinition ignored", str, 0);
			break;
		case "text": {
			const textstr = tokenizer.translateString(restOfString);
			tuneBuilder.addText(parseFontChangeLine(textstr), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+restOfString.length+7});
			break;
		}
		case "center": {
			const centerstr = tokenizer.translateString(restOfString);
			tuneBuilder.addCentered(parseFontChangeLine(centerstr));
			break;
		}
		case "font":
			// don't need to do anything for this; it is a useless directive
			break;
		case "setfont": {
			const sfTokens = tokenizer.tokenize(restOfString, 0, restOfString.length);
//				var sfDone = false;
			if (sfTokens.length >= 4) {
				const [sfDash, sfNumber] = sfTokens;
				if (sfDash?.token === '-' && sfNumber?.type === 'number') {
					const sfNum = parseInt(sfNumber.token);
					if (sfNum >= 1 && sfNum <= 9) {
						if (!multilineVars.setfont)
							multilineVars.setfont = [];
						sfTokens.shift();
						sfTokens.shift();
						multilineVars.setfont[sfNum] = getFontParameter(sfTokens, multilineVars.setfont[sfNum], str, 0, 'setfont');
//							var sfSize = sfTokens.pop();
//							if (sfSize.type === 'number') {
//								sfSize = parseInt(sfSize.token);
//								var sfFontName = '';
//								for (var sfi = 2; sfi < sfTokens.length; sfi++)
//									sfFontName += sfTokens[sfi].token;
//								multilineVars.setfont[sfNum] = { face: sfFontName, size: sfSize };
//								sfDone = true;
//							}
					}
				}
			}
//				if (!sfDone)
//					return "Bad parameters: " + cmd;
			break;
		}
		case "gchordfont":
		case "partsfont":
		case "tripletfont":
		case "vocalfont":
		case "textfont":
		case "annotationfont":
		case "historyfont":
		case "infofont":
		case "measurefont":
		case "repeatfont":
		case "wordsfont":
			return getChangingFont(cmd, tokens, str);
		case "composerfont":
		case "subtitlefont":
		case "tempofont":
		case "titlefont":
		case "voicefont":
		case "footerfont":
		case "headerfont":
			return getGlobalFont(cmd, tokens, str);
		case "barlabelfont":
		case "barnumberfont":
		case "barnumfont":
			return getChangingFont("measurefont", tokens, str);
		case "staves":
		case "score": {
			multilineVars.score_is_present = true;
			const addVoice = function(id: string, newStaff: boolean, bracket: BracePosition | undefined, brace: BracePosition | undefined, continueBar: boolean) {
				if (newStaff || multilineVars.staves.length === 0) {
					multilineVars.staves.push({index: multilineVars.staves.length, numVoices: 0});
				}
				const staff = parseCommon.last(multilineVars.staves) as StaffInfo; // there is one now
				if (bracket !== undefined && staff.bracket === undefined) staff.bracket = bracket;
				if (brace !== undefined && staff.brace === undefined) staff.brace = brace;
				if (continueBar) staff.connectBarLines = 'end';
				if (multilineVars.voices[id] === undefined) {
					// A staff that a V: line made after an earlier %%score has no count.
					multilineVars.voices[id] = {staffNum: staff.index, index: staff.numVoices as number};
					staff.numVoices = (staff.numVoices as number) + 1;
				}
			};

			let openParen = false;
			let openBracket = false;
			let openBrace = false;
			let justOpenParen = false;
			let justOpenBracket = false;
			let justOpenBrace = false;
			let continueBar = false;
			let lastVoice: VoiceInfo | undefined;
			// The staff of a voice: the voices of %%score get one when they are added.
			const staffOf = function(voice: VoiceInfo, offset: number): StaffInfo {
				return multilineVars.staves[(voice.staffNum as number) + offset] as StaffInfo;
			};
			const addContinueBar = function() {
				continueBar = true;
				if (lastVoice) {
					let ty: BracePosition = 'start';
					if ((lastVoice.staffNum as number) > 0) {
						if (staffOf(lastVoice, -1).connectBarLines === 'start' ||
							staffOf(lastVoice, -1).connectBarLines === 'continue')
							ty = 'continue';
					}
					staffOf(lastVoice, 0).connectBarLines = ty;
				}
			};
			while (tokens.length) {
				let t = shiftToken(tokens);
				switch (t.token) {
					case '(':
						if (openParen) warn("Can't nest parenthesis in %%score", str, t.start);
						else {openParen = true;justOpenParen = true;}
						break;
					case ')':
						if (!openParen || justOpenParen) warn("Unexpected close parenthesis in %%score", str, t.start);
						else openParen = false;
						break;
					case '[':
						if (openBracket) warn("Can't nest brackets in %%score", str, t.start);
						else {openBracket = true;justOpenBracket = true;}
						break;
					case ']':
						if (!openBracket || justOpenBracket) warn("Unexpected close bracket in %%score", str, t.start);
						// A voice came after the open bracket, so there is a last voice.
						else {openBracket = false;staffOf(lastVoice as VoiceInfo, 0).bracket = 'end';}
						break;
					case '{':
						if (openBrace ) warn("Can't nest braces in %%score", str, t.start);
						else {openBrace = true;justOpenBrace = true;}
						break;
					case '}':
						if (!openBrace || justOpenBrace) warn("Unexpected close brace in %%score", str, t.start);
						else {openBrace = false;staffOf(lastVoice as VoiceInfo, 0).brace = 'end';}
						break;
					case '|':
						addContinueBar();
						break;
					default: {
						let vc = "";
						while (t.type === 'alpha' || t.type === 'number') {
							vc += t.token;
							if (t.continueId)
								t = shiftToken(tokens); // a number follows
							else
								break;
						}
						const newStaff = !openParen || justOpenParen;
						const bracket = justOpenBracket ? 'start' : openBracket ? 'continue' : undefined;
						const brace = justOpenBrace ? 'start' : openBrace ? 'continue' : undefined;
						addVoice(vc, newStaff, bracket, brace, continueBar);
						justOpenParen = false;
						justOpenBracket = false;
						justOpenBrace = false;
						continueBar = false;
						lastVoice = multilineVars.voices[vc];
						if (cmd === 'staves')
							addContinueBar();
						break;
					}
				}
			}
			break;
		}

		case "maxstaves": {
			// getInt gives a value exactly when it found digits.
			const nStaves = tokenizer.getInt(restOfString)
			if (nStaves.value === undefined)
				warn("Expected number of staves in maxstaves")
			else{
				if (nStaves.value > 0){
					tune.formatting.maxStaves = nStaves.value;
				}
			}
			break;
		}

		case "newpage": {
			const pgNum = tokenizer.getInt(restOfString);
			tuneBuilder.addNewPage(pgNum.value === undefined ? -1 : pgNum.value);
			break;
		}

		case "abc": {
			const arr = restOfString.split(' ');
			const subCmd = arr[0] as string; // split gives at least one part
			switch (subCmd) {
				case "-copyright":
				case "-creator":
				case "-edited-by":
				case "-version":
				case "-charset": {
					arr.shift();
					tuneBuilder.addMetaText(`${cmd}${subCmd}` as const, arr.join(' '), { startChar: multilineVars.iChar, endChar: multilineVars.iChar+restOfString.length+5});
					break;
				}
				default:
					return "Unknown directive: " + cmd+subCmd;
			}
			break;
		}
		case "header":
		case "footer": {
			const meat = tokenizer.getMeat(restOfString, 0, restOfString.length);
			let footerStr = restOfString.substring(meat.start, meat.end);
			if (footerStr[0] === '"' && footerStr[footerStr.length-1] === '"' )
				footerStr = footerStr.substring(1, footerStr.length-1);
			const footerArr = footerStr.split('\t');
			// Each branch only reads the parts that split gave.
			const [part0 = "", part1 = "", part2 = ""] = footerArr;
			let footer: HeaderFooter;
			if (footerArr.length === 1)
				footer = { left: "", center: part0, right: "" };
			else if (footerArr.length === 2)
				footer = { left: part0, center: part1, right: "" };
			else
				footer = { left: part0, center: part1, right: part2 };
			if (footerArr.length > 3)
				warn("Too many tabs in " + cmd + ": " + footerArr.length + " found.", restOfString, 0);

			tuneBuilder.addMetaTextObj(cmd, footer, { startChar: multilineVars.iChar, endChar: multilineVars.iChar+str.length});
			break;
		}

		case "midi": {
			const midi = tokenizer.tokenize(restOfString, 0, restOfString.length, true);
			if (midi.length > 0 && midi[0]?.token === '=')
				midi.shift();
			if (midi.length === 0)
				warn("Expected midi command", restOfString, 0);
			else
				parseMidiCommand(midi, tune, restOfString);
			break;
		}
		case "percmap": {
			const percmap = interpretPercMap(restOfString);
			if (percmap.error !== undefined)
				warn(percmap.error, str, 8);
			else {
				if (!tune.formatting.percmap)
					tune.formatting.percmap = {};
				tune.formatting.percmap[percmap.key] = percmap.value;
			}
			break;
		}

		case "visualtranspose": {
			const halfSteps = tokenizer.getInt(restOfString)
			if (halfSteps.value === undefined)
				warn("Expected number of half steps in visualTranspose")
			else
				multilineVars.globalTranspose = halfSteps.value
			break;
		}

		case "map":
		case "playtempo":
		case "auquality":
		case "continuous":
		case "nobarcheck":
			// TODO-PER: Actually handle the parameters of these
			tune.formatting[cmd] = restOfString;
			break;
		default:
			return "Unknown directive: " + cmd;
	}
	return null;
}
/**
 * Applies the `format` option: settings by directive name. Returns the
 * error of a bad `stretchlast`, which also skips the settings after it.
 */
function globalFormatting(formatHash: Record<string, unknown>): string | undefined {
	for (const cmd in formatHash) {
		if (Object.hasOwn(formatHash, cmd)) {
			// eslint-disable-next-line @typescript-eslint/restrict-plus-operands -- any value is turned into a string, as upstream does
			const value = ''+formatHash[cmd];
			const tokens = tokenizer.tokenize(value, 0, value.length);
			let scratch: string | null;
			switch (cmd) {
				case "titlefont":
				case "gchordfont":
				case "composerfont":
				case "footerfont":
				case "headerfont":
				case "historyfont":
				case "infofont":
				case "measurefont":
				case "partsfont":
				case "repeatfont":
				case "subtitlefont":
				case "tempofont":
				case "textfont":
				case "voicefont":
				case "tripletfont":
				case "vocalfont":
				case "wordsfont":
				case "annotationfont":
				case "tablabelfont":
				case "tabnumberfont":
				case "tabgracefont":
					getChangingFont(cmd, tokens, value);
					break;
				case "scale":
					setScale(cmd, tokens);
					break;
				case "partsbox":
					scratch = addMultilineVarBool('partsBox', cmd, tokens);
					if (scratch !== null) warn(scratch);
					multilineVars.partsfont.box = multilineVars.partsBox;
					break;
				case "freegchord":
					scratch = addMultilineVarBool('freegchord', cmd, tokens);
					if (scratch !== null) warn(scratch);
					break;
				// After the warning, upstream still reads the first token: a
				// token that is not a number gives undefined, and no token
				// throws.
				case "fontboxpadding":
					if (tokens.length !== 1 || tokens[0]?.type !== 'number')
						warn("Directive \"" + cmd + "\" requires a number as a parameter.");
					tune.formatting.fontboxpadding = (tokens[0] as Partial<NumberToken>).floatt;
					break;
				case "stafftopmargin":
					if (tokens.length !== 1 || tokens[0]?.type !== 'number')
						warn("Directive \"" + cmd + "\" requires a number as a parameter.");
					tune.formatting.stafftopmargin = (tokens[0] as Partial<NumberToken>).floatt;
					break;
				case "stretchlast": {
					const sl = parseStretchLast(tokens);
					if (sl.value !== undefined)
						tune.formatting.stretchlast = sl.value;
					if (sl.error !== undefined)
						return sl.error;
					break;
				}
				default:
					warn("Formatting directive unrecognized: ", cmd, 0);
			}
		}
	}
	return undefined;
}

function parseStretchLast(tokens: Token[]): ValueOrError<number> {
	const token = tokens[0];
	if (token === undefined)
		return { value: 1 }; // if there is no value then the presence of this is the same as "true"
	else if (tokens.length === 1) {
		if (token.type === "number") {
			// Always true: any number is accepted.
			if (token.floatt >= 0 || token.floatt <= 1)
				return {value: token.floatt};
		} else if (token.token === 'false') {
			return { value: 0 };
		} else if (token.token === 'true') {
			return {value: 1};
		}
	}
	return { error: "Directive stretchlast requires zero or one parameter: false, true, or number between 0 and 1 (received " + token.token + ')' };
}

const parseDirective = { initialize, parseFontChangeLine, addDirective, globalFormatting };

export default parseDirective;
