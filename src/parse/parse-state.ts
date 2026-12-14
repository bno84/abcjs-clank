// The state the parser keeps while it reads a tune: `multilineVars` in
// abc_parse.js, which the tokenizer and the header, directive and music
// parsers share.
//
// It is typed as far as the TypeScript modules use it. The fields that only
// the parse modules still in JavaScript read or write are left out; they are
// added when those modules are converted.

import type { KeyAccidental } from '../const/key-accidentals.ts';
import type { AccidentalName, KeyAccidentalName, KeyRoot, Mode } from '../data/model.ts';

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
	transpose?: number;
	stafflines?: number;
	staffscale?: number;
}

// ---- The shared parse state ----

export interface MultilineVars {
	/** Where the current line starts in the ABC string. */
	iChar: number;
	key: ParseKey;
	clef: ParseClef;
	/** `%%freegchord`: write chord accidentals as `#` and `b`. */
	freegchord: boolean;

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
