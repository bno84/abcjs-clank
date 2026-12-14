//    wrap_lines.ts: does line wrap on an already parsed tune.

import type { Tune } from '../data/abc_tune.ts';
import type { KeySignature, LineBreakSection, LineBreakSectionMusic, MusicLine, Staff, TuneLine, Voice } from '../data/model.ts';

/**
 * The widths of the measures in a run of music lines, as the engraver
 * measures them (`getMeasureWidths`) for the `wrap` option.
 */
export interface MeasureWidths {
	/** Where the music starts, after the clef and key. */
	left: number;
	measureWidths: number[];
	total: number;
}

/** The `wrap` option of `renderAbc`. Numbers may be given as strings. */
export interface WrapOptions {
	/** The least space between notes, as a factor of the default. */
	minSpacing?: number | string;
	/** The least spacing to accept for a crowded line; minSpacing - 0.1 by default. */
	minSpacingLimit?: number | string;
	/** The most space between notes, as a factor of the default. */
	maxSpacing?: number | string;
	/** Used as maxSpacing when that is not set. */
	lastLineLimit?: number | string;
	preferredMeasuresPerLine?: number | string;
}

/** The options of `renderAbc` that line wrapping reads; the others are passed on. */
export interface WrapParams {
	staffwidth: number;
	scale?: number;
	wrap: WrapOptions;
	[option: string]: unknown;
}

/** A way of breaking the lines that `calcLineWraps` tried, for the explanation. */
export type WrapAttempt = {
	type: "Fixed Measures Per Line";
	preferredMeasuresPerLine: number;
	lineBreaks: number[];
	failed: boolean;
	totals: number[];
} | {
	type: "Free Form";
	lineBreaks: number[];
	totals: number[];
} | {
	type: "optimizeLineWidths";
	lineBreaks: number[];
	variances: number[];
	aveVariance: number;
	widths: number[];
} | {
	type: "Optimize";
	failed: boolean;
	/** Never set. */
	reason: undefined;
	lineBreaks: number[];
	/** Never set. */
	totals: undefined;
};

/** How `calcLineWraps` chose the line breaks of a run of music lines; set on the tune as `explanation`. */
export interface WrapExplanation {
	widths: MeasureWidths;
	lineBreakPoint: number;
	minLineSize: number;
	attempts: WrapAttempt[];
	staffWidth: number;
	minWidth: number;
}

/** The options to parse the tune again with: `lineBreaks` replaces `wrap`. */
export type RevisedWrapParams = Record<string, unknown> & {
	lineBreaks: number[][];
	staffwidth: number;
};

export type LineWraps = {
	reParse: false;
	explanation: string;
	revisedParams: WrapParams;
} | {
	revisedParams: RevisedWrapParams;
	explanation: WrapExplanation[];
	reParse: true;
};

/** A way of breaking the lines that optimizeLineWidths tries. */
interface LineWidthTry {
	accumulator: number;
	lineAccumulator: number;
	lineWidths: number[];
	lastVariance: number;
	highestVariance: number;
	currLine: number;
	lineBreaks: number[];
	startIndex: number;
	variances?: number[];
	aveVariance?: number;
}

/**
 * Breaks the music lines of the tune after the given measures: for each run
 * of music lines, the zero-based numbers of the measures that end a line.
 */
function wrapLines(tune: Tune, lineBreaks: number[][] | undefined, barNumbers: number | null | undefined): void {
	if (!lineBreaks || tune.lines.length === 0)
		return;

	// tune.lines contains nested arrays: there is an array of lines (that's the part this function rewrites),
	// there is an array of staffs per line (for instance, piano will have 2, orchestra will have many)
	// there is an array of voices per staff (for instance, 4-part harmony might have bass and tenor on a single staff)
	const lines = tune.deline({lineBreaks: false});
	const linesBreakElements = findLineBreaks(lines, lineBreaks);
	//console.log(JSON.stringify(linesBreakElements))
	tune.lines = addLineBreaks(lines, linesBreakElements, barNumbers);
	tune.lineBreaks = linesBreakElements;
}

