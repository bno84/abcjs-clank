// The state the parser keeps while it reads a tune: `multilineVars` in
// abc_parse.js, which the tokenizer and the header, directive and music
// parsers share.
//
// It is typed as far as the TypeScript modules use it. The fields that only
// the parse modules still in JavaScript read or write are left out; they are
// added when those modules are converted.

import type { KeyAccidental } from '../const/key-accidentals.ts';
import type { AccidentalName, BracePosition, KeyAccidentalName, KeyRoot, Meter, Mode, NoteHeadType } from '../data/model.ts';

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
	/** Set by `%%voicecolor` (abc_parse_directive.js). */
	color?: string;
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
	// Set by `%%score` (abc_parse_directive.js).
	brace?: BracePosition;
	bracket?: BracePosition;
	connectBarLines?: BracePosition;
}

/** Reports a parse error: the message, the line, and the column of the error in it. */
export type Warn = (message: string, line: string, column: number) => void;

// ---- The shared parse state ----

export interface MultilineVars {
	/** Where the current line starts in the ABC string. */
	iChar: number;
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
	currentVoice?: VoiceInfo;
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
}
