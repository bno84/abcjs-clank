// The state the parser keeps while it reads a tune: `multilineVars` in
// abc_parse.ts, which the tokenizer and the header, directive and music
// parsers share.

import type { KeyAccidental } from '../const/key-accidentals.ts';
import type { AccidentalName, BracePosition, CharRange, DrumMap, Font, FontName, Formatting, HeaderFooter, KeyAccidentalName, KeyRoot, Meter, MetaText, MidiParams, Mode, NoteHeadType, NotePitch, NoteRest, RichText, Tempo, TempoProperties, TieProperties, VoiceItemBar, VoiceItemNote } from '../data/model.ts';

// ---- Keys and clefs as the parser keeps them ----

/**
 * An accidental of a key while parsing. `verticalPos` is added by
 * `addPosToKey`, for the clef the key is drawn with.
 */
export interface ParseKeyAccidental {
	acc: AccidentalName;
	/** The letter; its case gives the octave it is drawn in. */
	note: string;
	verticalPos?: number;
}

/**
 * A key as `transpose.keySignature` makes it from a key name. The mode is
 * set by the caller.
 */
export interface StandardKey {
	root: KeyRoot;
	acc: KeyAccidentalName;
	mode?: Mode | undefined;
	accidentals: ParseKeyAccidental[];
	/** Naturals for the accidentals of the previous key, from a key change. */
	impliedNaturals?: ParseKeyAccidental[];
	/** Accidentals written after the key name: `K:D ^g`. */
	explicitAccidentals?: ParseKeyAccidental[];
}

/** The current key (`multilineVars.key`): a StandardKey with its mode. */
export interface ParseKey extends StandardKey {
	mode: Mode;
}

/**
 * The current clef (`multilineVars.clef`). `type` is the clef as written,
 * such as "treble" or "bass3", which can be any name after a warning;
 * the tune builder turns it into a ClefType with `fixClef`.
 */
export interface ParseClef {
	type: string;
	verticalPos: number;
	clefPos?: number | undefined;
	/** Half steps for playback. Null from `K:` with a number that is not an integer, such as `transpose=1.5`. */
	transpose?: number | null;
	/** Null as for transpose. */
	stafflines?: number | null;
	staffscale?: number;
}

// ---- Voices and staffs ----

/** A voice, by its `V:` id (`multilineVars.voices`). */
export interface VoiceInfo {
	/**
	 * The staff of the voice, and its index on the staff. Every voice gets
	 * them from its `V:` line or from `%%score` before it becomes current.
	 */
	staffNum?: number;
	index?: number;
	/** The key of the voice, once it has its own. */
	key?: ParseKey;
	/** The clef as written in the `V:` line, such as `"bass,"`. */
	clef?: string;
	/** From `score=`: half steps between the written and the sounding key. */
	scoreTranspose?: number;
	// The numbers from `transpose=`, `octave=` and the like, parsed with parseFloat.
	transpose?: number;
	octave?: number;
	/** Also from `cue=` and `%%voicescale`. */
	scale?: number;
	stafflines?: number;
	staffscale?: number;
	volume?: number;
	stem?: 'up' | 'down';
	style?: NoteHeadType;
	/** `gchords` or `gch`: do not show chord symbols. */
	suppressChords?: boolean;
	/** Set by `%%voicecolor` (abc_parse_directive.ts). */
	color?: string;
}

/** The current voice: by then, every voice has its staff and index. */
export interface CurrentVoice extends VoiceInfo {
	staffNum: number;
	index: number;
}

/** A staff while parsing (`multilineVars.staves`). */
export interface StaffInfo {
	index: number;
	/** Counted by the V: lines, or set by `%%score`. */
	numVoices?: number;
	/** The meter to draw at the start of the next line; null once drawn. */
	meter?: Meter | null;
	/** From a clef in a V: line. */
	clef?: ParseClef;
	/** From `space=` in a V: line, as written. */
	spacing_below_offset?: string;
	verticalPos?: number;
	/** The voice names (`name=`) and short names (`sname=`), one per voice. */
	name?: string[];
	subname?: string[];
	// Set by `%%score` (abc_parse_directive.ts).
	brace?: BracePosition;
	bracket?: BracePosition;
	connectBarLines?: BracePosition;
}

/**
 * Reports a parse error: the message, the line, and the column of the error
 * in it. Some directive warnings give no line and column.
 */
export type Warn = (message: string, line?: string, column?: number) => void;

// ---- Fonts and positions from directives ----

/**
 * The fonts that can change in the music: a directive there changes the
 * font from that point on. In the header, it also changes the tune's font.
 */
export type RunningFontName = 'annotationfont' | 'gchordfont' | 'historyfont' | 'infofont' | 'measurefont' |
	'partsfont' | 'repeatfont' | 'textfont' | 'tripletfont' | 'vocalfont' | 'wordsfont';

