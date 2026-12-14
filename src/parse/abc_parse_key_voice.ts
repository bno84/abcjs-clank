import parseDirective from './abc_parse_directive.ts';
import transpose from './abc_transpose.ts';
import { peekToken, shiftToken } from './abc_tokenizer.ts';
import type Tokenizer from './abc_tokenizer.ts';
import type { Token } from './abc_tokenizer.ts';
import type { ClefType, KeyAccidentalName, KeyRoot, Mode } from '../data/model.ts';
import type { CurrentVoice, MultilineVars, ParseKey, ParseKeyAccidental, StaffInfo, StandardKey, VoiceInfo, Warn } from './parse-state.ts';

/** The part of the tune builder (tune-builder.js) that this module calls. */
interface VoiceSwitcher {
	/** Makes the voice current; returns whether it needs a new line. */
	setCurrentVoice(staffNum: number, voiceNum: number, name: string): boolean;
}

/** What parseKey found. */
export interface KeyFound {
	foundKey?: true;
	foundClef?: true;
}

// The parser's state, from initialize.
let tokenizer: Tokenizer;
let warn: Warn;
let multilineVars: MultilineVars;
let tuneBuilder: VoiceSwitcher;
function initialize(tokenizer_: Tokenizer, warn_: Warn, multilineVars_: MultilineVars, tune_: unknown, tuneBuilder_: VoiceSwitcher): void {
	tokenizer = tokenizer_;
	warn = warn_;
	multilineVars = multilineVars_;
	tuneBuilder = tuneBuilder_;
}

function standardKey(keyName: string, root: KeyRoot, acc: KeyAccidentalName, localTranspose?: number): StandardKey {
	return transpose.keySignature(multilineVars, keyName, root, acc, localTranspose);
}

// The clef names, with the clef drawn, the line it is on, and the staff position of the middle line.
const clefLines: Record<string, { clef: ClefType; pitch?: number; mid: number }> = {
	'treble': { clef: 'treble', pitch: 4, mid: 0 },
	'treble+8': { clef: 'treble+8', pitch: 4, mid: 0 },
	'treble-8': { clef: 'treble-8', pitch: 4, mid: 0 },
	'treble^8': { clef: 'treble+8', pitch: 4, mid: 0 },
	'treble_8': { clef: 'treble-8', pitch: 4, mid: 0 },
	'treble1': { clef: 'treble', pitch: 2, mid: 2 },
	'treble2': { clef: 'treble', pitch: 4, mid: 0 },
	'treble3': { clef: 'treble', pitch: 6, mid: -2 },
	'treble4': { clef: 'treble', pitch: 8, mid: -4 },
	'treble5': { clef: 'treble', pitch: 10, mid: -6 },
	'perc': { clef: 'perc', pitch: 6, mid: 0 },
	'none': { clef: 'none', mid: 0 },
	'bass': { clef: 'bass', pitch: 8, mid: -12 },
	'bass+8': { clef: 'bass+8', pitch: 8, mid: -12 },
	'bass-8': { clef: 'bass-8', pitch: 8, mid: -12 },
	'bass^8': { clef: 'bass+8', pitch: 8, mid: -12 },
	'bass_8': { clef: 'bass-8', pitch: 8, mid: -12 },
	'bass+16': { clef: 'bass', pitch: 8, mid: -12 },
	'bass-16': { clef: 'bass', pitch: 8, mid: -12 },
	'bass^16': { clef: 'bass', pitch: 8, mid: -12 },
	'bass_16': { clef: 'bass', pitch: 8, mid: -12 },
	'bass1': { clef: 'bass', pitch: 2, mid: -6 },
	'bass2': { clef: 'bass', pitch: 4, mid: -8 },
	'bass3': { clef: 'bass', pitch: 6, mid: -10 },
	'bass4': { clef: 'bass', pitch: 8, mid: -12 },
	'bass5': { clef: 'bass', pitch: 10, mid: -14 },
	'tenor': { clef: 'alto', pitch: 8, mid: -8 },
	'tenor1': { clef: 'alto', pitch: 2, mid: -2 },
	'tenor2': { clef: 'alto', pitch: 4, mid: -4 },
	'tenor3': { clef: 'alto', pitch: 6, mid: -6 },
	'tenor4': { clef: 'alto', pitch: 8, mid: -8 },
	'tenor5': { clef: 'alto', pitch: 10, mid: -10 },
	'alto': { clef: 'alto', pitch: 6, mid: -6 },
	'alto1': { clef: 'alto', pitch: 2, mid: -2 },
	'alto2': { clef: 'alto', pitch: 4, mid: -4 },
	'alto3': { clef: 'alto', pitch: 6, mid: -6 },
	'alto4': { clef: 'alto', pitch: 8, mid: -8 },
	'alto5': { clef: 'alto', pitch: 10, mid: -10 },
	'alto+8': { clef: 'alto+8', pitch: 6, mid: -6 },
	'alto-8': { clef: 'alto-8', pitch: 6, mid: -6 },
	'alto^8': { clef: 'alto+8', pitch: 6, mid: -6 },
	'alto_8': { clef: 'alto-8', pitch: 6, mid: -6 }
};

