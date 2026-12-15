//    abc_tunebook.ts: splits a string representing ABC Music Notation into individual tunes.

import Parse from '../parse/abc_parse.ts';
import type { ParseOptions } from '../parse/abc_parse.ts';
import bookParser from '../parse/abc_parse_book.ts';
import type { BookTune } from '../parse/abc_parse_book.ts';
import tablatures from '../tablatures/abc_tablatures.ts';
import type { TablatureOptions } from '../tablatures/abc_tablatures.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { ChordSymbol, Staff, TuneLine, Voice } from '../data/model.ts';

/** Where a tune is rendered: an element, the id of one, or `"*"` to parse without rendering. */
export type RenderTarget = string | HTMLElement | null | undefined;

/** The options of `renderEngine` that it reads itself, besides the parser's. */
export interface RenderEngineParams extends ParseOptions {
	/** The index, starting at zero, of the first tune to render. */
	startingTune?: number | string | undefined;
	/** The tablature to add, one per staff. */
	tablature?: TablatureOptions[] | undefined;
}

/** What `renderEngine` calls for each tune; what it returns, if anything, is returned in place of the tune. */
export type RenderEngineCallback<T> = (div: HTMLElement | '*', tune: TuneObject, index: number, abc: string) => T | null | undefined;

/** A measure of a tune from `extractMeasures`. */
export interface MeasureDef {
	abc: string;
	/** The chord that was playing when the measure started. */
	lastChord?: string;
	startEnding?: string;
	endEnding?: true;
}

/** A tune split into measures, by `extractMeasures`. */
export interface MeasureList {
	header: string;
	measures: MeasureDef[];
	hasPickup: boolean;
}

/** The fields of a voice item that `extractMeasures` reads. */
interface ElemView {
	el_type: string;
	startChar: number;
	endChar: number;
	chord?: ChordSymbol[];
	startEnding?: string;
	endEnding?: boolean;
}

/** A tune book: the tunes in a string, with their header. */
class TuneBook {
	/** The `%%` directives before the first X:. */
	declare header: string;
	declare tunes: BookTune[];

	constructor(book: string) {
		const parsed = bookParser(book);
		this.header = parsed.header;
		this.tunes = parsed.tunes;
	}

	getTuneById(id: string | number): BookTune | null {
		for (let i = 0; i < this.tunes.length; i++) {
			if ((this.tunes[i] as BookTune).id === ''+id)
				return this.tunes[i] as BookTune;
		}
		return null;
	}

	getTuneByTitle(title: string): BookTune | null {
		for (let i = 0; i < this.tunes.length; i++) {
			if ((this.tunes[i] as BookTune).title === title)
				return this.tunes[i] as BookTune;
		}
		return null;
	}
}

function numberOfTunes(abc: string): number {
	const tunes = abc.split("\nX:");
	let num = tunes.length;
	if (num === 0) num = 1;
	return num;
}

// Parses every tune in abc without rendering.
function parseTunes(abc: string, params?: RenderEngineParams): TuneObject[] {
	const numTunes = numberOfTunes(abc);

	// this just needs to be passed in because this tells the engine how many tunes to process.
	const output: number[] = [];
	for (let i = 0; i < numTunes; i++) {
		output.push(1);
	}
	function callback(): undefined {
		// Don't need to do anything with the parsed tunes.
		return undefined;
	}
	return renderEngine(callback, output as unknown as RenderTarget[], abc, params) as TuneObject[];
}

/**
 * Parses the tunes of abc and calls the callback for each target. Without
 * `output` or `abc` it does nothing.
 *
 * @returns The tunes, or what the callback returned for them.
 */