/** The placement set by `%%vocal`, `%%dynamic`, `%%gchord`, `%%ornament` and `%%volume`. */
export type PositionChoice = 'auto' | 'above' | 'below' | 'hidden';

/** The state that keeps those placements. */
export type PositionName = 'vocalPosition' | 'dynamicPosition' | 'chordPosition' | 'ornamentPosition' | 'volumePosition';

// ---- Notes and bars as the music parser makes them ----

/**
 * A note, rest or grace note as `getCoreNote` in the music parser reads it.
 * A note has `pitch` and `name`, a rest has `rest`; either has `duration`
 * and `endChar`. The parser moves these fields to a ParsedPitch,
 * ParsedGraceNote or ParsedNote.
 */
export interface CoreNote {
	accidental?: AccidentalName | undefined;
	pitch?: number;
	name?: string;
	duration?: number;
	/** From the `%%MIDI drummap` of a percussion clef; null or undefined for a note it does not map. */
	midipitch?: number | null | undefined;
	rest?: NoteRest;
	/** Counts of the slurs that start and end at the note. */
	startSlur?: number;
	endSlur?: number;
	startTie?: TieProperties;
	endTie?: boolean;
	/** A space follows the note: the tune builder ends the beam there. */
	end_beam?: boolean;
	/** The index after the note in the line. */
	endChar?: number;
	// Set on grace notes.
	acciaccatura?: boolean;
	endBeam?: boolean;
}

/**
 * A pitch of a note or chord before the tune builder finishes it: the slurs
 * are counts, and the builder adds `verticalPos`.
 */
export interface ParsedPitch extends Omit<NotePitch, 'verticalPos' | 'startSlur' | 'endSlur' | 'midipitch' | 'style'> {
	startSlur?: number;
	endSlur?: number;
	dottedSlur?: boolean;
	midipitch?: number | null | undefined;
	/** From `!style=…!` before a chord note, as written. */
	style?: string;
}

/** A grace note before the tune builder finishes it. */
export interface ParsedGraceNote extends ParsedPitch {
	duration: number;
	acciaccatura?: boolean;
	endBeam?: boolean;
}

/**
 * A note, chord or rest as the music parser appends it. The tune builder
 * turns the slur counts into slurs, and uses the beam flags.
 */
export interface ParsedNote extends Omit<VoiceItemNote, 'el_type' | 'startChar' | 'endChar' | 'abselem' | 'pitches' | 'gracenotes' | 'startSlur' | 'endSlur' | 'midiPitches' | 'midiGraceNotePitches'> {
	pitches?: ParsedPitch[];
	gracenotes?: ParsedGraceNote[];
	/** The slurs that start before a chord, and that end after a chord or rest, as counts. */
	startSlur?: number;
	endSlur?: number;
	/** The slur that starts before a chord is dotted: `.(`. */
	dottedSlur?: boolean;
	/** A space follows the note: end the beam. */
	end_beam?: boolean;
	/** A space follows a chord symbol: end the beam before the note. */
	force_end_beam_last?: boolean;
}

/** The note the music parser is collecting: decorations, chord symbols and grace notes come before the note itself. */
export type PendingNote = Partial<ParsedNote>;

/** A bar line as the music parser appends it. */
export type ParsedBar = Omit<VoiceItemBar, 'el_type' | 'startChar' | 'endChar' | 'abselem'>;

/** What the music parser passes to the tune builder at the start of each line. */
export interface NewLineParams {
	startChar: number;
	endChar: number;
	part?: { title: RichText; startChar: number; endChar: number };
	clef: ParseClef;
	key: StandardKey;
	meter?: Meter | null | undefined;
	vocalfont?: Font;
	tripletfont?: Font;
	gchordfont?: Font;
	style?: NoteHeadType;
	brace?: BracePosition;
	bracket?: BracePosition;
	connectBarLines?: BracePosition;
	/** The voice name and short name, by the voice's index on its staff. */
	name?: string | undefined;
	subname?: string | undefined;
	stem?: 'up' | 'down';
	stafflines?: number;
	staffscale?: number;
	scale?: number;
	color?: string;
	currentVoice?: CurrentVoice;
	/** The V: id of the current voice. */
	currentVoiceName?: string;
	barNumber?: number;
}

// ---- The tune builder ----

/** The items that the parse modules append to the current voice, by `el_type`. */
export interface AppendedItems {
	note: ParsedNote;
	bar: ParsedBar;
	overlay: Record<string, never>;
	midi: { cmd: string; params: MidiParams | DrumMap };
	part: { title: RichText };
	tempo: TempoProperties;
}

