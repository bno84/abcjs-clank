// The tune data model: what the parser produces in `tune.lines`, `tune.metaText`
// and `tune.formatting`, and what the renderer, the synth and consumers walk.
//
// Parts of it are filled in later than parsing: `abselem` and `staffGroup` by
// the renderer, `midiPitches` by the synth. Those are typed loosely here until
// the modules that own them are TypeScript.
//
// Drawing also renames the `el_type` of key and meter items to "keySignature"
// and "timeSignature", and gives the staff's own clef, key and meter an
// `el_type`. `deline()` turns the staff's meter, key and clef objects into
// voice items, which changes them in the original lines too.

/** Where an element is written in the ABC string: `startChar` up to, not including, `endChar`. */
export interface CharRange {
	startChar: number;
	endChar: number;
}

// ---- Fonts and text ----

export interface Font {
	face: string;
	size: number;
	weight: 'normal' | 'bold';
	style: 'normal' | 'italic';
	decoration: 'none' | 'underline';
	/** Draw a box around the text (`%%gchordfont … box` and similar). */
	box?: boolean;
}

/** A run of text, with its own font when the text changes font (`$1`…`$4`, `$0`). */
export interface RichTextPart {
	text: string;
	font?: Font;
	/** Only in `%%center` text lines. */
	center?: boolean;
}

/** Text that may change font: a plain string, or the runs between font changes. */
export type RichText = string | RichTextPart[];

/**
 * A header field's text. A field that occurs more than once is joined with
 * newlines when every occurrence is plain text, and otherwise collected into
 * an array of strings and runs.
 */
export type MetaTextValue = string | Array<string | RichTextPart | RichTextPart[]>;

export type FontName = 'annotationfont' | 'composerfont' | 'footerfont' | 'gchordfont' | 'headerfont' |
	'historyfont' | 'infofont' | 'measurefont' | 'partsfont' | 'repeatfont' | 'subtitlefont' |
	'tabgracefont' | 'tablabelfont' | 'tabnumberfont' | 'tempofont' | 'textfont' | 'titlefont' |
	'tripletfont' | 'vocalfont' | 'voicefont' | 'wordsfont';

// ---- Pitch, key, clef and meter ----

export type NoteLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';

export type AccidentalName = 'flat' | 'natural' | 'sharp' | 'dblsharp' | 'dblflat' | 'quarterflat' | 'quartersharp';

/** One accidental of a key signature, placed on the staff. */
export interface KeyAccidentalPlacement {
	acc: AccidentalName;
	/** The letter, in the case of the octave it is drawn in. */
	note: string;
	/** Staff position; 0 is middle C. */
	verticalPos: number;
}

/** `HP` and `Hp` are the bagpipe keys; `none` is `K:none`. */
export type KeyRoot = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'HP' | 'Hp' | 'none';

export type KeyAccidentalName = '' | '#' | 'b';

/** The mode as the parser normalizes it: major is `''`, minor and aeolian are `'m'`. */
export type Mode = '' | 'm' | 'Dor' | 'Mix' | 'Loc' | 'Phr' | 'Lyd';

export interface KeySignature {
	accidentals: KeyAccidentalPlacement[];
	root: KeyRoot;
	acc: KeyAccidentalName;
	mode: Mode;
}

export type ClefType = 'treble' | 'tenor' | 'bass' | 'alto' | 'treble+8' | 'tenor+8' | 'bass+8' | 'alto+8' |
	'treble-8' | 'tenor-8' | 'bass-8' | 'alto-8' | 'none' | 'perc';

export interface ClefProperties {
	type: ClefType;
	verticalPos: number;
	clefPos?: number | undefined;
	stafflines?: number;
	staffscale?: number;
	transpose?: number;
}

export type MeterType = 'common_time' | 'cut_time' | 'specified' | 'tempus_perfectum' | 'tempus_imperfectum' |
	'tempus_perfectum_prolatio' | 'tempus_imperfectum_prolatio';

/** One fraction of a written meter, as written: `M:2+3/8` has `num` `"2+3"`. */
export interface MeterValue {
	num: string;
	/** Missing for a meter written without a denominator, such as `M:3`. */
	den?: string;
}

export interface Meter {
	type: MeterType;
	/** The fractions of a `specified` meter; there is at least one. */
	value?: MeterValue[];
	beat_division?: MeterValue[];
}

// ---- Tempo ----

export interface TempoProperties {
	/** The beat lengths of `Q:1/4=120` as fractions of a whole note, here `[0.25]`. */
	duration?: number[];
	bpm?: number;
	preString?: string;
	postString?: string;
	suppress?: boolean;
	suppressBpm?: boolean;
}