function copyStaffField<K extends keyof Staff>(to: Pick<Partial<Staff>, K>, from: Pick<Partial<Staff>, K>, key: K): void {
	to[key] = from[key];
}

function addLineBreaks(lines: TuneLine[], linesBreakElements: LineBreakSection[], barNumbers: number | null | undefined): TuneLine[] {
	// linesBreakElements is an array of all of the elements that break for a new line
	// The objects in the array look like:
	// {"ogLine":0,"line":0,"staff":0,"voice":0,"start":0, "end":21}
	// ogLine is the original line that it came from,
	// line is the target line.
	// then copy all the elements from start to end for the staff and voice specified.
	// If the item doesn't contain "staff" then it is a non music line and should just be copied.
	const outputLines: TuneLine[] = [];
	const lastKeySig: Array<KeySignature | undefined> = []; // This is per staff - if the key changed then this will be populated.
	const lastStem: Array<{ direction: 'up' | 'down' | 'auto' | 'none' } | undefined> = [];
	let currentBarNumber = 1;
	for (const section of linesBreakElements) {
		const line = lines[section.ogLine] as TuneLine; // findLineBreaks made the sections from these lines
		if (line.staff) {
			// findLineBreaks gives the sections of a music line a staff and a voice.
			const action = section as LineBreakSectionMusic;
			// As upstream, a missing staff or voice throws a TypeError below, and
			// so does a new line that a line without music was already put on.
			const inputStaff = line.staff[action.staff] as Staff;
			let outputLine = outputLines[action.line] as MusicLine | undefined;
			if (!outputLine) {
				outputLine = {staff: []}
				outputLines[action.line] = outputLine;
			}
			let outputStaff = outputLine.staff[action.staff];
			if (!outputStaff) {
				const newStaff: Partial<Staff> = {voices: []};
				if (barNumbers !== undefined && action.staff === 0 && action.line > 0) {
					newStaff.barNumber = currentBarNumber;
				}
				const keys = Object.keys(inputStaff) as Array<keyof Staff>
				for (let k = 0; k < keys.length; k++) {
					const key = keys[k] as keyof Staff;
					let skip = key === "voices";
					if (key === "meter" && action.line !== 0)
						skip = true;
					if (!skip)
						copyStaffField(newStaff, inputStaff, key);
				}
				const keySig = lastKeySig[action.staff];
				if (keySig)
					newStaff.key = keySig;

				// The input staff's fields, its clef and key among them, are copied.
				outputStaff = newStaff as Staff;
				outputLine.staff[action.staff] = outputStaff;
			}
			if (!outputStaff.voices[action.voice]) {
				outputStaff.voices[action.voice] = [];
			}
			outputStaff.voices[action.voice] =
				(inputStaff.voices[action.voice] as Voice).slice(action.start, action.end+1);
			const stem = lastStem[action.staff*10+action.voice];
			if (stem)
				(outputStaff.voices[action.voice] as Voice).unshift({el_type: "stem", direction: stem.direction})
			const currVoice = outputStaff.voices[action.voice] as Voice;
			for (let kk = currVoice.length-1; kk >= 0; kk--) {
				const el = currVoice[kk] as Voice[number];
				if (el.el_type === "key") {
					lastKeySig[action.staff] = {
						root: el.root,
						acc: el.acc,
						mode: el.mode,
						accidentals: el.accidentals.filter(function (acc) { return acc.acc !== 'natural' })
					};
					break;
				}
			}
			for (let kk = currVoice.length-1; kk >= 0; kk--) {
				const el = currVoice[kk] as Voice[number];
				if (el.el_type === "stem") {
					lastStem[action.staff*10+action.voice] = {
						direction: el.direction,
					};
					break;
				}
			}
			if (barNumbers !== undefined && action.staff === 0 && action.voice === 0) {
				for (let kk = 0; kk < currVoice.length; kk++) {
					const el = currVoice[kk] as Voice[number];
					if (el.el_type === 'bar') {
						currentBarNumber++
						if (kk === currVoice.length-1)
							delete el.barNumber
						else
							el.barNumber = currentBarNumber
					}
				}
			}
		} else {
			outputLines[section.line] = line;
		}
	}
	// There could be some missing info - if the tune passed in was incomplete or had different lengths for different voices or was missing a voice altogether - just fill in the gaps.
	for (let ii = 0; ii < outputLines.length; ii++) {
		// As upstream, a line that no section went to throws a TypeError here.
		const outputLine = outputLines[ii] as TuneLine;
		if (outputLine.staff) {
			// Drops the staffs that no section went to.
			outputLine.staff = outputLine.staff.filter(function (el: Staff | undefined) {
				return el != null;
			});
		}
	}
	return outputLines;
}