function renderEngine<T = never>(callback: RenderEngineCallback<T>, output: RenderTarget | ArrayLike<RenderTarget>, abc: string, params?: RenderEngineParams): Array<T | TuneObject> | undefined {
	const ret: Array<T | TuneObject> = [];
	const isArray = function(testObject: unknown): testObject is ArrayLike<RenderTarget> {
		return !!testObject && !(Object.prototype.propertyIsEnumerable.call(testObject, 'length')) && typeof testObject === 'object' && typeof (testObject as { length: unknown }).length === 'number';
	};

	// check and normalize input parameters
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- callers from JavaScript can omit them
	if (output === undefined || abc === undefined)
		return;
	const targets: ArrayLike<RenderTarget> = isArray(output) ? output : [ output ];
	const options: RenderEngineParams = params === undefined ? {} : params;
	let currentTune = options.startingTune ? parseInt(String(options.startingTune), 10) : 0;

	// parse the abc string
	const book = new TuneBook(abc);
	const abcParser = new Parse();

	// output each tune, if it exists. Otherwise clear the div.
	for (let i = 0; i < targets.length; i++) {
		let div: RenderTarget = targets[i];
		if (div === "*") {
			// This is for "headless" rendering: doing the work but not showing the svg.
		} else if (typeof(div) === "string")
			div = document.getElementById(div);
		if (div) {
			if (currentTune >= 0 && currentTune < book.tunes.length) {
				const bookTune = book.tunes[currentTune] as BookTune;
				abcParser.parse(bookTune.abc, options, bookTune.startPos - book.header.length);
				const tune = abcParser.getTune();
				//
				// Init tablatures plugins
				//
				if (options.tablature) {
					tune.tablatures = tablatures.preparePlugins(tune, currentTune, options);
				}
				const warnings = abcParser.getWarnings();
				if (warnings)
					tune.warnings = warnings;
				const override = callback(div, tune, i, bookTune.abc);
				ret.push(override ? override : tune);
			} else {
				if ((div as HTMLElement).firstChild)
					(div as HTMLElement).replaceChildren();
			}
		}
		currentTune++;
	}
  return ret;
}

function extractMeasures(abc: string): MeasureList[] {
	const tunes: MeasureList[] = [];
	const book = new TuneBook(abc);
	for (let i = 0; i < book.tunes.length; i++) {
		const tune = book.tunes[i] as BookTune;
		const arr = tune.abc.split("K:");
		const arr2 = (arr[1] as string).split("\n");
		const header = arr[0] + "K:" + arr2[0] + "\n";
		let lastChord = null as ElemView | string | null;
		let measureStartChord = null as ElemView | string | null;
		let fragStart: number | null = null;
		const measures: MeasureDef[] = [];
		let hasNotes = false;
		const tuneObj = parseTunes(tune.abc)[0] as TuneObject;
		const hasPickup = tuneObj.getPickupLength() > 0;
		for (let j = 0; j < tuneObj.lines.length; j++) {
			const line = tuneObj.lines[j] as TuneLine;
			if (line.staff) {
				for (let k = 0; k < 1 /*line.staff.length*/; k++) {
					const staff = line.staff[k] as Staff;
					for (let kk = 0; kk < 1 /*staff.voices.length*/; kk++) {
						const voice = staff.voices[kk] as Voice;
						for (let kkk = 0; kkk < voice.length; kkk++) {
							// A voice item can be any kind; the code below reads what it finds.
							const elem = voice[kkk] as unknown as ElemView;
							if (fragStart === null && elem.startChar >= 0) {
								fragStart = elem.startChar;
								if (elem.chord === undefined)
									measureStartChord = lastChord;
								else
									measureStartChord = null;
							}
							if (elem.chord)
								lastChord = elem;
							if (elem.el_type === 'bar') {
								if (hasNotes) {
									const frag = tune.abc.substring(fragStart as number, elem.endChar);
									const measure: MeasureDef = {abc: frag};
									const startChord: ElemView | string | null = measureStartChord;
									lastChord = startChord && typeof startChord === 'object' && startChord.chord && startChord.chord.length > 0 ? (startChord.chord[0] as ChordSymbol).name : null;
									if (lastChord)
										measure.lastChord = lastChord;
									if (elem.startEnding)
										measure.startEnding = elem.startEnding;
									if (elem.endEnding)
										measure.endEnding = true;
									measures.push(measure);
									fragStart = null;
									hasNotes = false;
								}
							} else if (elem.el_type === 'note') {
								hasNotes = true;
							}
						}
					}
				}
			}
		}
		tunes.push({
			header: header,
			measures: measures,
			hasPickup: hasPickup
		});
	}
	return tunes;
}

const tunebook = {
	numberOfTunes,
	TuneBook,
	renderEngine,
	extractMeasures,
};

export { TuneBook, numberOfTunes, renderEngine, extractMeasures };
export default tunebook;