/** A tempo in the header (`metaText.tempo`). */
export interface Tempo extends TempoProperties, CharRange {}

// ---- Voice items: the elements of a voice, told apart by `el_type` ----

export type BarType = 'bar_dbl_repeat' | 'bar_right_repeat' | 'bar_left_repeat' | 'bar_invisible' |
	'bar_thick_thin' | 'bar_thin_thin' | 'bar_thin' | 'bar_thin_thick';

export type ChordPlacement = 'above' | 'below' | 'left' | 'right' | 'default';

/** A chord symbol or annotation attached to a note or bar. */
export interface ChordSymbol {
	name: string;
	position?: ChordPlacement;
	/** Set for annotations placed with `"@x,y text"`. */
	rel_position?: { x: number; y: number };
}

export type SlurDirection = 'up' | 'down';

export interface SlurProperties {
	label: number;
	direction?: SlurDirection;
	style?: 'dotted';
}

export interface TieProperties {
	direction?: SlurDirection;
	style?: 'dotted';
}

export type NoteHeadType = 'normal' | 'harmonic' | 'rhythm' | 'x' | 'triangle';

export interface NotePitch {
	/** Staff position; 0 is middle C. */
	pitch: number;
	/** The note as written, accidental included, such as `"^F"`. */
	name: string;
	verticalPos: number;
	accidental?: AccidentalName;
	startTie?: TieProperties;
	endTie?: boolean;
	startSlur?: SlurProperties[];
	endSlur?: number[];
	style?: NoteHeadType;
	/** The MIDI pitch of a percussion note (`%%percmap`). */
	midipitch?: number;
}

export interface GraceNote extends NotePitch {
	duration: number;
	acciaccatura?: boolean;
	startBeam?: boolean;
	endBeam?: boolean;
}

export type RestType = 'invisible' | 'spacer' | 'rest' | 'multimeasure' | 'invisible-multimeasure' | 'whole';

export interface NoteRest {
	type: RestType;
	/** The number of measures of a multi-measure rest. */
	text?: number;
	startTie?: TieProperties;
	endTie?: boolean;
}

export interface LyricSyllable {
	syllable: string;
	divider: ' ' | '-' | '_';
}

export type Placement = 'above' | 'below';

export interface NotePositioning {
	chordPosition?: Placement | 'hidden';
	dynamicPosition?: Placement | 'hidden';
	ornamentPosition?: Placement | 'hidden';
	vocalPosition?: Placement | 'hidden';
	volumePosition?: Placement | 'hidden';
}

/** A note as the synth plays it, added to the note by `setUpAudio`. */
export interface MidiPitch {
	pitch: number;
	volume: number;
	start: number;
	duration: number;
	instrument: number;
	cents?: number;
	gap?: number;
	startChar?: number;
	endChar?: number;
}

export interface MidiGracePitch {
	pitch: number;
	volume: number;
	durationInMeasures: number;
	instrument: number;
	cents?: number;
}

/** Fields the renderer adds to every voice item it draws. */
interface RenderedItem {
	/** The drawn element; typed when the renderer is TypeScript. */
	abselem?: unknown;
}

/** A note, chord or rest. A rest has `rest` and no `pitches`. */
export interface VoiceItemNote extends CharRange, RenderedItem {
	el_type: 'note';
	/** As a fraction of a whole note: 0.25 is a quarter note. */
	duration: number;
	pitches?: NotePitch[];
	rest?: NoteRest;
	gracenotes?: GraceNote[];
	chord?: ChordSymbol[];
	decoration?: string[];
	lyric?: LyricSyllable[];
	startBeam?: boolean;
	endBeam?: boolean;
	/** Break the secondary beams after this note (`!beambr1!`, `!beambr2!`). */
	beambr?: number;
	startTriplet?: number;
	tripletMultiplier?: number;
	tripletR?: number;
	endTriplet?: boolean;
	startSlur?: SlurProperties[];
	endSlur?: number[];
	/** From `!style=…!`: the note head, normally a NoteHeadType. */
	style?: string;
	positioning?: NotePositioning;
	fonts?: Partial<Record<FontName, Font>>;
	/** From `!class=…!`: an extra CSS class for the note. */
	extraClass?: string;
	midiPitches?: MidiPitch[];
	midiGraceNotePitches?: MidiGracePitch[];
}

export interface VoiceItemBar extends CharRange, RenderedItem {
	el_type: 'bar';
	type: BarType;
	barNumber?: number;
	chord?: ChordSymbol[];
	decoration?: string[];
	/** The ending numbers this bar starts, as written: `"1"`, `"2,4"`, `"1-3"`. */
	startEnding?: string;
	endEnding?: boolean;
}