function findLineBreaks(lines: TuneLine[], lineBreakArray: number[][]): LineBreakSection[] {
	// lineBreakArray is an array of all of the sections of the tune - often there will just be one
	// section unless there is a subtitle or other non-music lines. Each of the elements of
	// Each element of lineBreakArray is an array of the zero-based last measure of the line.
	const lineBreakIndexes: LineBreakSection[] = [];
	let lbai = 0;
	let lineCounter = 0;
	let outputLine = 0;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] as TuneLine;
		if (line.staff) {
			const lineStart = lineCounter;
			// Undefined when there are more runs of music lines than entries.
			// As upstream, a bar then throws a TypeError (see UPSTREAM-BUGS.md).
			const lineBreaks = lineBreakArray[lbai] as number[];
			lbai++;
			for (let j = 0; j < line.staff.length; j++) {
				const staff = line.staff[j] as Staff;
				for (let k = 0; k < staff.voices.length; k++) {
					outputLine = lineStart;
					let measureNumber = 0;
					let lbi = 0;
					const voice = staff.voices[k] as Voice;
					let start = 0;
					for (let e = 0; e < voice.length; e++) {
						const el = voice[e] as Voice[number];

						if (el.el_type === 'bar') {
							if (lineBreaks[lbi] === measureNumber) {
								lineBreakIndexes.push({ ogLine: i, line: outputLine, staff: j, voice: k, start: start, end: e})
								start = e + 1;
								outputLine++;
								lineCounter = Math.max(lineCounter, outputLine)
								lbi++;
							}
							measureNumber++;

						}
					}
					lineBreakIndexes.push({ ogLine: i, line: outputLine, staff: j, voice: k, start: start, end: voice.length})
					outputLine++;
					lineCounter = Math.max(lineCounter, outputLine)
				}
			}
		} else {
			lineBreakIndexes.push({ ogLine: i, line: outputLine })
			outputLine++;
			lineCounter = Math.max(lineCounter, outputLine)
		}
	}
	return lineBreakIndexes;
}


function freeFormLineBreaks(widths: number[], lineBreakPoint: number): { lineBreaks: number[]; totals: number[] } {
	const lineBreaks: number[] = [];
	const totals: number[] = [];
	let totalThisLine = 0;
	// run through each measure and see if the accumulation is less than the ideal.
	// if it passes the ideal, then see whether the last or this one is closer to the ideal.
	for (let i = 0; i < widths.length; i++) {
		const width = widths[i] as number;
		const attemptedWidth = totalThisLine + width;
		if (attemptedWidth < lineBreakPoint)
			totalThisLine = attemptedWidth;
		else {
			// This just passed the ideal, so see whether the previous or the current number of measures is closer.
			const oldDistance = lineBreakPoint - totalThisLine;
			const newDistance = attemptedWidth - lineBreakPoint;
			if (oldDistance < newDistance && totalThisLine > 0) {
				lineBreaks.push(i - 1);
				totals.push(Math.round(totalThisLine - width));
				totalThisLine = width;
			} else {
				if (i < widths.length-1) {
					lineBreaks.push(i);
					totals.push(Math.round(totalThisLine));
					totalThisLine = 0;
				}
			}
		}
	}
	totals.push(Math.round(totalThisLine));
	return { lineBreaks: lineBreaks, totals: totals };
}

function clone(arr: number[]): number[] {
	const newArr: number[] = [];
	for (let i = 0; i < arr.length; i++)
		newArr.push(arr[i] as number);
	return newArr;
}