function calcMiddle(clef: string, oct: number): number {
	const value = clefLines[clef];
	const mid = value ? value.mid : 0;
	return mid+oct;
}

/** Turns a clef as written, such as "bass3", into the clef drawn and its line. */
function fixClef(clef: { type: string; clefPos?: number | undefined }): void {
	const value = clefLines[clef.type];
	if (value) {
		clef.clefPos = value.pitch;
		clef.type = value.clef;
	}
}

/** Copies a key and its accidentals. The implied naturals are not copied. */
function deepCopyKey(key: ParseKey): ParseKey;
function deepCopyKey(key: StandardKey): StandardKey;
function deepCopyKey(key: StandardKey): StandardKey {
	const ret: StandardKey = { accidentals: [], root: key.root, acc: key.acc, mode: key.mode };
	key.accidentals.forEach(function(k) {
	ret.accidentals.push(Object.assign({},k));
	});
	if (key.explicitAccidentals) {
		const explicitAccidentals: ParseKeyAccidental[] = [];
		ret.explicitAccidentals = explicitAccidentals;
		key.explicitAccidentals.forEach(function(k) {
			explicitAccidentals.push(Object.assign({},k));
		});
	}
	return ret;
}

function setVoiceKey() {
	if (multilineVars.currentVoice)
		multilineVars.currentVoice.key = deepCopyKey(multilineVars.key);
}

const pitches: Record<string, number> = {A: 5, B: 6, C: 0, D: 1, E: 2, F: 3, G: 4, a: 12, b: 13, c: 7, d: 8, e: 9, f: 10, g: 11};

// The accidentals' notes are letters, which are all in pitches, and they get a
// position first. The `?? NaN` below give what upstream computed with undefined.

/** Sets the staff positions of the key's accidentals and implied naturals for the clef. */
function addPosToKey(clef: { verticalPos: number }, key: StandardKey): void {
	// Shift the key signature from the treble positions to whatever position is needed for the clef.
	// This may put the key signature unnaturally high or low, so if it does, then shift it.
	const mid = clef.verticalPos;
	key.accidentals.forEach(function(acc) {
		let pitch = pitches[acc.note] ?? NaN;
		pitch = pitch - mid;
		acc.verticalPos = pitch;
	});
	if (key.impliedNaturals)
		key.impliedNaturals.forEach(function(acc) {
			let pitch = pitches[acc.note] ?? NaN;
			pitch = pitch - mid;
			acc.verticalPos = pitch;
		});

	if (mid < -10) {
		key.accidentals.forEach(function(acc) {
			acc.verticalPos = (acc.verticalPos ?? NaN) - 7;
			if (acc.verticalPos >= 11 || (acc.verticalPos === 10 && acc.acc === 'flat'))
				acc.verticalPos -= 7;
			if (acc.note === 'A' && acc.acc === 'sharp' )
				acc.verticalPos -=7;
			if ((acc.note === 'G' || acc.note === 'F') && acc.acc === 'flat' )
				acc.verticalPos -=7;
		});
		if (key.impliedNaturals)
			key.impliedNaturals.forEach(function(acc) {
				acc.verticalPos = (acc.verticalPos ?? NaN) - 7;
				if (acc.verticalPos >= 11 || (acc.verticalPos === 10 && acc.acc === 'flat'))
					acc.verticalPos -= 7;
				if (acc.note === 'A' && acc.acc === 'sharp' )
					acc.verticalPos -=7;
				if ((acc.note === 'G' || acc.note === 'F') && acc.acc === 'flat' )
					acc.verticalPos -=7;
			});
	} else if (mid < -4) {
		key.accidentals.forEach(function(acc) {
			acc.verticalPos = (acc.verticalPos ?? NaN) - 7;
			if (mid === -8 && (acc.note === 'f' || acc.note === 'g') && acc.acc === 'sharp' )
				acc.verticalPos -=7;
		});
		if (key.impliedNaturals)
			key.impliedNaturals.forEach(function(acc) {
				acc.verticalPos = (acc.verticalPos ?? NaN) - 7;
				if (mid === -8 && (acc.note === 'f' || acc.note === 'g') && acc.acc === 'sharp' )
					acc.verticalPos -=7;
			});
	} else if (mid >= 7) {
		key.accidentals.forEach(function(acc) {
			acc.verticalPos = (acc.verticalPos ?? NaN) + 7;
		});
		if (key.impliedNaturals)
			key.impliedNaturals.forEach(function(acc) {
				acc.verticalPos = (acc.verticalPos ?? NaN) + 7;
			});
	}
}

