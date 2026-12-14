import parseKeyVoice from './abc_parse_key_voice.ts';
import transpose from './abc_transpose.ts';
import { legalAccents, volumeDecorations, dynamicDecorations, accentPseudonyms, accentDynamicPseudonyms, nonDecorations, durations, pitches, rests, accMap, tripletQ } from './abc_parse_settings.ts';
import type Tokenizer from './abc_tokenizer.ts';
import type ParseHeader from './abc_parse_header.ts';
import type { TransposablePitch } from './abc_transpose.ts';
import type { Tune } from '../data/abc_tune.ts';
import type { BarType, ChordPlacement, MeterValue, NoteRest, RestType } from '../data/model.ts';
import type { CoreNote, MultilineVars, NewLineParams, ParsedBar, ParsedGraceNote, ParsedNote, ParsedPitch, ParseTuneBuilder, PendingNote, StaffInfo, VoiceInfo, Warn } from './parse-state.ts';

let tokenizer: Tokenizer;
let warn: Warn;
let multilineVars: MultilineVars;
let tune: Tune;
let tuneBuilder: ParseTuneBuilder;
let header: ParseHeader;

/** A chord symbol: the characters used, the text, and where it goes; `"@x,y text"` gives a null place and the position. */
type ChordToken = [len: number, text: string, position?: ChordPlacement | boolean | null, relPosition?: { x: number; y: number }];
/** A decoration: the characters used and its name; "" for one to ignore, null for a `!` line break. */
type AccentToken = [len: number, name?: string | null | 0, closed?: boolean];
/** A bar line: the characters used, its type ("" for an unknown one), and the endings it starts. */
type BarToken = [len: number, type: BarType | "", ending?: string];
/** A broken rhythm: the characters used, and the factors for this note and the next. */
type BrokenRhythm = [len: number, thisNote: number, nextNote: number];
/** The open slurs and the triplet before a note. */
interface OpenSlurs {
	dottedSlur?: boolean;
	triplet?: number;
	tripletQ?: number;
	num_notes?: number;
	startSlur?: number;
	consumed: number;
}


//
// Parse line of music
//
// This is a stream of <(bar-marking|header|note-group)...> in any order, with optional spaces between each element
// core-note is <open-slur, accidental, pitch:required, octave, duration, close-slur&|tie> with no spaces within that
// chord is <open-bracket:required, core-note:required... close-bracket:required duration> with no spaces within that
// grace-notes is <open-brace:required, (open-slur|core-note:required|close-slur)..., close-brace:required> spaces are allowed
// note-group is <grace-notes, chord symbols&|decorations..., grace-notes, slur&|triplet, chord|core-note, end-slur|tie> spaces are allowed between items
// bar-marking is <ampersand> or <chord symbols&|decorations..., bar:required> spaces allowed
// header is <open-bracket:required, K|M|L|V:required, colon:required, field:required, close-bracket:required> spaces can occur between the colon, in the field, and before the close bracket
// header can also be the only thing on a line. This is true even if it is a continuation line. In this case the brackets are not required.
// a space is a back-tick, a space, or a tab. If it is a back-tick, then there is no end-beam.

// Line preprocessing: anything after a % is ignored (the double %% should have been taken care of before this)
// Then, all leading and trailing spaces are ignored.
// If there was a line continuation, the \n was replaced by a \r and the \ was replaced by a space. This allows the construct
// of having a header mid-line conceptually, but actually be at the start of the line. This is equivolent to putting the header in [ ].

// TODO-PER: How to handle ! for line break?
// TODO-PER: dots before bar, dots before slur
// TODO-PER: U: redefinable symbols.

// Ambiguous symbols:
// "[" can be the start of a chord, the start of a header element or part of a bar line.
// --- if it is immediately followed by "|", it is a bar line
// --- if it is immediately followed by K: L: M: V: it is a header (note: there are other headers mentioned in the standard, but I'm not sure how they would be used.)
// --- otherwise it is the beginning of a chord
// "(" can be the start of a slur or a triplet
// --- if it is followed by a number from 2-9, then it is a triplet
// --- otherwise it is a slur
// "]"
// --- if there is a chord open, then this is the close
// --- if it is after a [|, then it is an invisible bar line
// --- otherwise, it is par of a bar
// "." can be a bar modifier or a slur modifier, or a decoration
// --- if it comes immediately before a bar, it is a bar modifier
// --- if it comes immediately before a slur, it is a slur modifier
// --- otherwise it is a decoration for the next note.
// number:
// --- if it is after a bar, with no space, it is an ending marker
// --- if it is after a ( with no space, it is a triplet count
// --- if it is after a pitch or octave or slash, then it is a duration

// Unambiguous symbols (except inside quoted strings):
// vertical-bar, colon: part of a bar
// ABCDEFGabcdefg: pitch
// xyzZ: rest
// comma, prime: octave
// close-paren: end-slur
// hyphen: tie
// tilde, v, u, bang, plus, THLMPSO: decoration
// carat, underscore, equal: accidental
// ampersand: time reset
// open-curly, close-curly: grace notes
// double-quote: chord symbol
// less-than, greater-than, slash: duration
// back-tick, space, tab: space

function isInTie(multilineVars: MultilineVars, overlayLevel: number, el: PendingNote): boolean {
	if (multilineVars.inTie[overlayLevel] === undefined)
		return false;
	// If this is single voice music then the voice index isn't set, so we use the first voice.
	const voiceIndex = multilineVars.currentVoice ? multilineVars.currentVoice.staffNum * 100 + multilineVars.currentVoice.index : 0;
	if (multilineVars.inTie[overlayLevel][voiceIndex]) {
		// A tie into an empty chord, which has neither: upstream throws.
		if (el.pitches !== undefined || (el.rest as NoteRest).type !== 'spacer')
			return true;
	}
	return false;
}

let el: PendingNote = { };
class MusicParser {
	/** The line ended with a continuation, or was only a header field: the next line continues it. */
	lineContinuation: boolean;

	constructor(_tokenizer: Tokenizer, _warn: Warn, _multilineVars: MultilineVars, _tune: Tune, _tuneBuilder: ParseTuneBuilder, _header: ParseHeader) {
		tokenizer = _tokenizer;
		warn = _warn;
		multilineVars = _multilineVars;
		tune = _tune;
		tuneBuilder = _tuneBuilder;
		header = _header;
		this.lineContinuation = false;
	}