// The ideal widths run out when a try has more lines than planned: the
// variances are then NaN, as upstream.
function oneTry(measureWidths: number[], idealWidths: number[], accumulator: number, lineAccumulator: number, lineWidths: number[], lastVariance: number, highestVariance: number, currLine: number, lineBreaks: number[], startIndex: number, otherTries: LineWidthTry[]): void {
	for (let i = startIndex; i < measureWidths.length; i++) {
		const measureWidth = measureWidths[i] as number;
		accumulator += measureWidth;
		lineAccumulator += measureWidth;
		const thisVariance = Math.abs(accumulator - (idealWidths[currLine] ?? NaN));
		const varianceIsClose = Math.abs(thisVariance - lastVariance) < (idealWidths[0] ?? NaN) / 10; // see if the difference is less than 10%, if so, run the test both ways.
		if (varianceIsClose) {
			if (thisVariance < lastVariance) {
				// Also attempt one less measure on the current line - sometimes that works out better.
				const newWidths = clone(lineWidths);
				const newBreaks = clone(lineBreaks);
				newBreaks.push(i-1);
				newWidths.push(lineAccumulator - measureWidth);
				otherTries.push({
					accumulator: accumulator,
					lineAccumulator: measureWidth,
					lineWidths: newWidths,
					lastVariance: Math.abs(accumulator - (idealWidths[currLine+1] ?? NaN)),
					highestVariance: Math.max(highestVariance, lastVariance),
					currLine: currLine+1,
					lineBreaks: newBreaks,
					startIndex: i+1});
			} else if (thisVariance > lastVariance && i < measureWidths.length-1) {
				// Also attempt one extra measure on this line.
				const newWidths = clone(lineWidths);
				const newBreaks = clone(lineBreaks);
				// newBreaks[newBreaks.length-1] = i;
				// newWidths[newWidths.length-1] = lineAccumulator;
				otherTries.push({
					accumulator: accumulator,
					lineAccumulator: lineAccumulator,
					lineWidths: newWidths,
					lastVariance: thisVariance,
					highestVariance: Math.max(highestVariance, thisVariance),
					currLine: currLine,
					lineBreaks: newBreaks,
					startIndex: i+1});
			}
		}
		if (thisVariance > lastVariance) {
			lineBreaks.push(i - 1);
			currLine++;
			highestVariance = Math.max(highestVariance, lastVariance);
			lastVariance = Math.abs(accumulator - (idealWidths[currLine] ?? NaN));
			lineWidths.push(lineAccumulator - measureWidth);
			lineAccumulator = measureWidth;
		} else {
			lastVariance = thisVariance;
		}
	}
	lineWidths.push(lineAccumulator);
}