/** A copy of the key with the staff positions for the clef. The accidentals are shared with `key`, and get the positions too. */
function fixKey<K extends StandardKey>(clef: { verticalPos: number }, key: K): K {
	const fixedKey = Object.assign({},key);
	addPosToKey(clef, fixedKey);
	return fixedKey;
}

function parseMiddle(str: string): { mid: number; str: string } {
	let i = 0;
	let p = str[i++];
	if (p === '^' || p === '_')
		p = str[i++];
  let mid = p === undefined ? undefined : pitches[p];
	if (mid === undefined)
		mid = 6; // If a legal middle note wasn't received, just ignore it.
	for ( ; i < str.length; i++) {
		if (str[i] === ',') mid -= 7;
		else if (str[i] === "'") mid += 7;
		else break;
	}
	return { mid: mid - 6, str: str.substring(i) };	// We get the note in the middle of the staff. We want the note that appears as the first ledger line below the staff.
}

// Puts the accidentals in the octave that a key signature draws them in.
function normalizeAccidentals(accs: ParseKeyAccidental[]): void {
	for (const acc of accs) {
		if (acc.note === 'b')
			acc.note = 'B';
		else if (acc.note === 'a')
			acc.note = 'A';
		else if (acc.note === 'F')
			acc.note = 'f';
		else if (acc.note === 'E')
			acc.note = 'e';
		else if (acc.note === 'D')
			acc.note = 'd';
		else if (acc.note === 'C')
			acc.note = 'c';
		else if (acc.note === 'G' && acc.acc === 'sharp')
			acc.note = 'g';
		else if (acc.note === 'g' && acc.acc === 'flat')
			acc.note = 'G';
	}
}