	parseMusic(line: string): void {
		header.resolveTempo();
		//multilineVars.havent_set_length = false;	// To late to set this now.
		multilineVars.is_in_header = false;	// We should have gotten a key header by now, but just in case, this is definitely out of the header.
		let i = 0;
		const startOfLine = multilineVars.iChar;
		// see if there is nothing but a comment on this line. If so, just ignore it. A full line comment is optional white space followed by %
		while (tokenizer.isWhiteSpace(line[i]) && i < line.length)
			i++;
		if (i === line.length || line[i] === '%')
			return;

		// Start with the standard staff, clef and key symbols on each line
		let delayStartNewLine = multilineVars.start_new_line;
		if (multilineVars.continueall === undefined)
			multilineVars.start_new_line = true;
		else
			multilineVars.start_new_line = false;
		let tripletNotesLeft = 0;

		// See if the line starts with a header field
		const retHeader = header.letter_to_body_header(line, i);
		if (retHeader[0] > 0) {
			i += retHeader[0];
			// fixes bug on this: c[V:2]d
			if (retHeader[1] === 'V')
				this.startNewLine();
				// delayStartNewLine = true;
			// TODO-PER: Handle inline headers
		}

		let overlayLevel = 0;
		while (i < line.length)
		{
			const startI = i;
			if (line[i] === '%')
				break;

			const retInlineHeader = header.letter_to_inline_header(line, i, delayStartNewLine);
			if (retInlineHeader[0] > 0) {
				i += retInlineHeader[0];
				//console.log("inline header", retInlineHeader)
				if (retInlineHeader[1] === 'V')
					delayStartNewLine = true; // fixes bug on this: c[V:2]d
				// TODO-PER: Handle inline headers
				//multilineVars.start_new_line = false;
			} else {
				// Wait until here to actually start the line because we know we're past the inline statements.
				if (!tuneBuilder.hasBeginMusic() || (delayStartNewLine && !this.lineContinuation)) {
					this.startNewLine();
					delayStartNewLine = false;
				}

				// We need to decide if the following characters are a bar-marking or a note-group.
				// Unfortunately, that is ambiguous. Both can contain chord symbols and decorations.
				// If there is a grace note either before or after the chord symbols and decorations, then it is definitely a note-group.
				// If there is a bar marker, it is definitely a bar-marking.
				// If there is either a core-note or chord, it is definitely a note-group.
				// So, loop while we find grace-notes, chords-symbols, or decorations. [It is an error to have more than one grace-note group in a row; the others can be multiple]
				// Then, if there is a grace-note, we know where to go.
				// Else see if we have a chord, core-note, slur, triplet, or bar.

				for (;;) {
					const ws = tokenizer.eatWhiteSpace(line, i);
					if (ws > 0) {
						i += ws;
					}
					if (i > 0 && line[i-1] === '\x12') {
						// there is one case where a line continuation isn't the same as being on the same line, and that is if the next character after it is a header.
						const bodyHeader = header.letter_to_body_header(line, i);
						if (bodyHeader[0] > 0) {
							if (bodyHeader[1] === 'V')
								this.startNewLine(); // fixes bug on this: c\\nV:2]\\nd
							// TODO: insert header here
							i = bodyHeader[0];
							multilineVars.start_new_line = false;
						}
					}
					// gather all the grace notes, chord symbols and decorations
					const spacer = letter_to_spacer(line, i);
					if (spacer[0] > 0) {
						i += spacer[0];
					}

					const chord = letter_to_chord(line, i);
					if (chord[0] > 0) {
						// There could be more than one chord here if they have different positions.
						// If two chords have the same position, then connect them with newline.
						if (!el.chord)
							el.chord = [];
						let chordName = tokenizer.translateString(chord[1]);
						chordName = chordName.replace(/;/g, "\n");
						let addedChord = false;
						for (const existing of el.chord) {
							if (existing.position === chord[2]) {
								addedChord = true;
								existing.name += "\n" + chordName;
							}
						}
						if (!addedChord) {
							if (chord[2] === null && chord[3])
								el.chord.push({name: chordName, rel_position: chord[3]});
							else
								// letter_to_chord gives every other chord symbol a place.
								el.chord.push({name: chordName, position: chord[2] as ChordPlacement});
						}

						i += chord[0];
						const ii = tokenizer.skipWhiteSpace(line.substring(i));
						if (ii > 0)
							el.force_end_beam_last = true;
						i += ii;
					} else {
						let accent: AccentToken;
						// String(): past the end, upstream looks for "undefined".
						if (nonDecorations.indexOf(String(line[i])) === -1)
							accent = letter_to_accent(line, i);
						else accent = [ 0 ];
						if (accent[0] > 0) {
							// Found a decoration: it has a name.
							const name = accent[1] as string | null;
							if (name === null) {
								if (i + 1 < line.length)
									this.startNewLine();	// There was a ! in the middle of the line. Start a new line if there is anything after it.
							} else if (name.length > 0) {
								if (name.startsWith("style=")) {
									el.style = name.substring(6);
								} else if (name.startsWith("class=")) {
									el.extraClass = name.substring(6);
								} else {
									if (el.decoration === undefined)
										el.decoration = [];
									if (name === 'beambr1')
										el.beambr = 1;
									else if (name === "beambr2")
										el.beambr = 2;
									else el.decoration.push(name);
								}
							}
							i += accent[0];
						} else {
							const grace = letter_to_grace(line, i);
							// TODO-PER: Be sure there aren't already grace notes defined. That is an error.
							if (grace[0] > 0) {
								// Found grace notes: they come with the count.
								el.gracenotes = grace[1] as ParsedGraceNote[];
								i += grace[0];
							} else
								break;
						}
					}
				}

				const ret = letter_to_bar(line, i);
				if (ret[0] > 0) {
					// This is definitely a bar
					overlayLevel = 0;
					if (el.gracenotes !== undefined) {
						// Attach the grace note to an invisible note
						el.rest = { type: 'spacer' };
						el.duration = 0.125; // TODO-PER: I don't think the duration of this matters much, but figure out if it does.
						multilineVars.addFormattingOptions(el, tune.formatting, 'note');
						tuneBuilder.appendElement('note', startOfLine+i, startOfLine+i+ret[0], el as ParsedNote);
						multilineVars.measureNotEmpty = true;
						el = {};
					}
					const barType = ret[1];
					if (barType === "")
						warn("Unknown bar type", line, i);
					else {
						const bar: ParsedBar = {type: barType};
						if (multilineVars.inEnding && bar.type !== 'bar_thin') {
							bar.endEnding = true;
							multilineVars.inEnding = false;
						}
						if (ret[2]) {
							bar.startEnding = ret[2];
							if (multilineVars.inEnding)
								bar.endEnding = true;
							multilineVars.inEnding = true;
							if (ret[1] === "bar_right_repeat") {
								// restore the tie and slur state from the start repeat
								multilineVars.restoreStartEndingHoldOvers();
							} else {
								// save inTie, inTieChord
								multilineVars.duplicateStartEndingHoldOvers();
							}
						}
						if (el.decoration !== undefined)
							bar.decoration = el.decoration;
						if (el.chord !== undefined)
							bar.chord = el.chord;
						if (bar.startEnding && multilineVars.barFirstEndingNum === undefined)
							multilineVars.barFirstEndingNum = multilineVars.currBarNumber;
						else if (bar.startEnding && bar.endEnding && multilineVars.barFirstEndingNum)
							multilineVars.currBarNumber = multilineVars.barFirstEndingNum;
						else if (bar.endEnding)
							multilineVars.barFirstEndingNum = undefined;
						if (bar.type !== 'bar_invisible' && multilineVars.measureNotEmpty) {
							if (isFirstVoice()) {
								multilineVars.currBarNumber++;
								if (multilineVars.barNumbers && multilineVars.currBarNumber % multilineVars.barNumbers === 0)
									bar.barNumber = multilineVars.currBarNumber;
							}
						}
						// The bar's placements and fonts go to the pending note, and are lost with it.
						multilineVars.addFormattingOptions(el, tune.formatting, 'bar');
						tuneBuilder.appendElement('bar', startOfLine+startI, startOfLine+i+ret[0], bar);
						multilineVars.measureNotEmpty = false;
						el = {};
					}
					i += ret[0];
				} else if (line[i] === '&') {	// backtrack to beginning of measure
					const overlay = letter_to_overlay(line, i);
					if (overlay[0] > 0) {
						tuneBuilder.appendElement('overlay', startOfLine, startOfLine+1, {});
						i += 1;
						overlayLevel++;
					}

				} else {
					// This is definitely a note group
					//
					// Look for as many open slurs and triplets as there are. (Note: only the first triplet is valid.)
					const slurs = letter_to_open_slurs_and_triplets(line, i);
					if (slurs.consumed > 0) {
						if (slurs.startSlur !== undefined)
							el.startSlur = slurs.startSlur;
						if (slurs.dottedSlur)
							el.dottedSlur = true;
						if (slurs.triplet !== undefined) {
							if (tripletNotesLeft > 0)
								warn("Can't nest triplets", line, i);
							else {
								// A triplet comes with its duration and note count.
								el.startTriplet = slurs.triplet;
								el.tripletMultiplier = (slurs.tripletQ as number) / slurs.triplet;
								el.tripletR = slurs.num_notes as number;
								tripletNotesLeft = slurs.num_notes ?? slurs.triplet;
							}
						}
						i += slurs.consumed;
					}

					// handle chords.
					if (line[i] === '[') {
						i++;
						let chordDuration: number | null = null;
						let rememberEndBeam = false;

						let done = false;
						while (!done) {
							const accent = letter_to_accent(line, i);
							if (accent[0] > 0) {
								i += accent[0];
							}

							const chordNote = getCoreNote(line, i, {}, false);
							if (chordNote !== null && chordNote.pitch !== undefined) {
								// A `!` line break has no name: upstream throws at the note after it.
								const accentName = accent[1] as string;
								if (accent[0] > 0) { // If we found a decoration above, it modifies the entire chord. "style" is handled below.
									if (accentName.indexOf("style=") !== 0) {
										if (el.decoration === undefined)
											el.decoration = [];
										el.decoration.push(accentName);
									}
								}
								if (chordNote.end_beam) {
									el.end_beam = true;
									delete chordNote.end_beam;
								}
								// A note with a pitch has its name and duration.
								const pitch = chordNote as ParsedPitch;
								if (el.pitches === undefined) {
									el.duration = chordNote.duration as number;
									el.pitches = [ pitch ];
								} else	// Just ignore the note lengths of all but the first note. The standard isn't clear here, but this seems less confusing.
									el.pitches.push(pitch);
								delete chordNote.duration;
								if (accent[0] > 0) { // If we found a style above, it modifies the individual pitch, not the entire chord.
									if (accentName.indexOf("style=") === 0) {
										pitch.style = accentName.substring(6);
									}
								}

								if (multilineVars.inTieChord[el.pitches.length]) {
									chordNote.endTie = true;
									multilineVars.inTieChord[el.pitches.length] = undefined;
								}
								if (chordNote.startTie)
									multilineVars.inTieChord[el.pitches.length] = true;

								i  = chordNote.endChar as number;
								delete chordNote.endChar;
							} else if (line[i] === ' ') {
								// Spaces are not allowed in chords, but we can recover from it by ignoring it.
								warn("Spaces are not allowed in chords", line, i);
								i++;
							} else {
								if (i < line.length && line[i] === ']') {
									// consume the close bracket
									i++;

									// An empty chord `[]` has no duration (NaN) and no pitches.
									if (multilineVars.next_note_duration !== 0) {
										el.duration = (el.duration as number) * multilineVars.next_note_duration;
										multilineVars.next_note_duration = 0;
									}

									if (isInTie(multilineVars,  overlayLevel, el)) {
										(el.pitches as ParsedPitch[]).forEach(function(pitch) { pitch.endTie = true; });
										setIsInTie(multilineVars,  overlayLevel, false);
									}

									if (tripletNotesLeft > 0 && !(el.rest && el.rest.type === "spacer")) {
										tripletNotesLeft--;
										if (tripletNotesLeft === 0) {
											el.endTriplet = true;
										}
									}

									let postChordDone = false;
									while (i < line.length && !postChordDone) {
										switch (line[i]) {
											case ' ':
											case '\t':
												addEndBeam(el);
												break;
											case ')':
												if (el.endSlur === undefined) el.endSlur = 1; else el.endSlur++;
												break;
											case '-':
												// A tie after an empty chord: upstream throws.
												(el.pitches as ParsedPitch[]).forEach(function(pitch) { pitch.startTie = {}; });
												setIsInTie(multilineVars,  overlayLevel, true);
												break;
											case '>':
											case '<': {
												const br2 = getBrokenRhythm(line, i) as BrokenRhythm;
												i += br2[0] - 1;	// index gets incremented below, so we'll let that happen
												multilineVars.next_note_duration = br2[2];
												if (chordDuration)
													chordDuration = chordDuration * br2[1];
												else
													chordDuration = br2[1];
												break;
											}
											case '1':
											case '2':
											case '3':
											case '4':
											case '5':
											case '6':
											case '7':
											case '8':
											case '9':
											case '/': {
												const fraction = tokenizer.getFraction(line, i);
												chordDuration = fraction.value;
												i = fraction.index;
												const ch = line[i]
												if (ch === ' ')
													rememberEndBeam = true;
												if (ch === '-' || ch === ')' || ch === ' ' || ch === '<' || ch === '>')
													i--; // Subtracting one because one is automatically added below
												else
													postChordDone = true;
												break;
											}
											case '0':
												chordDuration = 0;
												break;
											default:
												postChordDone = true;
												break;
										}
										if (!postChordDone) {
											i++;
										}
									}
								} else
									warn("Expected ']' to end the chords", line, i);

								if (el.pitches !== undefined) {
									if (chordDuration !== null) {
										el.duration = (el.duration as number) * chordDuration;
										if (rememberEndBeam)
											addEndBeam(el);
									}

									multilineVars.addFormattingOptions(el, tune.formatting, 'note');
									tuneBuilder.appendElement('note', startOfLine+startI, startOfLine+i, el as ParsedNote);
									multilineVars.measureNotEmpty = true;
									el = {};
								}
								done = true;
							}
						}

					} else {
						// Single pitch
						const el2: CoreNote = {};
						const core = getCoreNote(line, i, el2, true);
						if (el2.endTie !== undefined) setIsInTie(multilineVars,  overlayLevel, true);
						if (core !== null) {
							if (core.pitch !== undefined) {
								// TODO-PER: straighten this out so there is not so much copying: getCoreNote shouldn't change e'
								// A note with a pitch has its name.
								const pitch = {} as ParsedPitch;
								el.pitches = [ pitch ];
								if (core.accidental !== undefined) pitch.accidental = core.accidental;
								pitch.pitch = core.pitch;
								pitch.name = core.name as string;
								if (core.midipitch || core.midipitch === 0)
									pitch.midipitch = core.midipitch;
								if (core.endSlur !== undefined) pitch.endSlur = core.endSlur;
								if (core.endTie !== undefined) pitch.endTie = core.endTie;
								if (core.startSlur !== undefined) pitch.startSlur = core.startSlur;
								if (el.startSlur !== undefined) pitch.startSlur = el.startSlur;
								if (el.dottedSlur !== undefined) pitch.dottedSlur = true;
								if (core.startTie !== undefined) pitch.startTie = core.startTie;
							} else {
								// Without a pitch, it is a rest.
								const rest = core.rest as NoteRest;
								el.rest = rest;
								if (rest.type === 'multimeasure' && isFirstVoice())
									multilineVars.currBarNumber += (rest.text as number) - 1 // The minus one is because the measure with the rest is already counted once normally.
								if (core.endSlur !== undefined) el.endSlur = core.endSlur;
								if (core.endTie !== undefined) rest.endTie = core.endTie;
								if (core.startSlur !== undefined) el.startSlur = core.startSlur;
								if (core.startTie !== undefined) rest.startTie = core.startTie;
							}

							if (core.duration !== undefined) el.duration = core.duration;
							delete el.startSlur;
							delete el.dottedSlur;
							if (isInTie(multilineVars,  overlayLevel, el)) {
								if (el.pitches !== undefined) {
									(el.pitches[0] as ParsedPitch).endTie = true;
								} else if ((el.rest as NoteRest).type !== 'spacer') {
									(el.rest as NoteRest).endTie = true;
								}
								setIsInTie(multilineVars,  overlayLevel, false);
							}
							if (core.startTie)
								setIsInTie(multilineVars,  overlayLevel, true);
							i  = core.endChar as number;

							if (tripletNotesLeft > 0 && !(core.rest && core.rest.type === "spacer")) {
								tripletNotesLeft--;
								if (tripletNotesLeft === 0) {
									el.endTriplet = true;
								}
							}

							if (core.end_beam)
								addEndBeam(el);

							// If there is a whole rest, then it should be the duration of the measure, not it's own duration. We need to special case it.
							// If the time signature length is greater than 4/4, though, then a whole rest has no special treatment.
							if (el.rest?.type === 'rest' && el.duration === 1 && durationOfMeasure(multilineVars) <= 1) {
								el.rest.type = 'whole';

								el.duration = durationOfMeasure(multilineVars);
							}

							// Create a warning if this is not a displayable duration.
							// The first item on a line is a regular note value, each item after that represents a dot placed after the previous note.
							// Only durations less than a whole note are tested because whole note durations have some tricky rules.

							// A note or rest has its duration.
							const duration = el.duration as number;
							if (duration < 1 && !durations.includes(duration) && duration !== 0) {
								if (!el.rest || el.rest.type !== 'spacer')
									warn("Duration not representable: " + line.substring(startI, i), line, i);
							}

							multilineVars.addFormattingOptions(el, tune.formatting, 'note');
							const succeeded = tuneBuilder.appendElement('note', startOfLine+startI, startOfLine+i, el as ParsedNote);
							if (!succeeded) {
								this.startNewLine()
								tuneBuilder.appendElement('note', startOfLine+startI, startOfLine+i, el as ParsedNote);
							}
							multilineVars.measureNotEmpty = true;
							el = {};
						}
					}

					if (i === startI) {	// don't know what this is, so ignore it.
						if (line[i] !== ' ' && line[i] !== '`')
							warn("Unknown character ignored", line, i);
						i++;
					}
				}
			}
		}
		this.lineContinuation = line.indexOf('\x12') >= 0 || (retHeader[0] > 0)
		if (!this.lineContinuation) { el = { } }
	}