function optimizeLineWidths(widths: MeasureWidths, lineBreakPoint: number, lineBreaks: number[], explanation: WrapExplanation): { failed: false; lineBreaks: number[]; variance: number } {
	//	figure out how many lines
	const numLines = Math.ceil(widths.total / lineBreakPoint); // + 1 TODO-PER: this used to be plus one - not sure why

	//	get the ideal width for a line (cumulative width / num lines) - approx the same as lineBreakPoint except for rounding
	const idealWidth = Math.floor(widths.total / numLines);

	//	get each ideal line width (1*ideal, 2*ideal, 3*ideal, etc)
	const idealWidths: number[] = [];
	for (let i = 0; i < numLines; i++)
		idealWidths.push(idealWidth*(i+1));

	//	from first measure, step through accum. Widths until the abs of the ideal is greater than the last one.
	// This can sometimes look funny in edge cases, so when the length is within 10%, try one more or one less to see which is better.
	// This is better than trying all the possibilities because that would get to be a huge number for even a medium size piece.
	// This method seems to never generate more than about 16 tries and it is usually 4 or less.
	const otherTries: LineWidthTry[] = [];
	otherTries.push({
		accumulator: 0,
		lineAccumulator: 0,
		lineWidths: [],
		lastVariance: 999999,
		highestVariance: 0,
		currLine: 0,
		lineBreaks: [], // These are the zero-based last measure on each line
		startIndex: 0});
	let index = 0;
	let otherTry: LineWidthTry | undefined;
	while ((otherTry = otherTries[index]) !== undefined) {
		oneTry(widths.measureWidths,
			idealWidths,
			otherTry.accumulator,
			otherTry.lineAccumulator,
			otherTry.lineWidths,
			otherTry.lastVariance,
			otherTry.highestVariance,
			otherTry.currLine,
			otherTry.lineBreaks,
			otherTry.startIndex,
			otherTries);
		index++;
	}
	const firstIdealWidth = idealWidths[0] ?? NaN;
	for (const otherTry of otherTries) {
		const variances: number[] = [];
		otherTry.variances = variances;
		let aveVariance = 0;
		otherTry.aveVariance = aveVariance;
		for (const lineWidth of otherTry.lineWidths) {
			variances.push(lineWidth - firstIdealWidth);
			aveVariance += Math.abs(lineWidth - firstIdealWidth);
		}
		aveVariance =  aveVariance / otherTry.lineWidths.length;
		otherTry.aveVariance = aveVariance;
		explanation.attempts.push({ type: "optimizeLineWidths", lineBreaks: otherTry.lineBreaks, variances: variances, aveVariance: aveVariance, widths: widths.measureWidths });
	}
	let smallest = 9999999;
	let smallestIndex = -1;
	for (let i = 0; i < otherTries.length; i++) {
		const aveVariance = otherTries[i]?.aveVariance as number; // set above
		if (aveVariance < smallest) {
			smallest = aveVariance;
			smallestIndex = i;
		}
	}
	// As upstream, this throws when no try has a variance below 9999999.
	const best = otherTries[smallestIndex] as LineWidthTry;
	return { failed: false, lineBreaks: best.lineBreaks, variance: best.highestVariance };
}

function fixedMeasureLineBreaks(widths: number[], lineBreakPoint: number, preferredMeasuresPerLine: number): { failed: boolean; totals: number[]; lineBreaks: number[] } {
	const lineBreaks: number[] = [];
	const totals: number[] = [];
	let thisWidth = 0;
	let failed = false;
	for (let i = 0; i < widths.length; i++) {
		thisWidth += widths[i] as number;
		if (thisWidth > lineBreakPoint) {
			failed = true;
		}
		if (i % preferredMeasuresPerLine === (preferredMeasuresPerLine-1)) {
			if (i !== widths.length-1) // Don't bother putting a line break for the last line - it's already a break.
				lineBreaks.push(i);
			totals.push(Math.round(thisWidth));
			thisWidth = 0;
		}
	}
	return { failed: failed, totals: totals, lineBreaks: lineBreaks };
}

function getRevisedTuneParams(lineBreaks: number[][], staffWidth: number, params: WrapParams): { revisedParams: RevisedWrapParams } {

	const revisedParams: RevisedWrapParams = {
		lineBreaks: lineBreaks,
		staffwidth: staffWidth
	};
	for (const key in params) {
		if (Object.hasOwn(params, key) && key !== 'wrap' && key !== 'staffwidth') {
			revisedParams[key] = params[key];
		}
	}

	return { revisedParams: revisedParams };
}

/**
 * Chooses the line breaks for the `wrap` option from the measure widths of
 * the drawn tune, and returns the options to parse it again with.
 */