function parseKey(str: string, isInline: boolean): KeyFound	// (and clef)
{
	// returns:
	//		{ foundClef: true, foundKey: true }
	// Side effects:
	//		calls warn() when there is a syntax error
	//		sets these members of multilineVars:
	//			clef
	//			key
	//			style
	//
	// The format is:
	// K: [⟨key⟩] [⟨modifiers⟩*]
	// modifiers are any of the following in any order:
	//  [⟨clef⟩] [middle=⟨pitch⟩] [transpose=[-]⟨number⟩] [stafflines=⟨number⟩] [staffscale=⟨number⟩][style=⟨style⟩]
	// key is none|HP|Hp|⟨specified_key⟩
	// clef is [clef=] [⟨clef type⟩] [⟨line number⟩] [+8|-8]
	// specified_key is ⟨pitch⟩[#|b][mode(first three chars are significant)][accidentals*]
	if (str.length === 0) {
		// an empty K: field is the same as K:none
		str = 'none';
	}
	const tokens = tokenizer.tokenize(str, 0, str.length);
	const ret: KeyFound = {};

	// Be sure that a key was passed in
	if (tokens.length === 0) {
		warn("Must pass in key signature.", str, 0);
		return ret;
	}

	// first the key
	switch (peekToken(tokens).token) {
		case 'HP':
			parseDirective.addDirective("bagpipes");
			multilineVars.key = { root: "HP", accidentals: [], acc: "", mode: "" };
			ret.foundKey = true;
			tokens.shift();
			if (!isInline) {
				multilineVars.globalKey = deepCopyKey(multilineVars.key);
			}
			setVoiceKey();
			break;
		case 'Hp':
			parseDirective.addDirective("bagpipes");
			multilineVars.key = { root: "Hp", accidentals: [{acc: 'natural', note: 'g'}, {acc: 'sharp', note: 'f'}, {acc: 'sharp', note: 'c'}], acc: "", mode: "" };
			ret.foundKey = true;
			tokens.shift();
			if (!isInline) {
				multilineVars.globalKey = deepCopyKey(multilineVars.key);
			}
			setVoiceKey();
			break;
		case 'none':
			// we got the none key - that's the same as C to us
			multilineVars.key = { root: "none", accidentals: [], acc: "", mode: "" };
			ret.foundKey = true;
			tokens.shift();
			if (!isInline) {
				multilineVars.globalKey = deepCopyKey(multilineVars.key);
			}
			setVoiceKey();
			break;
		default: {
			const retPitch = tokenizer.getKeyPitch(peekToken(tokens).token);
			// Here and below, there is a token exactly when len > 0.
			if (retPitch.token !== undefined) {
				ret.foundKey = true;
				let acc: KeyAccidentalName = "";
				let mode: Mode = "";
				// The accidental and mode might be attached to the pitch, so we might want to just remove the first character.
				const first = peekToken(tokens);
				if (first.token.length > 1)
					first.token = first.token.substring(1);
				else
					tokens.shift();
				let key: string = retPitch.token;
				// We got a pitch to start with, so we might also have an accidental and a mode
				if (tokens.length > 0) {
					const retAcc = tokenizer.getSharpFlat(peekToken(tokens).token);
					if (retAcc.token !== undefined) {
						const accToken = peekToken(tokens);
						if (accToken.token.length > 1)
							accToken.token = accToken.token.substring(1);
						else
							tokens.shift();
						key += retAcc.token;
						acc = retAcc.token;
					}
					if (tokens.length > 0) {
						const retMode = tokenizer.getMode(peekToken(tokens).token);
						if (retMode.token !== undefined) {
							tokens.shift();
							key += retMode.token;
							mode = retMode.token;
						}
					}
					// Upstream checks here that the key is supported ("Unsupported key signature"), but
					// standardKey never returns undefined: an unknown key keeps the current one.
					// The call stays for its side effects on the transposition.
					standardKey(key, retPitch.token, acc, 0);
				}
				// We need to do a deep copy because we are going to modify it
				const oldKey = deepCopyKey(multilineVars.key);
				// The notes of the old key's accidentals; null once the new key has the same note.
				const oldNotes: Array<string | null> = oldKey.accidentals.map(function(a) { return a.note; });
				//TODO-PER: HACK! To get the local transpose to work, the transposition is done for each line. This caused the global transposition variable to be factored in twice, so, instead of rewriting that right now, I'm just subtracting one of them here.
				const keyCompensate = !isInline && multilineVars.globalTranspose ? -multilineVars.globalTranspose : 0;
				//console.log("parse", JSON.stringify(multilineVars), isInline)
				let savedOrigKey;
				if (isInline)
					savedOrigKey = multilineVars.globalTransposeOrigKeySig
				const newKey = deepCopyKey(standardKey(key, retPitch.token, acc, keyCompensate));
				if (isInline)
					multilineVars.globalTransposeOrigKeySig = savedOrigKey
				multilineVars.key = Object.assign(newKey, { mode: mode });
				if (multilineVars.keywarn !== false) {
					// Add natural in all places that the old key had an accidental.
					let kk;
					for (const newAcc of multilineVars.key.accidentals) {
						for (kk = 0; kk < oldNotes.length; kk++) {
							const oldNote = oldNotes[kk];
							if (oldNote && newAcc.note.toLowerCase() === oldNote.toLowerCase())
								oldNotes[kk] = null;
						}
					}
					for (const oldNote of oldNotes) {
						if (oldNote) {
							if (!multilineVars.key.impliedNaturals)
								multilineVars.key.impliedNaturals = [];
							multilineVars.key.impliedNaturals.push({ acc: 'natural', note: oldNote });
						}
					}
				}
				if (!isInline) {
					multilineVars.globalKey = deepCopyKey(multilineVars.key);
				}
				setVoiceKey();
			}
			break;
		}
	}

	// There are two special cases of deprecated syntax. Ignore them if they occur
	if (tokens.length === 0) return ret;
	if (peekToken(tokens).token === 'exp') tokens.shift();
	if (tokens.length === 0) return ret;
	if (peekToken(tokens).token === 'oct') tokens.shift();

	// now see if there are extra accidentals
	if (tokens.length === 0) return ret;
	const accs = tokenizer.getKeyAccidentals2(tokens);
	if (accs.warn)
		warn(accs.warn, str, 0);
	// If we have extra accidentals, first replace ones that are of the same pitch before adding them to the end.
	if (accs.accs) {
		if (!ret.foundKey) {		// if there are only extra accidentals, make sure this is set.
			ret.foundKey = true;
			multilineVars.key = { root: "none", acc: "", mode: "", accidentals: [] };
		}
		normalizeAccidentals(accs.accs);
		for (const extra of accs.accs) {
			let found = false;
			for (const keyAcc of multilineVars.key.accidentals) {
				if (keyAcc.note === extra.note) {
					found = true;
					if (keyAcc.acc !== extra.acc) {
						// If the accidental is different, then replace it. If it is the same, then the declaration was redundant, so just ignore it.
						keyAcc.acc = extra.acc;
						if (!multilineVars.key.explicitAccidentals)
							multilineVars.key.explicitAccidentals = [];
						multilineVars.key.explicitAccidentals.push(extra);
					}
					break;
				}
			}
			if (!found) {
				if (!multilineVars.key.explicitAccidentals)
					multilineVars.key.explicitAccidentals = [];
				multilineVars.key.explicitAccidentals.push(extra);
				multilineVars.key.accidentals.push(extra);
				const impliedNaturals = multilineVars.key.impliedNaturals;
				if (impliedNaturals) {
					for (let kkk = 0; kkk < impliedNaturals.length; kkk++) {
						if (impliedNaturals[kkk]?.note === extra.note)
							impliedNaturals.splice(kkk, 1);
					}
				}
			}
		}
		if (!isInline) {
			multilineVars.globalKey = deepCopyKey(multilineVars.key);
		}
		setVoiceKey();
	}

	// Now see if any optional parameters are present. They have the form "key=value", except that "clef=" is optional
	let token: Token;
	let value: Token;
	while (tokens.length > 0) {
		switch (peekToken(tokens).token) {
			case "m":
			case "middle": {
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after middle", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after middle", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after middle=", str, 0); return ret; }
				const pitch = tokenizer.getPitchFromTokens(tokens);
				if (pitch.warn)
					warn(pitch.warn, str, 0);
				if (pitch.position)
					multilineVars.clef.verticalPos = pitch.position - 6;	// we get the position from the middle line, but want to offset it to the first ledger line.
				break;
			}
			case "transpose":
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after transpose", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after transpose", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after transpose=", str, 0); return ret; }
				value = peekToken(tokens);
				if (value.type !== 'number') { warn("Expected number after transpose", str, value.start); break; }
				multilineVars.clef.transpose = value.intt;
				tokens.shift();
				break;
			case "stafflines":
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after stafflines", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after stafflines", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after stafflines=", str, 0); return ret; }
				value = peekToken(tokens);
				if (value.type !== 'number') { warn("Expected number after stafflines", str, value.start); break; }
				multilineVars.clef.stafflines = value.intt;
				tokens.shift();
				break;
			case "staffscale":
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after staffscale", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after staffscale", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after staffscale=", str, 0); return ret; }
				value = peekToken(tokens);
				if (value.type !== 'number') { warn("Expected number after staffscale", str, value.start); break; }
				multilineVars.clef.staffscale = value.floatt;
				tokens.shift();
				break;
			case "octave":
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after octave", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after octave", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after octave=", str, 0); return ret; }
				value = peekToken(tokens);
				if (value.type !== 'number') { warn("Expected number after octave", str, value.start); break; }
				multilineVars.octave = value.intt;
				tokens.shift();
				break;
			case "style":
				tokens.shift();
				if (tokens.length === 0) { warn("Expected = after style", str, 0); return ret; }
				token = shiftToken(tokens);
				if (token.token !== "=") { warn("Expected = after style", str, token.start); break; }
				if (tokens.length === 0) { warn("Expected parameter after style=", str, 0); return ret; }
				value = peekToken(tokens);
				switch (value.token) {
					case "normal":
					case "harmonic":
					case "rhythm":
					case "x":
					case "triangle":
						multilineVars.style = value.token;
						tokens.shift();
						break;
					default:
						warn("error parsing style element: " + value.token, str, value.start);
						break;
				}
				break;
			case "clef":
			case "treble":
			case "bass":
			case "alto":
			case "tenor":
			case "perc":
			case "none": {
				// "clef=" is optional: then the clef name follows.
				if (peekToken(tokens).token === "clef") {
					tokens.shift();
					if (tokens.length === 0) { warn("Expected = after clef", str, 0); return ret; }
					token = shiftToken(tokens);
					if (token.token !== "=") { warn("Expected = after clef", str, token.start); break; }
					if (tokens.length === 0) { warn("Expected parameter after clef=", str, 0); return ret; }
				}
				// clef is [clef=] [⟨clef type⟩] [⟨line number⟩] [+8|-8]
				const clef = shiftToken(tokens);
				switch (clef.token) {
					case 'treble':
					case 'tenor':
					case 'alto':
					case 'bass':
					case 'perc':
					case 'none':
						break;
					case 'C': clef.token = 'alto'; break;
					case 'F': clef.token = 'bass'; break;
					case 'G': clef.token = 'treble'; break;
					case 'c': clef.token = 'alto'; break;
					case 'f': clef.token = 'bass'; break;
					case 'g': clef.token = 'treble'; break;
					default:
						warn("Expected clef name. Found " + clef.token, str, clef.start);
						break;
				}
				if (tokens.length > 0 && peekToken(tokens).type === 'number') {
					clef.token += peekToken(tokens).token;
					tokens.shift();
				}
				if (tokens.length > 1 && ['-', '+', '^', '_'].includes(peekToken(tokens).token) && (tokens[1] as Token).token === '8') {
					clef.token += peekToken(tokens).token + (tokens[1] as Token).token;
					tokens.shift();
					tokens.shift();
				}
				multilineVars.clef = {type: clef.token, verticalPos: calcMiddle(clef.token, 0)};
				if (multilineVars.currentVoice && multilineVars.currentVoice.transpose !== undefined)
					multilineVars.clef.transpose = multilineVars.currentVoice.transpose;
				ret.foundClef = true;
				break;
			}
			default:
				warn("Unknown parameter: " + peekToken(tokens).token, str, peekToken(tokens).start);
				tokens.shift();
		}
	}
	return ret;
}