	startNewLine(): void {
		const currentVoice = multilineVars.currentVoice;
		// The current voice's staff exists: its V: line or %%score made it.
		const currentStaff = currentVoice ? multilineVars.staves[currentVoice.staffNum] as StaffInfo : undefined;
		const clef = currentStaff && currentStaff.clef !== undefined ? Object.assign({},currentStaff.clef) : Object.assign({},multilineVars.clef);
		const scoreTranspose = currentVoice ? currentVoice.scoreTranspose : 0;
		const params: NewLineParams = { startChar: -1, endChar: -1, clef, key: parseKeyVoice.standardKey(multilineVars.key.root+multilineVars.key.acc+multilineVars.key.mode, multilineVars.key.root, multilineVars.key.acc, scoreTranspose) };
		if (multilineVars.partForNextLine.title)
			params.part = multilineVars.partForNextLine;
		params.key.mode = multilineVars.key.mode;
		if (multilineVars.key.impliedNaturals)
			params.key.impliedNaturals = multilineVars.key.impliedNaturals;
		if (multilineVars.key.explicitAccidentals) {
			for (const explicit of multilineVars.key.explicitAccidentals) {
				let found = false;
				for (const acc of params.key.accidentals) {
					if (acc.note === explicit.note) {
						// If the note is already in the list, override it with the new value
						acc.acc = explicit.acc;
						found = true;
					}
				}
				if (!found)
					params.key.accidentals.push(explicit);
			}
		}
		multilineVars.targetKey = params.key;
		if (params.key.explicitAccidentals)
			delete params.key.explicitAccidentals;
		parseKeyVoice.addPosToKey(params.clef, params.key);
		if (multilineVars.meter !== null) {
			if (currentStaff) {
				multilineVars.staves.forEach(function(st) {
					st.meter = multilineVars.meter;
				});
				params.meter = currentStaff.meter;
				currentStaff.meter = null;
			} else
				params.meter = multilineVars.meter;
			multilineVars.meter = null;
		} else if (currentStaff?.meter) {
			// Make sure that each voice gets the meter marking.
			params.meter = currentStaff.meter;
			currentStaff.meter = null;
		}
		// The running fonts are always set.
		params.vocalfont = multilineVars.vocalfont;
		params.tripletfont = multilineVars.tripletfont;
		params.gchordfont = multilineVars.gchordfont;
		if (multilineVars.style)
			params.style = multilineVars.style;
		if (currentVoice && currentStaff) {
			const staff = currentStaff;
			if (staff.brace) params.brace = staff.brace;
			if (staff.bracket) params.bracket = staff.bracket;
			if (staff.connectBarLines) params.connectBarLines = staff.connectBarLines;
			if (staff.name) params.name = staff.name[currentVoice.index];
			if (staff.subname) params.subname = staff.subname[currentVoice.index];
			if (currentVoice.stem)
				params.stem = currentVoice.stem;
			if (currentVoice.stafflines)
				params.stafflines = currentVoice.stafflines;
			if (currentVoice.staffscale)
				params.staffscale = currentVoice.staffscale;
			if (currentVoice.scale)
				params.scale = currentVoice.scale;
			if (currentVoice.color)
				params.color = currentVoice.color;
			if (currentVoice.style)
				params.style = currentVoice.style;
			if (currentVoice.transpose)
				params.clef.transpose = currentVoice.transpose;
			params.currentVoice = currentVoice
			const voices = Object.keys(multilineVars.voices)
			for (const voiceName of voices) {
				const voice = multilineVars.voices[voiceName] as VoiceInfo;
				if (currentVoice.staffNum === voice.staffNum && currentVoice.index === voice.index)
					params.currentVoiceName = voiceName
			}
		}
		if (multilineVars.barNumbers === 0 && isFirstVoice() && multilineVars.currBarNumber !== 1)
			params.barNumber = multilineVars.currBarNumber;
		tuneBuilder.startNewLine(params);
		if (multilineVars.key.impliedNaturals)
			delete multilineVars.key.impliedNaturals;

		multilineVars.partForNextLine = {};
		if (multilineVars.tempoForNextLine.length === 4)
			tuneBuilder.appendElement(multilineVars.tempoForNextLine[0],multilineVars.tempoForNextLine[1],multilineVars.tempoForNextLine[2],multilineVars.tempoForNextLine[3]);
		multilineVars.tempoForNextLine = [];
	}
}