/** The items that change the clef, key or meter, by `el_type`. */
export interface StartingItems {
	clef: ParseClef;
	key: StandardKey;
	meter: Meter;
}

/** The header fields that hold text. */
export type MetaTextField = Exclude<keyof MetaText, 'tempo' | 'header' | 'footer' | 'decorationPlacement' | 'measurebox' | 'unalignedWords'>;

/** The part of the tune builder (tune-builder.ts) that the header, directive and music parsers call. */
export interface ParseTuneBuilder {
	/** Whether a music line has started. */
	hasBeginMusic(): boolean;
	/** Whether the current line is still to be created. */
	isPastLastLine(): boolean;
	/**
	 * Adds an item to the current voice; it gets the `el_type` and, unless
	 * they are null, the character range. Returns false when there is no
	 * line for it yet, and drops it.
	 */
	appendElement<K extends keyof AppendedItems>(type: K, startChar: number | null, endChar: number | null, params: AppendedItems[K]): boolean;
	/**
	 * Changes the clef, key or meter: on the staff when no note or bar
	 * came before it on the line, otherwise as an item in the voice.
	 */
	appendStartingElement<K extends keyof StartingItems>(type: K, startChar: number, endChar: number, params: StartingItems[K]): void;
	/** Starts a music line in the current voice. */
	startNewLine(params: NewLineParams): void;
	/** A `-` at the start of a line ties the last note before it. Returns whether there was a note. */
	addTieToLastNote(dottedTie: boolean | undefined): boolean;
	/** Makes the voice current; returns whether it needs a new line. */
	setCurrentVoice(staffNum: number, voiceNum: number, name: string): boolean;
	/** A second title. */
	addSubtitle(text: RichText, info: CharRange): void;
	addMetaText(key: MetaTextField, value: RichText, info: CharRange): void;
	/** Adds to a header field that collects its occurrences in an array. */
	addMetaTextArray(key: 'unalignedWords' | 'notes' | 'history', value: RichText, info: CharRange): void;
	addMetaTextObj(key: 'header' | 'footer', value: HeaderFooter, info: CharRange): void;
	/** `%%vskip`: space above the next line. */
	addSpacing(num: number): void;
	addNewPage(num: number): void;
	addSeparator(spaceAbove: number, spaceBelow: number, lineLength: number, info: CharRange): void;
	addText(text: RichText, info: CharRange): void;
	addCentered(text: RichText): void;
	changeVoiceScale(scale: number): void;
	changeVoiceColor(color: string): void;
	/** `%%setbarnb`: corrects the number of a bar that was just written. Returns the number to count on from. */
	setBarNumberImmediate(barNumber: number): number;
}

// ---- The shared parse state ----

/**
 * The shared parse state. The running fonts are set when the directive
 * parser is initialized; the other fonts only when the `format` option sets
 * them.
 */
export interface MultilineVars extends Record<RunningFontName, Font>, Partial<Record<Exclude<FontName, RunningFontName>, Font>>, Record<PositionName, PositionChoice> {
	/** Where the current line starts in the ABC string. */
	iChar: number;
	/** True until the first K: line. */
	is_in_header: boolean;
	key: ParseKey;
	clef: ParseClef;
	/** `%%freegchord`: write chord accidentals as `#` and `b`. */
	freegchord: boolean;
	/** The key of the tune header, which voices without their own key start with. */
	globalKey?: ParseKey;
	/** `%%keywarn`: show naturals when the key changes; unset is true. */
	keywarn?: boolean;
	/** From `K: octave=`: octaves to move the notes. Null as for ParseClef.transpose. */
	octave: number | null;
	/** From `K: style=`: the note head of the notes. */
	style?: NoteHeadType;
	voices: Record<string, VoiceInfo>;
	/** The voice of the music being parsed; unset before the first `V:`. */
	currentVoice?: CurrentVoice;
	staves: StaffInfo[];
	/** The meter of the header, for staffs that are added later. */
	origMeter: Meter | null;
	/** `%%score` or `%%staves` is present: V: lines may not add voices. */
	score_is_present: boolean;

	// Transposition, from the `visualTranspose` option, `%%transpose` and
	// the voices' `transpose=`.
	/** The transposition of the whole tune in half steps; unset for none. */
	globalTranspose?: number | undefined;
	/** The transposition of the current key in half steps. */
	localTranspose?: number;
	/** How many staff positions the notes move. */
	localTransposeVerticalMovement?: number;
	/** Whether the transposed key prefers flats for chord symbols. */
	localTransposePreferFlats?: boolean;
	/** The accidentals of the key before transposing. */
	globalTransposeOrigKeySig?: KeyAccidental[] | undefined;
	/** The transposed key of the current line; set by the music parser at each new line. */
	targetKey?: StandardKey;