// parseVoice makes the voice, and parseVoice or %%score give it a staff and an index.
function setCurrentVoice(id: string): boolean | undefined {
	// Every voice gets its staff and index from its V: line or %%score before it becomes current.
	const currentVoice = multilineVars.voices[id] as CurrentVoice
	if (multilineVars.currentVoice) {
		if (multilineVars.currentVoice.index === currentVoice.index && multilineVars.currentVoice.staffNum === currentVoice.staffNum)
			return // there was no change so don't reset it.
	}
	multilineVars.currentVoice = currentVoice;
	if (currentVoice.key)
		multilineVars.key = deepCopyKey(currentVoice.key);
	else if (multilineVars.globalKey)
		multilineVars.key = deepCopyKey(multilineVars.globalKey);
	return tuneBuilder.setCurrentVoice(currentVoice.staffNum, currentVoice.index, id);
}

/** The fields of a V: line that go to its staff. */
interface VoiceStaffInfo {
	startStaff: boolean;
	clef?: string;
	verticalPos?: number;
	staves?: string;
	brace?: string;
	bracket?: string;
	name?: string;
	subname?: string;
	spacing?: string;
}

/** The voice properties that are numbers. */
type NumericVoiceProperty = 'scale' | 'transpose' | 'stafflines' | 'staffscale' | 'octave' | 'volume';