function setIsInTie(multilineVars: MultilineVars, overlayLevel: number, value: boolean): void {
	// If this is single voice music then the voice index isn't set, so we use the first voice.
	const voiceIndex = multilineVars.currentVoice ? multilineVars.currentVoice.staffNum * 100 + multilineVars.currentVoice.index : 0;
	if (multilineVars.inTie[overlayLevel] === undefined)
		multilineVars.inTie[overlayLevel] = [];
	multilineVars.inTie[overlayLevel][voiceIndex] = value;
}

function letter_to_chord(line: string, i: number): ChordToken {
	if (line[i] === '"')
	{
		const chord: ChordToken = tokenizer.getBrackettedSubstring(line, i, 5);
		if (!chord[2])
			warn("Missing the closing quote while parsing the chord symbol", line , i);
		// If it starts with ^, then the chord appears above.
		// If it starts with _ then the chord appears below.
		// (note that the 2.0 draft standard defines them as not chords, but annotations and also defines @.)
		if (chord[0] > 0 && chord[1].length > 0 && chord[1][0] === '^') {
			chord[1] = chord[1].substring(1);
			chord[2] = 'above';
		} else if (chord[0] > 0 && chord[1].length > 0 && chord[1][0] === '_') {
			chord[1] = chord[1].substring(1);
			chord[2] = 'below';
		} else if (chord[0] > 0 && chord[1].length > 0 && chord[1][0] === '<') {
			chord[1] = chord[1].substring(1);
			chord[2] = 'left';
		} else if (chord[0] > 0 && chord[1].length > 0 && chord[1][0] === '>') {
			chord[1] = chord[1].substring(1);
			chord[2] = 'right';
		} else if (chord[0] > 0 && chord[1].length > 0 && chord[1][0] === '@') {
		      // @-15,5.7		
		      chord[1] = chord[1].substring(1);
		      const x = tokenizer.getFloat(chord[1]);
		      if (x.digits === 0){
			warn("Missing first position in absolutely positioned annotation.", line, i);
			chord[1] = chord[1].replace("@","");
			chord[2] = 'above';
			return chord;
		      }
		      chord[1] = chord[1].substring(x.digits);
		      if (chord[1][0] !== ','){
			warn("Missing comma absolutely positioned annotation.", line, i);
			chord[1] = chord[1].replace("@","");
			chord[2] = 'above';
			return chord;
		      }
		      chord[1] = chord[1].substring(1);
		      const y = tokenizer.getFloat(chord[1]);
		      if (y.digits === 0){
			warn("Missing second position in absolutely positioned annotation.", line, i);
			chord[1] = chord[1].replace("@","");
			chord[2] = 'above';
			return chord;
		      }
		      chord[1] = chord[1].substring(y.digits);
		      const ws = tokenizer.skipWhiteSpace(chord[1]);
		      chord[1] = chord[1].substring(ws);
		      chord[2] = null;
		      // Digits come with a value.
		      chord[3] = {
			x: x.value as number,
			y: y.value as number
		      };	
		} else {
			if (!multilineVars.freegchord) {
				chord[1] = chord[1].replace(/([ABCDEFG0-9])b/g, "$1♭");
				chord[1] = chord[1].replace(/([ABCDEFG0-9])#/g, "$1♯");
				chord[1] = chord[1].replace(/^([ABCDEFG])([♯♭]?)o([^A-Za-z])/g, "$1$2°$3");
				chord[1] = chord[1].replace(/^([ABCDEFG])([♯♭]?)o$/g, "$1$2°");
				chord[1] = chord[1].replace(/^([ABCDEFG])([♯♭]?)0([^A-Za-z])/g, "$1$2ø$3");
				chord[1] = chord[1].replace(/^([ABCDEFG])([♯♭]?)\^([^A-Za-z])/g, "$1$2∆$3");
			}
			chord[2] = 'default';
			chord[1] = transpose.chordName(multilineVars, chord[1]);
		}
		return chord;
	}
	return [0, ""];
}

function letter_to_grace(line: string, i: number): [len: number, notes?: ParsedGraceNote[]] {
	// Grace notes are an array of: startslur, note, endslur, space; where note is accidental, pitch, duration
	if (line[i] === '{') {
		// fetch the gracenotes string and consume that into the array
		const gra = tokenizer.getBrackettedSubstring(line, i, 1, '}');
		if (!gra[2])
			warn("Missing the closing '}' while parsing grace note", line, i);
		// If there is a slur after the grace construction, then move it to the last note inside the grace construction
		if (line[i+gra[0]] === ')') {
			gra[0]++;
			gra[1] += ')';
		}

		const gracenotes: ParsedGraceNote[] = [];
		let ii = 0;
		let inTie = false;
		while (ii < gra[1].length) {
			let acciaccatura = false;
			if (gra[1][ii] === '/') {
				acciaccatura = true;
				ii++;
			}
			const note = getCoreNote(gra[1], ii, {}, false);
			if (note !== null) {
				// The grace note durations should not be affected by the default length: they should be based on 1/16, so if that isn't the default, then multiply here.
				note.duration = (note.duration as number) / (multilineVars.default_length * 8);
				if (acciaccatura)
					note.acciaccatura = true;
				if (note.rest) {
					// don't allow rests inside gracenotes
					warn("Rests not allowed as grace notes '" + gra[1][ii] + "' while parsing grace note", line, i);
				} else
					// Not a rest, so a note with a pitch.
					gracenotes.push(note as ParsedGraceNote);

				if (inTie) {
					note.endTie = true;
					inTie = false;
				}
				if (note.startTie)
					inTie = true;

				ii  = note.endChar as number;
				delete note.endChar;

				if (note.end_beam) {
					note.endBeam = true;
					delete note.end_beam;
				}
			}
			else {
				// We shouldn't get anything but notes or a space here, so report an error
				if (gra[1][ii] === ' ') {
					if (gracenotes.length > 0)
						(gracenotes[gracenotes.length-1] as ParsedGraceNote).endBeam = true;
				} else
					warn("Unknown character '" + gra[1].charAt(ii) + "' while parsing grace note", line, i);
				ii++;
			}
		}
		if (gracenotes.length)
			return [gra[0], gracenotes];
	}
	return [ 0 ];
}

function letter_to_overlay(line: string, i: number): [len: number, text?: string] {
	if (line[i] === '&') {
		const start = i;
		while (line[i] && line[i] !== ':' && line[i] !== '|')
			i++;
		return [ i-start, line.substring(start+1, i) ];
	}
	return [ 0 ];
}

function durationOfMeasure(multilineVars: MultilineVars): number {
	// TODO-PER: This could be more complicated if one of the unusual measures is used.
	const meter = multilineVars.origMeter;
	if (meter?.type !== 'specified')
		return 1;
	if (!meter.value || meter.value.length === 0)
		return 1;
	const first = meter.value[0] as MeterValue;
	// String(): a meter without a denominator gives NaN.
	return parseInt(first.num, 10) / parseInt(String(first.den), 10);
}




function letter_to_accent(line: string, i: number): AccentToken {
	// String(): past the end, upstream looks up "undefined".
	let macro = multilineVars.macros[String(line[i])];

	if (macro !== undefined) {
		if (macro[0] === '!' || macro[0] === '+')
			macro = macro.substring(1);
		if (macro[macro.length-1] === '!' || macro[macro.length-1] === '+')
			macro = macro.substring(0, macro.length-1);
		if (legalAccents.includes(macro))
			return [ 1, macro ];
		else if (volumeDecorations.includes(macro)) {
			if (multilineVars.volumePosition === 'hidden')
				macro = "";
			return [1, macro];
		} else if (dynamicDecorations.includes(macro)) {
			if (multilineVars.dynamicPosition === 'hidden')
				macro = "";
			return [1, macro];
		} else {
			if (!multilineVars.ignoredDecorations.includes(macro))
				warn("Unknown macro: " + macro, line, i);
			return [1, '' ];
		}
	}
	switch (line[i])
	{
		case '.':
			if (line[i+1] === '(' || line[i+1] === '-') // a dot then open paren is a dotted slur; likewise dot dash is dotted tie.
				break;
			return [1, 'staccato'];
		case 'u':return [1, 'upbow'];
		case 'v':return [1, 'downbow'];
		case '~':return [1, 'irishroll'];
		case '!':
		case '+': {
			const ret: [number, string, boolean] = tokenizer.getBrackettedSubstring(line, i, 5);
			// Be sure that the accent is recognizable.
			if (ret[1].length > 1 && (ret[1][0] === '^' || ret[1][0] ==='_'))
				ret[1] = ret[1].substring(1);	// TODO-PER: The test files have indicators forcing the ornament to the top or bottom, but that isn't in the standard. We'll just ignore them.
			if (legalAccents.includes(ret[1]) || ret[1].indexOf('class=')===0)
				return ret;
			if (volumeDecorations.includes(ret[1])) {
				if (multilineVars.volumePosition === 'hidden' )
					ret[1] = '';
				return ret;
			}
			if (dynamicDecorations.includes(ret[1])) {
				if (multilineVars.dynamicPosition === 'hidden' )
					ret[1] = '';
				return ret;
			}

			const pseudonym = accentPseudonyms.find(function (acc) { return ret[1] === acc[0]})
			if (pseudonym) {
				ret[1] = pseudonym[1];
				return ret;
			}

			const dynamicPseudonym = accentDynamicPseudonyms.find(function (acc) { return ret[1] === acc[0]})
			if (dynamicPseudonym) {
				ret[1] = dynamicPseudonym[1];
				if (multilineVars.dynamicPosition === 'hidden' )
					ret[1] = '';
				return ret;
			}

			// We didn't find the accent in the list, so consume the space, but don't return an accent.
			// Although it is possible that ! was used as a line break, so accept that.
			if (line[i] === '!' && (ret[0] === 1 || line[i+ret[0]-1] !== '!'))
				return [1, null ];
			warn("Unknown decoration: " + ret[1], line, i);
			ret[1] = "";
			return ret;
		}
		case 'H':return [1, 'fermata'];
		case 'J':return [1, 'slide'];
		case 'L':return [1, 'accent'];
		case 'M':return [1, 'mordent'];
		case 'O':return[1, 'coda'];
		case 'P':return[1, 'pralltriller'];
		case 'R':return [1, 'roll'];
		case 'S':return [1, 'segno'];
		case 'T':return [1, 'trill'];
		case 't':return [1, 'trillh'];
		
	}
	return [0, 0];
}

function letter_to_spacer(line: string, i: number): [len: number] {
	const start = i;
	while (tokenizer.isWhiteSpace(line[i]))
		i++;
	return [ i-start ];
}

// returns the class of the bar line
// the number of the repeat
// and the number of characters used up
// if 0 is returned, then the next element was not a bar line
function letter_to_bar(line: string, curr_pos: number): BarToken {
	const ret = tokenizer.getBarLine(line, curr_pos);
	if (ret.len === 0)
		return [0,""];
	if (ret.warn) {
		warn(ret.warn, line, curr_pos);
		return [ret.len,""];
	}
	// getBarLine's warning is never empty, so this is a bar line.
	const token = ret.token as BarType;

	// Now see if this is a repeated ending
	// A repeated ending is all of the characters 1,2,3,4,5,6,7,8,9,0,-, and comma
	// It can also optionally start with '[', which is ignored.
	// Also, it can have white space before the '['.
	let ws;
	for (ws = 0; ws < line.length; ws++)
		if (line[curr_pos + ret.len + ws] !== ' ')
			break;
	const orig_bar_len = ret.len;
	if (line[curr_pos+ret.len+ws] === '[') {
		ret.len += ws + 1;
	}

	// It can also be a quoted string. It is unclear whether that construct requires '[', but it seems like it would. otherwise it would be confused with a regular chord.
	if (line[curr_pos+ret.len] === '"' && line[curr_pos+ret.len-1] === '[') {
		const ending = tokenizer.getBrackettedSubstring(line, curr_pos+ret.len, 5);
		return [ret.len+ending[0], token, ending[1]];
	}
	const retRep = tokenizer.getTokenOf(line.substring(curr_pos+ret.len), "1234567890-,");
	if (retRep.len === 0 || retRep.token[0] === '-')
		return [orig_bar_len, token];

	return [ret.len+retRep.len, token, retRep.token];
}

function letter_to_open_slurs_and_triplets(line: string, i: number): OpenSlurs {
	// consume spaces, and look for all the open parens. If there is a number after the open paren,
	// that is a triplet. Otherwise that is a slur. Collect all the slurs and the first triplet.
	const ret: OpenSlurs = { consumed: 0 };
	const start = i;
	if (line[i] === '.' && line[i+1] === '(') {
		ret.dottedSlur = true;
		i++;
	}
	while (line[i] === '(' || tokenizer.isWhiteSpace(line[i])) {
		if (line[i] === '(') {
			// charAt: the lengths are checked, so these are the characters.
			if (i+1 < line.length && (line.charAt(i+1) >= '2' && line.charAt(i+1) <= '9')) {
				if (ret.triplet !== undefined)
					warn("Can't nest triplets", line, i);
				else {
					ret.triplet = Number(line.charAt(i+1));
					ret.tripletQ = tripletQ[ret.triplet] as number; // the table has 2 to 9
					ret.num_notes = ret.triplet;
					if (i+2 < line.length && line[i+2] === ':') {
						// We are expecting "(p:q:r" or "(p:q" or "(p::r"
						// That is: "put p notes into the time of q for the next r notes"
						// if r is missing, then it is equal to p.
						// if q is missing, it is determined from this table:
						// (2 notes in the time of 3
						// (3 notes in the time of 2
						// (4 notes in the time of 3
						// (5 notes in the time of n | if time sig is (6/8, 9/8, 12/8), n=3, else n=2
						// (6 notes in the time of 2
						// (7 notes in the time of n
						// (8 notes in the time of 3
						// (9 notes in the time of n
						if (i+3 < line.length && line[i+3] === ':') {
							// The second number, 'q', is not present.
							if (i+4 < line.length && (line.charAt(i+4) >= '1' && line.charAt(i+4) <= '9')) {
								ret.num_notes = Number(line.charAt(i+4));
								i += 3;
							} else
								warn("expected number after the two colons after the triplet to mark the duration", line, i);
						} else if (i+3 < line.length && (line.charAt(i+3) >= '1' && line.charAt(i+3) <= '9')) {
							ret.tripletQ = Number(line.charAt(i+3));
							if (i+4 < line.length && line[i+4] === ':') {
								if (i+5 < line.length && (line.charAt(i+5) >= '1' && line.charAt(i+5) <= '9')) {
									ret.num_notes = Number(line.charAt(i+5));
									i += 4;
								}
							} else {
								i += 2;
							}
						} else
							warn("expected number after the triplet to mark the duration", line, i);
					}
				}
				i++;
			}
			else {
				if (ret.startSlur === undefined)
					ret.startSlur = 1;
				else
					ret.startSlur++;
			}
		}
		i++;
	}
	ret.consumed = i-start;
	return ret;
}


// TODO-PER: make this a method in el.
function addEndBeam<T extends { duration?: number; end_beam?: boolean }>(el: T): T {
	if (el.duration !== undefined && el.duration < 0.25)
		el.end_beam = true;
	return el;
}

type CoreNoteState = 'startSlur' | 'sharp2' | 'flat2' | 'pitch' | 'octave' | 'duration' | 'Zduration' | 'broken_rhythm' | 'end_slur';

// Every note it returns has `endChar` and `duration`, and either `pitch` and `name` or `rest`.
function getCoreNote(line: string, index: number, el: CoreNote, canHaveBrokenRhythm: boolean): CoreNote | null {
	//var el = { startChar: index };
	const isComplete = function(state: CoreNoteState) {
		return (state === 'octave' || state === 'duration' || state === 'Zduration' || state === 'broken_rhythm' || state === 'end_slur');
	};
	let dottedTie: boolean | undefined;
	if (line[index] === '.' && line[index+1] === '-') {
		dottedTie = true;
		index++;
	}
	let state: CoreNoteState = 'startSlur';
	let durationSetByPreviousNote = false;
	for (;;) {
		switch(line[index]) {
			case '(':
				if (state === 'startSlur') {
					if (el.startSlur === undefined) el.startSlur = 1; else el.startSlur++;
				} else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case ')':
				if (isComplete(state)) {
					if (el.endSlur === undefined) el.endSlur = 1; else el.endSlur++;
				} else return null;
				break;
			case '^':
				if (state === 'startSlur') {el.accidental = 'sharp';state = 'sharp2';}
				else if (state === 'sharp2') {el.accidental = 'dblsharp';state = 'pitch';}
				else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case '_':
				if (state === 'startSlur') {el.accidental = 'flat';state = 'flat2';}
				else if (state === 'flat2') {el.accidental = 'dblflat';state = 'pitch';}
				else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case '=':
				if (state === 'startSlur') {el.accidental = 'natural';state = 'pitch';}
				else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case 'A':
			case 'B':
			case 'C':
			case 'D':
			case 'E':
			case 'F':
			case 'G':
			case 'a':
			case 'b':
			case 'c':
			case 'd':
			case 'e':
			case 'f':
			case 'g':
				if (state === 'startSlur' || state === 'sharp2' || state === 'flat2' || state === 'pitch') {
					// A note letter, which is in the table.
					const letter = line[index] as string;
					el.pitch = pitches[letter] as number;
					// An octave of null counts as 0.
					el.pitch += 7 * ((multilineVars.currentVoice && multilineVars.currentVoice.octave !== undefined ? multilineVars.currentVoice.octave : multilineVars.octave) ?? 0);
					el.name = letter;
					if (el.accidental)
						el.name = accMap[el.accidental] + el.name;
					// It has its pitch and name now.
					transpose.note(multilineVars, el as TransposablePitch);
					state = 'octave';
					// At this point we have a valid note. The rest is optional. Set the duration in case we don't get one below
					if (canHaveBrokenRhythm && multilineVars.next_note_duration !== 0) {
						el.duration = multilineVars.default_length * multilineVars.next_note_duration;
						multilineVars.next_note_duration = 0;
						durationSetByPreviousNote = true;
					} else
						el.duration = multilineVars.default_length;
					// If the clef is percussion, there is probably some translation of the pitch to a particular drum kit item.
					if ((multilineVars.clef.type === "perc") ||
						(multilineVars.currentVoice?.clef === "perc")) {
						let key = letter;
						if (el.accidental) {
							key = accMap[el.accidental] + key;
						}
						const drummap = tune.formatting.midi?.drummap;
						if (drummap)
						el.midipitch = drummap[key];
					}
				} else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case ',':
				// In the octave state, the note has its pitch and name.
				if (state === 'octave') {el.pitch = (el.pitch as number) - 7; el.name = (el.name as string) + ','; }
				else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case '\'':
				if (state === 'octave') {el.pitch = (el.pitch as number) + 7; el.name = (el.name as string) + "'";  }
				else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case 'x':
			case 'X':
			case 'y':
			case 'z':
			case 'Z':
				if (state === 'startSlur') {
					// A rest letter, which is in the table.
					const rest: NoteRest = { type: rests[line[index] as string] as RestType };
					el.rest = rest;
					// There shouldn't be some of the properties that notes have. If some sneak in due to bad syntax in the abc file,
					// just nix them here.
					delete el.accidental;
					delete el.startSlur;
					delete el.startTie;
					delete el.endSlur;
					delete el.endTie;
					delete el.end_beam;
					// At this point we have a valid note. The rest is optional. Set the duration in case we don't get one below
					if (rest.type.includes('multimeasure')) {
						el.duration = tune.getBarLength();
						rest.text = 1;
						state = 'Zduration';
					} else {
						if (canHaveBrokenRhythm && multilineVars.next_note_duration !== 0) {
							el.duration = multilineVars.default_length * multilineVars.next_note_duration;
							multilineVars.next_note_duration = 0;
							durationSetByPreviousNote = true;
						} else
							el.duration = multilineVars.default_length;
						state = 'duration';
					}
				} else if (isComplete(state)) {el.endChar = index;return el;}
				else return null;
				break;
			case '1':
			case '2':
			case '3':
			case '4':
			case '5':
			case '6':
			case '7':
			case '8':
			case '9':
			case '0':
			case '/':
				if (state === 'octave' || state === 'duration') {
					const fraction = tokenizer.getFraction(line, index);
					//if (!durationSetByPreviousNote)
					// A note or rest has its duration.
					el.duration = (el.duration as number) * fraction.value;
					// TODO-PER: We can test the returned duration here and give a warning if it isn't the one expected.
					el.endChar = fraction.index;
					while (fraction.index < line.length && (tokenizer.isWhiteSpace(line[fraction.index]) || line[fraction.index] === '-')) {
						if (line[fraction.index] === '-')
							el.startTie = {};
						else
							el = addEndBeam(el);
						fraction.index++;
					}
					index = fraction.index-1;
					state = 'broken_rhythm';
				} else if (state === 'sharp2') {
					el.accidental = 'quartersharp';state = 'pitch';
				} else if (state === 'flat2') {
					el.accidental = 'quarterflat';state = 'pitch';
				} else if (state === 'Zduration') {
					const num = tokenizer.getNumber(line, index);
					el.duration = num.num * tune.getBarLength();
					// Only a multi-measure rest gets here.
					(el.rest as NoteRest).text = num.num;
					el.endChar = num.index;
					return el;
				} else return null;
				break;
			case '-':
				if (state === 'startSlur') {
					// This is the first character, so it must have been meant for the previous note. Correct that here.
					tuneBuilder.addTieToLastNote(dottedTie);
					el.endTie = true;
				} else if (state === 'octave' || state === 'duration' || state === 'end_slur') {
					el.startTie = {};
					if (!durationSetByPreviousNote && canHaveBrokenRhythm)
						state = 'broken_rhythm';
					else {
						// Peek ahead to the next character. If it is a space, then we have an end beam.
						if (tokenizer.isWhiteSpace(line[index + 1]))
							addEndBeam(el);
						el.endChar = index+1;
						return el;
					}
				} else if (state === 'broken_rhythm') {el.endChar = index;return el;}
				else return null;
				break;
			case ' ':
			case '\t':
				if (isComplete(state)) {
					el.end_beam = true;
					// look ahead to see if there is a tie
					dottedTie = false;
					do {
						if (line[index] === '.' && line[index+1] === '-') {
							dottedTie = true;
							index++;
						}
						if (line[index] === '-') {
							el.startTie = {};
							if (dottedTie)
								el.startTie.style = "dotted";
						}
						index++;
					} while (index < line.length &&
						(tokenizer.isWhiteSpace(line[index]) || line[index] === '-') ||
						(line[index] === '.' && line[index+1] === '-'));
					el.endChar = index;
					if (!durationSetByPreviousNote && canHaveBrokenRhythm && (line[index] === '<' || line[index] === '>')) {	// TODO-PER: Don't need the test for < and >, but that makes the endChar work out for the regression test.
						index--;
						state = 'broken_rhythm';
					} else
						return el;
				}
				else return null;
				break;
			case '>':
			case '<':
				if (isComplete(state)) {
					if (canHaveBrokenRhythm) {
						const br2 = getBrokenRhythm(line, index) as BrokenRhythm;
						index += br2[0] - 1;	// index gets incremented below, so we'll let that happen
						multilineVars.next_note_duration = br2[2];
						el.duration = br2[1]*(el.duration as number);
						state = 'end_slur';
					} else {
						el.endChar = index;
						return el;
					}
				} else
					return null;
				break;
			default:
				if (isComplete(state)) {
					el.endChar = index;
					return el;
				}
				return null;
		}
		index++;
		if (index === line.length) {
			if (isComplete(state)) {el.endChar = index;return el;}
			else return null;
		}
	}
}

// Null for any other character than `<` and `>`, where it is called.
function getBrokenRhythm(line: string, index: number): BrokenRhythm | null {
	switch (line[index]) {
		case '>':
			if (index < line.length - 2 && line[index + 1] === '>' && line[index + 2] === '>')	// triple >>>
				return [3, 1.875, 0.125];
			else if (index < line.length - 1 && line[index + 1] === '>')	// double >>
				return [2, 1.75, 0.25];
			else
				return [1, 1.5, 0.5];
		case '<':
			if (index < line.length - 2 && line[index + 1] === '<' && line[index + 2] === '<')	// triple <<<
				return [3, 0.125, 1.875];
			else if (index < line.length - 1 && line[index + 1] === '<')	// double <<
				return [2, 0.25, 1.75];
			else
				return [1, 0.5, 1.5];
	}
	return null;
}

function isFirstVoice(): boolean {
	return multilineVars.currentVoice === undefined || (multilineVars.currentVoice.staffNum ===  0 && multilineVars.currentVoice.index ===  0);
}

export default MusicParser;