export interface VoiceItemClef extends ClefProperties, CharRange, RenderedItem {
	el_type: 'clef';
}

/** A key change; "keySignature" once drawn. */
export interface VoiceItemKey extends KeySignature, CharRange, RenderedItem {
	el_type: 'key' | 'keySignature';
}

/** A meter change; "timeSignature" once drawn. */
export interface VoiceItemMeter extends Meter, CharRange, RenderedItem {
	el_type: 'meter' | 'timeSignature';
}

export interface VoiceItemTempo extends TempoProperties, CharRange, RenderedItem {
	el_type: 'tempo';
}

/** A part label (`P:` in the tune body). */
export interface VoiceItemPart extends CharRange, RenderedItem {
	el_type: 'part';
	title: string;
}

/** A `%%MIDI` directive in the tune body. */
export interface VoiceItemMidi extends CharRange {
	el_type: 'midi';
	cmd: string;
	params: Array<string | number>;
}

/** The start of a voice overlay (`&`). */
export interface VoiceItemOverlay extends CharRange {
	el_type: 'overlay';
}

export interface VoiceItemStem {
	el_type: 'stem';
	direction: 'up' | 'down' | 'auto' | 'none';
}

export interface VoiceItemScale {
	el_type: 'scale';
	size: number;
}

export interface VoiceItemColor {
	el_type: 'color';
	color: string;
}

export interface VoiceItemStyle {
	el_type: 'style';
	head: NoteHeadType;
}

/**
 * Marks where a line repeats the first measure of the next line, as a hint
 * for the reader. The items after it are copies of that measure.
 */
export interface VoiceItemHint {
	el_type: 'hint';
}

/** A font change in a delined voice (`tune.deline()`). */
export interface VoiceItemFont extends Font {
	el_type: 'font';
	type: 'vocalfont' | 'gchordfont' | 'tripletfont' | 'annotationfont';
	startChar: -1;
	endChar: -1;
}

/** A line break in a delined voice (`tune.deline({lineBreaks: true})`). */
export interface VoiceItemBreak {
	el_type: 'break';
}

export type VoiceItem = VoiceItemNote | VoiceItemBar | VoiceItemClef | VoiceItemKey | VoiceItemMeter |
	VoiceItemTempo | VoiceItemPart | VoiceItemMidi | VoiceItemOverlay | VoiceItemStem | VoiceItemScale |
	VoiceItemColor | VoiceItemStyle | VoiceItemHint | VoiceItemFont | VoiceItemBreak;

export type Voice = VoiceItem[];

// ---- Staffs and lines ----

export type BracePosition = 'start' | 'continue' | 'end';

/** What drawing or `deline()` adds to a staff's clef, key and meter (see the top of this file). */
interface StaffItem<T extends string> {
	el_type?: T;
	startChar?: number;
	endChar?: number;
}

export interface Staff {
	clef: ClefProperties & StaffItem<'clef'>;
	key: KeySignature & StaffItem<'key' | 'keySignature'>;
	/** Only on the first line and where the meter changes. */
	meter?: Meter & StaffItem<'meter' | 'timeSignature'>;
	voices: Voice[];
	/** The voice names to print at the start of the staff, one per voice. */
	title?: string[];
	/** Set by `deline()`: the names on a later line. */
	abbrevTitle?: string[];
	brace?: BracePosition;
	bracket?: BracePosition;
	connectBarLines?: BracePosition;
	barNumber?: number;
	vocalfont?: Font;
	gchordfont?: Font;
	tripletfont?: Font;
	annotationfont?: Font;
}

/** The drawn system of a music line, added by the renderer; typed when the renderer is TypeScript. */
export interface RenderedStaffGroup {
	/** The width of the system. */
	w: number;
}

// The kinds of line exclude each other's fields, so `if (line.staff)` narrows a TuneLine.
interface LineKinds {
	staff?: never;
	staffGroup?: never;
	subtitle?: never;
	text?: never;
	separator?: never;
	newpage?: never;
}

interface LineBase {
	/** Extra space above the line, from `%%vskip`. */
	vskip?: number;
}

export interface MusicLine extends LineBase, Omit<LineKinds, 'staff' | 'staffGroup'> {
	staff: Staff[];
	staffGroup?: RenderedStaffGroup;
}

export interface SubtitleLine extends LineBase, Omit<LineKinds, 'subtitle'> {
	subtitle: CharRange & { text: RichText };
}

/** `%%text` gives a range and text; `%%center` gives centered runs. */
export interface TextLine extends LineBase, Omit<LineKinds, 'text'> {
	text: (CharRange & { text: RichText }) | RichTextPart[];
}

export interface SeparatorLine extends LineBase, Omit<LineKinds, 'separator'> {
	separator: CharRange & { spaceAbove: number; spaceBelow: number; lineLength: number };
}