	// Set by directives (abc_parse_directive.ts).
	/** `%%setfont-1` to `%%setfont-9`, by number, for `$1` to `$9` in text. */
	setfont?: Font[];
	/** `%%landscape` and `%%papersize`, for the page size. */
	landscape?: boolean;
	papersize?: string;
	/** `%%titlecaps`: titles in capitals. */
	titlecaps?: boolean;
	/** `%%barsperstaff`. Null for a number written with a decimal point. */
	barsperstaff?: number | null;
	/** `%%staffnonote`: keep staffs without notes; written as 0. */
	staffnonote?: boolean;
	/** `%%printtempo`: false hides the tempos. */
	printTempo?: boolean;
	/** `%%partsbox`. */
	partsBox?: boolean;
	/** `%%barnumbers` or `%%measurenb`: number every nth bar. Null as for barsperstaff. */
	barNumbers?: number | null;
	/** The number of the current bar. */
	currBarNumber: number;
	/** `%%continueall`: ignore line ends in the music. */
	continueall?: boolean;
	/** The decorations redefined with `%%deco`, which are ignored without a warning. */
	ignoredDecorations: string[];

	// Set by header fields (abc_parse_header.ts).
	/** Whether there was a T: line; the later ones are subtitles. */
	hasMainTitle: boolean;
	/** The note length of `L:`, as a fraction of a whole note. */
	default_length: number;
	/** No L: line yet: the first meter sets the note length. */
	havent_set_length: boolean;
	/** The meter to draw at the start of the next line; null once drawn, or for no meter. */
	meter: Meter | null;
	/** A Q: tempo of the header, until the K: line gives its note length the meter. */
	tempo?: Tempo;
	/** The `U:` definitions, by character. */
	macros: Record<string, string>;
	/** A P: field in the music, for the next line. */
	partForNextLine: PendingPart;
	/** A tempo in the music, for the next line. */
	tempoForNextLine: PendingTempo;

	// Set by the music parser (abc_parse_music.ts).
	/** Whether the next music line starts a new line of the tune; false with `%%continueall`. */
	start_new_line: boolean;
	/** The duration factor that a broken rhythm (`>`, `<`) gives the next note; 0 for none. */
	next_note_duration: number;
	/** Inside a repeat ending. */
	inEnding: boolean;
	/** The bar number at the first ending, to count the next ending from. */
	barFirstEndingNum?: number | undefined;
	/** A note came after the last bar line. */
	measureNotEmpty?: boolean;
	/** Open ties, by overlay level and then by voice (staff number * 100 + voice index). */
	inTie: boolean[][];
	/** Open ties of chord notes, by the note's position in the chord, from 1. */
	inTieChord: Record<number, boolean | undefined>;

	// Set by abc_parse.ts.
	/** The warnings so far, as HTML: the message and the line, with the bad character underlined. */
	warnings?: string[];
	warningObjects?: ParseWarning[];
	/** The `lineBreaks` option. */
	lineBreaks?: number[][];
	/** The slurs still open at the end of the tune. */
	openSlurs: OpenSlurs;
	/** The open ties at the start of a repeat ending, for the next ending. */
	endingHoldOver: { inTie?: boolean[][]; inTieChord?: Record<number, boolean | undefined> };
	/** Set to an empty object, and not used. */
	barCounter: Record<string, never>;

	// Methods, defined in abc_parse.ts.
	/** Deletes every field and sets the fields a tune starts with. */
	reset(): void;
	/** Whether the current font differs from the tune's. */
	differentFont(type: RunningFontName, defaultFonts: Formatting): boolean;
	/** Adds the placements and fonts that differ from the tune's defaults to a note. */
	addFormattingOptions(el: PendingNote, defaultFonts: Formatting, elType: 'note' | 'bar'): void;
	/** Saves the open ties at the start of an ending, for the next ending. */
	duplicateStartEndingHoldOvers(): void;
	/** Restores the open ties that were saved at the start of the ending. */
	restoreStartEndingHoldOvers(): void;
}

/**
 * The slurs still open, by staff, voice and position in the chord (0 for
 * the note, 1 and up for chord notes, 20 for grace notes): the labels, from
 * the first one opened. Positions without open slurs are holes.
 */
export type OpenSlurs = Array<Array<Array<number[] | undefined> | undefined> | undefined>;

/** A parse warning, with where it is. */
export interface ParseWarning {
	message: string;
	/** The line, or " " when the warning gives none. */
	line: string;
	startChar: number;
	column: number;
}

/** A part (P:) waiting for the next line, or none. */
export type PendingPart = { title: RichText; startChar: number; endChar: number } | { title?: undefined };

/** A tempo waiting for the next line, as the arguments of `appendElement`, or none. */
export type PendingTempo = ['tempo', number, number, Tempo] | [];
