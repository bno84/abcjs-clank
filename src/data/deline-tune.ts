import type { ClefProperties, Font, KeySignature, Meter, MusicLine, Staff, TuneLine, Voice, VoiceItemClef, VoiceItemFont, VoiceItemKey, VoiceItemMeter } from './model.ts';

export interface DelineOptions {
	/** Put a `{el_type: "break"}` item where each line ended. */
	lineBreaks?: boolean;
}

/**
 * Join the music lines of a tune into one line per run of music lines, as if
 * the tune had no line breaks. Key, meter, clef and font changes at the start
 * of a joined line become items in its voices.
 */
function delineTune(inputLines: TuneLine[], options?: DelineOptions): TuneLine[] {
	if (!options) options = {};
	const lineBreaks = !!options.lineBreaks;
	const outputLines: TuneLine[] = [];
	// The music line that the following music lines are joined to, while the lines are music.
	let outputLine: MusicLine | null = null;
	const currentMeter: Array<Meter | undefined> = [];
	const currentKey: Array<KeySignature | undefined> = [];
	const currentClef: Array<ClefProperties | undefined> = [];
	const currentVocalFont: Array<Font | undefined> = [];
	const currentGChordFont: Array<Font | undefined> = [];
	const currentTripletFont: Array<Font | undefined> = [];
	const currentAnnotationFont: Array<Font | undefined> = [];
	for (const line of inputLines) {
		const inputLine = cloneLine(line);
		if (inputLine.staff) {
			if (outputLine && !inputLine.vskip) {
				//findMismatchKeys(inputLine, outputLine, ["staff", "staffGroup"], "line", i)
				for (const [s, outputStaff] of outputLine.staff.entries()) {
					// Only the voices of this copy are kept. (Upstream also deleted the
					// changed fields from it, which nothing could see.)
					const inputStaff = inputLine.staff[s];
					if (inputStaff) {
						if (changed(inputStaff.meter, currentMeter[s])) {
							// The meter changed for this line, otherwise it wouldn't have been set
							addMeterToVoices(inputStaff.meter, inputStaff.voices)
							currentMeter[s] = inputStaff.meter;
						}
						if (changed(inputStaff.key, currentKey[s])) {
							addKeyToVoices(inputStaff.key, inputStaff.voices);
							currentKey[s] = inputStaff.key;
						}
						if (inputStaff.title)
							outputStaff.abbrevTitle = inputStaff.title;
						if (changed(inputStaff.clef, currentClef[s])) {
							addClefToVoices(inputStaff.clef, inputStaff.voices);
							currentClef[s] = inputStaff.clef;
						}
						if (changed(inputStaff.vocalfont, currentVocalFont[s])) {
							addFontToVoices(inputStaff.vocalfont, inputStaff.voices, 'vocalfont')
							currentVocalFont[s] = inputStaff.vocalfont;
						}
						if (changed(inputStaff.gchordfont, currentGChordFont[s])) {
							addFontToVoices(inputStaff.gchordfont, inputStaff.voices, 'gchordfont')
							currentGChordFont[s] = inputStaff.gchordfont;
						}
						if (changed(inputStaff.tripletfont, currentTripletFont[s])) {
							addFontToVoices(inputStaff.tripletfont, inputStaff.voices, 'tripletfont')
							currentTripletFont[s] = inputStaff.tripletfont;
						}
						if (changed(inputStaff.annotationfont, currentAnnotationFont[s])) {
							addFontToVoices(inputStaff.annotationfont, inputStaff.voices, 'annotationfont')
							currentAnnotationFont[s] = inputStaff.annotationfont;
						}
					}
					//findMismatchKeys(inputStaff, outputStaff, ["voices", "title", "abbrevTitle", "barNumber", "meter", "key", "clef", "vocalfont", "gchordfont", "tripletfont", "annotationfont"], "staff", i + ' ' + s)
					if (inputStaff) {
						for (const [v, outputVoice] of outputStaff.voices.entries()) {
							const inputVoice = inputStaff.voices[v];
							if (lineBreaks)
								outputVoice.push({el_type: "break"});
							if (inputVoice)
								outputStaff.voices[v] = outputVoice.concat(inputVoice)
						}
					}
				}
			} else {
				for (const [ii, staff] of inputLine.staff.entries()) {
					currentKey[ii] = staff.key;
					currentMeter[ii] = staff.meter;
					currentClef[ii] = staff.clef;
				}
				// copy this because we are going to change it and we don't want to change the original.
				outputLine = cloneMusicLine(inputLine);
				outputLines.push(outputLine);
			}
		} else {
			outputLine = null;
			outputLines.push(inputLine);
		}
	}
	return outputLines;
}
// function findMismatchKeys(input, output, ignore, context, context2) {
// 	if (!input) {
// 		return;
// 	}
// 	var outputKeys = Object.keys(output);
// 	var inputKeys = Object.keys(input);
// 	for (var ii = 0; ii < ignore.length; ii++) {
// 		if (outputKeys.indexOf(ignore[ii]) >= 0) {
// 			outputKeys.splice(outputKeys.indexOf(ignore[ii]), 1);
// 		}
// 		if (inputKeys.indexOf(ignore[ii]) >= 0) {
// 			inputKeys.splice(inputKeys.indexOf(ignore[ii]), 1);
// 		}
// 	}
// 	if (inputKeys.join(",") !== outputKeys.join(",")) {
// 		console.log("keys mismatch "+context + ' ' + context2, input, output);
// 	}
// 	for (var k = 0; k < inputKeys.length; k++) {
// 		var key = inputKeys[k];
// 		if (ignore.indexOf(key) < 0) {
// 			var inputValue = JSON.stringify(input[key], replacer);
// 			var outputValue = JSON.stringify(output[key], replacer);
// 			if (inputValue !== outputValue)
// 				console.log("value mismatch "+context + ' ' + context2 + ' ' + key, inputValue, outputValue)
// 		}
// 	}
// }
function replacer(key: string, value: unknown): unknown {
	// Filtering out properties
	if (key === 'abselem') {
		return 'abselem';
	}
	return value;
}