export interface NewPageLine extends LineBase, Omit<LineKinds, 'newpage'> {
	newpage: number;
}

export type TuneLine = MusicLine | SubtitleLine | TextLine | SeparatorLine | NewPageLine;

// ---- Header fields and formatting ----

export interface HeaderFooter {
	left: string;
	center: string;
	right: string;
}

export interface MetaText {
	'abc-copyright'?: MetaTextValue;
	'abc-creator'?: MetaTextValue;
	'abc-version'?: MetaTextValue;
	'abc-charset'?: MetaTextValue;
	'abc-edited-by'?: MetaTextValue;
	author?: MetaTextValue;
	book?: MetaTextValue;
	composer?: MetaTextValue;
	decorationPlacement?: Placement;
	discography?: MetaTextValue;
	footer?: HeaderFooter;
	group?: MetaTextValue;
	header?: HeaderFooter;
	history?: MetaTextValue;
	instruction?: MetaTextValue;
	measurebox?: boolean;
	notes?: MetaTextValue;
	origin?: MetaTextValue;
	partOrder?: MetaTextValue;
	rhythm?: MetaTextValue;
	source?: MetaTextValue;
	tempo?: Tempo;
	textBlock?: MetaTextValue;
	title?: MetaTextValue;
	transcription?: MetaTextValue;
	unalignedWords?: Array<string | RichTextPart[]>;
	url?: MetaTextValue;
}

/** Where each header field is written. */
export type MetaTextInfo = { [K in keyof MetaText]?: CharRange };

export interface PercMapEntry {
	sound: number;
	noteHead?: NoteHeadType;
}

/**
 * Settings from `%%` directives. The parser sets the fonts and page size.
 * The optional settings come from the upstream declarations and are checked
 * against the parser when it is TypeScript.
 */
export interface Formatting extends Record<FontName, Font> {
	pagewidth: number;
	pageheight: number;
	alignbars?: number;
	aligncomposer?: 'left' | 'center' | 'right';
	auquality?: string;
	bagpipes?: boolean;
	botmargin?: number;
	botspace?: number;
	bstemdown?: boolean;
	composerspace?: number;
	continueall?: boolean;
	continuous?: string;
	dynalign?: boolean;
	exprabove?: boolean;
	exprbelow?: boolean;
	flatbeams?: boolean;
	footer?: string;
	freegchord?: boolean;
	gchordbox?: boolean;
	graceSlurs?: boolean;
	gracespaceafter?: number;
	gracespacebefore?: number;
	gracespaceinside?: number;
	header?: string;
	indent?: number;
	infoline?: boolean;
	infospace?: number;
	jazzchords?: boolean;
	leftmargin?: number;
	linesep?: number;
	lineskipfac?: number;
	map?: string;
	maxshrink?: number;
	maxStaves?: number;
	maxstaffsep?: number;
	maxsysstaffsep?: number;
	measurebox?: boolean;
	/** `%%MIDI` directives in the header, by command. */
	midi?: Record<string, Array<string | number>>;
	musicspace?: number;
	nobarcheck?: string;
	notespacingfactor?: number;
	parskipfac?: number;
	partsbox?: boolean;
	partsspace?: number;
	/** `%%percmap`: drum sounds by note name. */
	percmap?: Record<string, PercMapEntry>;
	playtempo?: string;
	rightmargin?: number;
	scale?: number;
	score?: string;
	slurheight?: number;
	splittune?: boolean;
	squarebreve?: boolean;
	staffsep?: number;
	stafftopmargin?: number;
	staffwidth?: number;
	stemheight?: number;
	straightflags?: boolean;
	stretchlast?: number;
	stretchstaff?: boolean;
	subtitlespace?: number;
	sysstaffsep?: number;
	systemsep?: number;
	textspace?: number;
	titleformat?: string;
	titleleft?: boolean;
	titlespace?: number;
	topmargin?: number;
	topspace?: number;
	vocalabove?: boolean;
	vocalspace?: number;
	wordsspace?: number;
}

// ---- The tune ----

/** The data of a parsed tune. See TuneObject in abc_tune.ts for the tune with its methods. */
export interface TuneData {
	version: string;
	media: 'screen' | 'print';
	metaText: MetaText;
	metaTextInfo: MetaTextInfo;
	formatting: Formatting;
	lines: TuneLine[];
	/** With the `wrap` option: where the lines were broken; typed when the parser is TypeScript. */
	lineBreaks?: unknown[];
	visualTranspose?: number;
	/** With the `chordGrid` option; typed when the parser is TypeScript. */
	chordGrid?: unknown;
	warnings?: string[];
}