/**
 * Parses a V: line from `line[i]` up to `line[e]`, and makes the voice
 * current. Returns whether the voice needs a new line, or undefined when it
 * already was current or has no id.
 */
function parseVoice(line: string, i: number, e: number): boolean | undefined {
	//First truncate the string to the first non-space character after V: through either the
	//end of the line or a % character. Then remove trailing spaces, too.
	const ret = tokenizer.getMeat(line, i, e);
	let start = ret.start;
	const end = ret.end;
	//The first thing on the line is the ID. It can be any non-space string and terminates at the
	//first space.
	const id = tokenizer.getToken(line, start, end);
	if (id.length === 0) {
		warn("Expected a voice id", line, start);
		return;
	}
	let isNew = false;
	let voice = multilineVars.voices[id];
	if (voice === undefined) {
		voice = {};
		multilineVars.voices[id] = voice;
		isNew = true;
		if (multilineVars.score_is_present)
			warn("Can't have an unknown V: id when the %score directive is present", line, start);
	}
	start += id.length;
	start += tokenizer.eatWhiteSpace(line, start);

	const staffInfo: VoiceStaffInfo = {startStaff: isNew};
	// Upstream also checks for a `warn` from getVoiceToken in these functions, which it never returns.
	// The value after a property name, or undefined after a warning.
	const readStaffInfoToken = function(name: string): string | undefined {
		const attr = tokenizer.getVoiceToken(line, start, end);
		let value: string | undefined;
		if (attr.err !== undefined)
			warn("Expected value for " + name + " in voice: " + attr.err, line, start);
		else if (attr.token.length === 0 && line[start] !== '"')
			warn("Expected value for " + name + " in voice", line, start);
		else
			value = attr.token;
		start += attr.len;
		return value;
	};
	const addNextTokenToStaffInfo = function(name: 'clef' | 'staves' | 'brace' | 'bracket' | 'name' | 'subname' | 'spacing') {
		const value = readStaffInfoToken(name);
		if (value !== undefined)
			staffInfo[name] = value;
	};
	// Upstream also has a `type` parameter, which every call sets to 'number'.
	const addNextTokenToVoiceInfo = function(voice: VoiceInfo, name: NumericVoiceProperty) {
		const attr = tokenizer.getVoiceToken(line, start, end);
		if (attr.err !== undefined)
			warn("Expected value for " + name + " in voice: " + attr.err, line, start);
		else if (attr.token.length === 0 && line[start] !== '"')
			warn("Expected value for " + name + " in voice", line, start);
		else {
			voice[name] = parseFloat(attr.token);
		}
		start += attr.len;
	};
	// Unlike the other functions, this one does not move past a value that it returns, so the main loop reads the value again.
	// Upstream also has a `type` parameter, for a number, which no call uses.
	const getNextToken = function(name: string): string | undefined {
		const attr = tokenizer.getVoiceToken(line, start, end);
		if (attr.err !== undefined)
			warn("Expected value for " + name + " in voice: " + attr.err, line, start);
		else if (attr.token.length === 0 && line[start] !== '"')
			warn("Expected value for " + name + " in voice", line, start);
		else {
			return attr.token;
		}
		start += attr.len;
		return undefined;
	};
	const addNextNoteTokenToVoiceInfo = function(voice: VoiceInfo, name: 'scoreTranspose') {
		const noteToTransposition: Record<string, number> = {
			"_B": 2,
			"_E": 9,
			"_b": -10,
			"_e": -3
		};
		const attr = tokenizer.getVoiceToken(line, start, end);
		if (attr.err !== undefined)
			warn("Expected one of (_B, _E, _b, _e) for " + name + " in voice: " + attr.err, line, start);
		else if (attr.token.length === 0 && line[start] !== '"')
			warn("Expected one of (_B, _E, _b, _e) for " + name + " in voice", line, start);
		else {
			const t = noteToTransposition[attr.token];
			if (!t)
				warn("Expected one of (_B, _E, _b, _e) for " + name + " in voice", line, start);
			else
				voice[name] = t;
		}
		start += attr.len;
	};

	//Then the following items can occur in any order:
	while (start < end) {
		const token = tokenizer.getVoiceToken(line, start, end);
		start += token.len;

		// Upstream reports a `warn` from getVoiceToken here, which it never returns.
		{
			let attr;
			switch (token.token) {
				case 'clef':
				case 'cl': {
					addNextTokenToStaffInfo('clef');
					// TODO-PER: check for a legal clef; do octavizing
					let oct = 0;
//							for (var ii = 0; ii < staffInfo.clef.length; ii++) {
//								if (staffInfo.clef[ii] === ',') oct -= 7;
//								else if (staffInfo.clef[ii] === "'") oct += 7;
//							}
					if (staffInfo.clef !== undefined) {
					  staffInfo.clef = staffInfo.clef.replace(/[',]/g, ""); //'//comment for emacs formatting of regexp
						if (staffInfo.clef.indexOf('+16') !== -1) {
							oct += 14;
							staffInfo.clef = staffInfo.clef.replace('+16', '');
						}
						staffInfo.verticalPos = calcMiddle(staffInfo.clef, oct);
					}
					break;
				}
				case 'treble':
				case 'bass':
				case 'tenor':
				case 'alto':
				case 'perc':
				case 'none':
				case 'treble\'':
				case 'bass\'':
				case 'tenor\'':
				case 'alto\'':
				case 'none\'':
				case 'treble\'\'':
				case 'bass\'\'':
				case 'tenor\'\'':
				case 'alto\'\'':
				case 'none\'\'':
				case 'treble,':
				case 'bass,':
				case 'tenor,':
				case 'alto,':
				case 'none,':
				case 'treble,,':
				case 'bass,,':
				case 'tenor,,':
				case 'alto,,':
				case 'none,,':
				case 'treble+8': // MAE 26 May 2025 Start of additional clefs
				case 'treble-8':
				case 'treble^8':
				case 'treble_8':
				case 'treble1':
				case 'treble2':
				case 'treble3':
				case 'treble4':
				case 'treble5':
				case 'bass+8':
				case 'bass-8':
				case 'bass^8':
				case 'bass_8':
				case 'bass+16':
				case 'bass-16':
				case 'bass^16':
				case 'bass_16':
				case 'bass1':
				case 'bass2':
				case 'bass3':
				case 'bass4':
				case 'bass5':
				case 'tenor1':
				case 'tenor2':
				case 'tenor3':
				case 'tenor4':
				case 'tenor5':
				case 'alto1':
				case 'alto2':
				case 'alto3':
				case 'alto4':
				case 'alto5':
				case 'alto+8':
				case 'alto-8':
				case 'alto^8':
				case 'alto_8': {
// MAE 26 May 2025 End of additional clefs

					// TODO-PER: handle the octave indicators on the clef by changing the middle property
					const oct2 = 0;
					staffInfo.clef = token.token.replace(/[',]/g, ""); //'//comment for emacs formatting of regexp
					staffInfo.verticalPos = calcMiddle(staffInfo.clef, oct2);
					voice.clef = token.token;
					break;
				}
				case 'staves':
				case 'stave':
				case 'stv':
					addNextTokenToStaffInfo('staves');
					break;
				case 'brace':
				case 'brc':
					addNextTokenToStaffInfo('brace');
					break;
				case 'bracket':
				case 'brk':
					addNextTokenToStaffInfo('bracket');
					break;
				case 'name':
				case 'nm':
					addNextTokenToStaffInfo('name');
					break;
				case 'subname':
				case 'sname':
				case 'snm':
					addNextTokenToStaffInfo('subname');
					break;
				case 'merge':
					staffInfo.startStaff = false;
					break;
				case 'stem':
				case 'stems':
					attr = tokenizer.getVoiceToken(line, start, end);
					if (attr.err !== undefined)
						warn("Expected value for stems in voice: " + attr.err, line, start);
					else if (attr.token === 'up' || attr.token === 'down')
						voice.stem = attr.token;
					else
						warn("Expected up or down for voice stem", line, start);
					start += attr.len;
					break;
				case 'up':
				case 'down':
					voice.stem = token.token;
					break;
				case 'middle':
				case 'm': {
					const middle = readStaffInfoToken('verticalPos');
					if (middle !== undefined) // without a value, keep the clef's
						staffInfo.verticalPos = parseMiddle(middle).mid;
					break;
				}
				case 'gchords':
				case 'gch':
					voice.suppressChords = true;
					// gchords can stand on its own, or it could be gchords=0.
					attr = tokenizer.getVoiceToken(line, start, end);
					if (attr.token === "0")
						start = start + attr.len;
					break;
				case 'space':
				case 'spc':
					addNextTokenToStaffInfo('spacing');
					break;
				case 'scale':
					addNextTokenToVoiceInfo(voice, 'scale');
					break;
				case 'score':
					addNextNoteTokenToVoiceInfo(voice, 'scoreTranspose');
					break;
				case 'transpose':
					addNextTokenToVoiceInfo(voice, 'transpose');
					break;
				case 'stafflines':
					addNextTokenToVoiceInfo(voice, 'stafflines');
					break;
				case 'staffscale':
					// TODO-PER: This is passed to the engraver, but the engraver ignores it.
					addNextTokenToVoiceInfo(voice, 'staffscale');
					break;
				case 'octave':
					addNextTokenToVoiceInfo(voice, 'octave');
					break;
				case 'volume':
					// TODO-PER: This is accepted, but not implemented, yet.
					addNextTokenToVoiceInfo(voice, 'volume');
					break;
				case 'cue': {
					// TODO-PER: This is accepted, but not implemented, yet.
					const cue = getNextToken('cue');
					if (cue === 'on')
						voice.scale = 0.6;
					else voice.scale = 1;
					break;
				}
				case "style":
					attr = tokenizer.getVoiceToken(line, start, end);
					if (attr.err !== undefined)
						warn("Expected value for style in voice: " + attr.err, line, start);
					else if (attr.token === 'normal' || attr.token === 'harmonic' || attr.token === 'rhythm' || attr.token === 'x' || attr.token === 'triangle')
						voice.style = attr.token;
					else
						warn("Expected one of [normal, harmonic, rhythm, x, triangle] for voice style", line, start);
					start += attr.len;
					break;
				// default:
				// Use this to find V: usages that aren't handled.
				// 	console.log("parse voice", token, tune.metaText.title);
			}
		}
		start += tokenizer.eatWhiteSpace(line, start);
	}

	// now we've filled up staffInfo, figure out what to do with this voice
	// TODO-PER: It is unclear from the standard and the examples what to do with brace, bracket, and staves, so they are ignored for now.
	if (staffInfo.startStaff || multilineVars.staves.length === 0) {
		const newStaff: StaffInfo = {index: multilineVars.staves.length, meter: multilineVars.origMeter};
		multilineVars.staves.push(newStaff);
		if (!multilineVars.score_is_present)
			newStaff.numVoices = 0;
	}
	if (voice.staffNum === undefined) {
		// store where to write this for quick access later.
		voice.staffNum = multilineVars.staves.length-1;
		let vi = 0;
		for(const v in multilineVars.voices) {
			if(Object.hasOwn(multilineVars.voices, v)) {
				if (multilineVars.voices[v]?.staffNum === voice.staffNum)
					vi++;
			}
		}
		voice.index = vi-1;
	}
	const s = multilineVars.staves[voice.staffNum] as StaffInfo; // the staffs are made before their voices
	// Without %%score, the staff is made above with a count.
	if (!multilineVars.score_is_present)
		s.numVoices = (s.numVoices as number) + 1;
	// A clef always comes with its position.
	if (staffInfo.clef) s.clef = {type: staffInfo.clef, verticalPos: staffInfo.verticalPos as number};
	if (staffInfo.spacing) s.spacing_below_offset = staffInfo.spacing;
	if (staffInfo.verticalPos) s.verticalPos = staffInfo.verticalPos;

	if (staffInfo.name) {if (s.name) s.name.push(staffInfo.name); else s.name = [ staffInfo.name ];}
	if (staffInfo.subname) {if (s.subname) s.subname.push(staffInfo.subname); else s.subname = [ staffInfo.subname ];}

	return setCurrentVoice(id);
}

const parseKeyVoice = { initialize, standardKey, fixClef, deepCopyKey, addPosToKey, fixKey, parseKey, parseVoice };

export default parseKeyVoice;