// These turn the staff's own object into a voice item, so the staff of the
// original line changes too.
function addMeterToVoices(meter: Meter, voices: Voice[]) {
	const item: VoiceItemMeter = Object.assign(meter, { el_type: "meter" as const, startChar: -1, endChar: -1 });
	for (const voice of voices) {
		voice.unshift(item);
	}
}

function addKeyToVoices(key: KeySignature, voices: Voice[]) {
	const item: VoiceItemKey = Object.assign(key, { el_type: "key" as const, startChar: -1, endChar: -1 });
	for (const voice of voices) {
		voice.unshift(item);
	}
}

function addClefToVoices(clef: ClefProperties, voices: Voice[]) {
	const item: VoiceItemClef = Object.assign(clef, { el_type: "clef" as const, startChar: -1, endChar: -1 });
	for (const voice of voices) {
		voice.unshift(item);
	}
}

function addFontToVoices(font: Font, voices: Voice[], type: VoiceItemFont['type']) {
	const item: VoiceItemFont = Object.assign(font, { el_type: "font" as const, type, startChar: -1 as const, endChar: -1 as const });
	for (const voice of voices) {
		voice.unshift(item);
	}
}

function objEqual(input: unknown, output: unknown): boolean {
	if (!input)
		return true; // the default is whatever the old output is.
	const inputValue = JSON.stringify(input, replacer);
	const outputValue = JSON.stringify(output, replacer);
	return inputValue === outputValue;
}

// True when the line sets `input` and it differs from the current value.
function changed<T>(input: T | undefined, current: T | undefined): input is T {
	return !objEqual(input, current);
}

// Copies the line, its staffs and their voice arrays; the voice items are shared.
function cloneLine(line: TuneLine): TuneLine {
	return line.staff ? cloneMusicLine(line) : { ...line };
}

function cloneMusicLine(line: MusicLine): MusicLine {
	return { ...line, staff: line.staff.map(cloneStaff) };
}

function cloneStaff(staff: Staff): Staff {
	return { ...staff, voices: staff.voices.map(voice => voice.slice()) };
}

export default delineTune;