function calcLineWraps(tune: unknown, widths: MeasureWidths[], params: WrapParams): LineWraps {
	// For calculating how much can go on the line, it depends on the width of the line. It is a convenience to just divide it here
	// by the minimum spacing instead of multiplying the min spacing later.
	// The scaling works differently: this is done by changing the scaling of the outer SVG, so the scaling needs to be compensated
	// for here, because the actual width will be different from the calculated numbers.

	// If the desired width is less than the margin, just punt and return the original tune
	//console.log(widths)
	if (widths[0] === undefined || params.staffwidth < widths[0].left) {
		return {
			reParse: false,
			explanation: "Staff width is narrower than the margin",
			revisedParams: params
		};
	}
	const scale = params.scale ? Math.max(params.scale, 0.1) : 1;
	const minSpacing = params.wrap.minSpacing ? Math.max(parseFloat(String(params.wrap.minSpacing)), 1) : 1;
	const minSpacingLimit = params.wrap.minSpacingLimit ? Math.max(parseFloat(String(params.wrap.minSpacingLimit)), 1) : minSpacing - 0.1;
	let maxSpacing = params.wrap.maxSpacing ? Math.max(parseFloat(String(params.wrap.maxSpacing)), 1) : undefined;
	if (params.wrap.lastLineLimit && !maxSpacing)
		maxSpacing = Math.max(parseFloat(String(params.wrap.lastLineLimit)), 1);
	// var targetHeight = params.wrap.targetHeight ? Math.max(parseInt(params.wrap.targetHeight, 10), 100) : undefined;
	const preferredMeasuresPerLine = params.wrap.preferredMeasuresPerLine ? Math.max(parseInt(String(params.wrap.preferredMeasuresPerLine), 10), 0) : undefined;

	const accumulatedLineBreaks: number[][] = [];
	const explanations: WrapExplanation[] = [];
	for (const section of widths) {
		const usableWidth = params.staffwidth - section.left;
		const lineBreakPoint = usableWidth / minSpacing / scale;
		const minLineSize = usableWidth / (maxSpacing ?? NaN) / scale; // NaN without maxSpacing
		const allowableVariance = usableWidth / minSpacingLimit / scale;
		const explanation: WrapExplanation = {
			widths: section,
			lineBreakPoint: lineBreakPoint,
			minLineSize: minLineSize,
			attempts: [],
			staffWidth: params.staffwidth,
			minWidth: Math.round(allowableVariance)
		};

		// If there is a preferred number of measures per line, test that first. If none of the lines is too long, then we're finished.
		let lineBreaks: number[] | null = null;
		if (preferredMeasuresPerLine) {
			const f = fixedMeasureLineBreaks(section.measureWidths, lineBreakPoint, preferredMeasuresPerLine);
			explanation.attempts.push({
				type: "Fixed Measures Per Line",
				preferredMeasuresPerLine: preferredMeasuresPerLine,
				lineBreaks: f.lineBreaks,
				failed: f.failed,
				totals: f.totals
			});
			if (!f.failed)
				lineBreaks = f.lineBreaks;
		}

		// If we don't have lineBreaks yet, use the free form method of line breaks.
		// This will be called either if Preferred Measures is not used, or if the music is just weird - like a single measure is way too crowded.
		if (!lineBreaks) {
			const ff = freeFormLineBreaks(section.measureWidths, lineBreakPoint);
			explanation.attempts.push({type: "Free Form", lineBreaks: ff.lineBreaks, totals: ff.totals});
			lineBreaks = ff.lineBreaks;

			// We now have an acceptable number of lines, but the measures may not be optimally distributed. See if there is a better distribution.
			if (lineBreaks.length > 0 && section.measureWidths.length < 25) {
				// Only do this if everything doesn't fit on one line.
				// This is an intensive operation and it is optional so just do it for shorter music.
				const opt = optimizeLineWidths(section, lineBreakPoint, lineBreaks, explanation);
				explanation.attempts.push({
					type: "Optimize",
					failed: opt.failed,
					reason: undefined,
					lineBreaks: opt.lineBreaks,
					totals: undefined
				});
				// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- optimizeLineWidths never fails, but the check is upstream's
				if (!opt.failed)
					lineBreaks = opt.lineBreaks;
			}
		}
		accumulatedLineBreaks.push(lineBreaks);
		explanations.push(explanation);
	}
	// If the vertical space exceeds targetHeight, remove a line and try again. If that is too crowded, then don't use it.
	const staffWidth = params.staffwidth;
	const ret = getRevisedTuneParams(accumulatedLineBreaks, staffWidth, params);
	return { revisedParams: ret.revisedParams, explanation: explanations, reParse: true };
}

export { wrapLines, calcLineWraps };
