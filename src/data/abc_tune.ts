//    abc_tune.ts: a computer usable internal structure representing one tune.

import spacing from '../write/helpers/spacing.js';
import sequence from '../synth/abc_midi_sequencer.js';
import flatten from '../synth/abc_midi_flattener.js';
import type { AudioTracks, SynthOptions } from '../synth/abc_midi_flattener.js';
import delineTune from './deline-tune.ts';
import type { DelineOptions } from './deline-tune.ts';
import type { ChordGridLine, Font, FontName, Formatting, KeySignature, LineBreakSection, Meter, MetaText, MetaTextInfo, MidiGracePitch, MidiPitch, NoteRest, TempoProperties, TuneData, TuneLine, VoiceItem, VoiceItemNote, VoiceItemTempo } from './model.ts';

// ---- What the timing code reads from the engraver ----
// Provisional: these describe only the fields used here, and give way to the
// engraver's own types when src/write is TypeScript.

/** The voice item an engraved element was made from, as far as timing reads it. */
export interface TimingAbcElem {
	startChar: number;
	endChar: number;
	rest?: NoteRest;
	/** A bar's type. */
	type?: string;
	/** A bar's ending. */
	startEnding?: string;
	midiPitches?: MidiPitch[];
	midiGraceNotePitches?: MidiGracePitch[];
}

/** An engraved element: a note, rest, bar or other item drawn on a staff. */
export interface TimingElement {
	type: string;
	abcelem: TimingAbcElem;
	hint?: boolean;
	duration: number;
	durationClass?: number;
	elemset: Array<SVGElement | null>;
	startTie?: boolean;
	x: number;
	w: number;
}

/** One engraved system. */
export interface TimingStaffGroup {
	line: number;
	staffs?: Array<{ absoluteY: number; top: number; bottom: number }>;
	voices: Array<{ staff?: { isTabStaff?: boolean }; children: TimingElement[] }>;
}

/** The engraver of a drawn tune (`tune.engraver`). */
export interface TimingEngraver {
	staffgroups: Array<TimingStaffGroup | null | undefined>;
	selectables?: unknown[];
	findSelectableElement(target: Element): unknown;
}

// ---- Timing events ----

/** A moment where at least one note or rest starts, as `setTiming` lists them. */
export interface NoteTimingEvent {
	type: 'event';
	milliseconds: number;
	millisecondsPerMeasure?: number;
	line: number;
	measureNumber: number;
	measureStart?: boolean;
	top: number;
	height: number;
	/** null for an event that only continues a tie. */
	left: number | null;
	width: number;
	/** Where the cursor ends: the next event, a repeat, or the end of the line. */
	endX?: number;
	/** The drawn elements, per note or rest. */
	elements: SVGElement[][];
	startChar: number | null;
	endChar: number | null;
	startCharArray: number[];
	endCharArray: number[];
	midiPitches?: MidiPitch[];
	midiGraceNotePitches?: MidiGracePitch[];
}

/** The last timing event: the end of the tune. */
export interface EndTimingEvent {
	type: 'end';
	milliseconds: number;
	millisecondsPerMeasure?: number;
}

export type TimingEvent = NoteTimingEvent | EndTimingEvent;

/** An engraved element with where it is, as `makeVoicesArray` lists them per voice. */
export interface VoiceTimingElement {
	top: number;
	height: number;
	line: number;
	measureNumber: number;
	elem: TimingElement;
}

export interface AddElementResult {
	isTiedState: number | undefined;
	duration: number;
	/** Missing after a hint element, which drops a pending measure start. */
	nextIsBar?: boolean;
}

export interface MeterFraction {
	num: number;
	den: number;
}

// ---- The tune ----

/** The methods of a parsed tune. */
export type TuneMethodName = 'addElementToEvents' | 'addUsefulCallbackInfo' | 'getTotalTime' | 'getTotalBeats' |
	'getBarLength' | 'getBeatLength' | 'getBeatsPerMeasure' | 'getBpm' | 'getMeter' | 'getMeterFraction' |
	'getPickupLength' | 'getKeySignature' | 'getElementFromChar' | 'makeVoicesArray' | 'millisecondsPerMeasure' |
	'setupEvents' | 'setTiming' | 'setUpAudio' | 'deline' | 'findSelectableElement' | 'getSelectableArray';

/**
 * A parsed tune, as the parser returns it: the data, the methods, and what
 * drawing and timing add to it.
 */
export interface TuneObject extends TuneData, Pick<Tune, TuneMethodName> {
	/** Set when the tune is drawn. */
	engraver?: TimingEngraver;
	/** Set by `setTiming`. */
	noteTimings?: TimingEvent[];
	totalTime?: number | undefined;
	totalBeats?: number | undefined;
	/** Set by `makeVoicesArray`: the tempo changes, in beats per minute by measure number. */
	tempoLocations?: Record<number, number>;
	/** Set by `getMeterFraction`. */
	meter?: MeterFraction;
}

type MetaTextKey = keyof MetaText;

/**
 * This is the data for a single ABC tune. It is created and populated by the window.ABCJS.parse.Parse class.
 * Also known as the ABCJS Abstract Syntax Tree
 *
 * The parser copies the methods onto the tune object it returns, so they run
 * with that object, a TuneObject, as `this`.
 */
export class Tune {
	declare version: string;
	declare media: 'screen' | 'print';
	declare metaText: MetaText;
	declare metaTextInfo: MetaTextInfo;
	declare formatting: Formatting;
	declare lines: TuneLine[];
	declare lineBreaks?: LineBreakSection[];
	declare visualTranspose?: number;
	declare chordGrid?: ChordGridLine[];
	// The parser's state while it builds the tune. It deletes these when it is done.
	declare staffNum: number;
	declare voiceNum: number;
	declare lineNum: number;
	declare runningFonts?: Partial<Record<FontName, Font>>;
	declare vskipPending?: number;
	declare potentialStartBeam?: VoiceItemNote;
	declare potentialEndBeam?: VoiceItemNote;

	constructor() {
		this.reset();
	}

	reset() {
		this.version = "1.1.0";
		this.media = "screen";
		this.metaText = {};
		this.metaTextInfo = {};
		// The parser sets the default fonts and page size before anything reads them.
		this.formatting = {} as Formatting;
		this.lines = [];
		this.staffNum = 0;
		this.voiceNum = 0;
		this.lineNum = 0;
		this.runningFonts = {};
		delete this.visualTranspose;
	}

	copyTopInfo(src: Pick<TuneData, 'metaText' | 'metaTextInfo'>) {
		const attrs: MetaTextKey[] = ['tempo', 'title', 'header', 'rhythm', 'origin', 'composer', 'author', 'partOrder'];
		copy(this, src, attrs);
	}

	copyBottomInfo(src: Pick<TuneData, 'metaText' | 'metaTextInfo'>) {
		const attrs: MetaTextKey[] = ['unalignedWords',
			'book',
			'source',
			'discography',
			'notes',
			'transcription',
			'history',
			'abc-copyright',
			'abc-creator',
			'abc-edited-by',
			'footer']
		copy(this, src, attrs);
	}

	// The structure consists of a hash with the following two items:
	// metaText: a hash of {key, value}, where key is one of: title, author, rhythm, source, transcription, unalignedWords, etc...
	// tempo: { noteLength: number (e.g. .125), bpm: number }
	// lines: an array of elements, or one of the following:
	//
	// STAFF: array of elements
	// SUBTITLE: string
	//
	// The types in model.ts describe the lines and their elements.

	getBeatLength(this: TuneObject): number {
		// This returns a fraction: for instance 1/4 for a quarter
		// There are two types of meters: compound and regular. Compound meter has 3 beats counted as one.

		// Irregular meters have the beat as an 1/8 note but the tempo as a 1/4.
		// That keeps it a similar tempo to 4/4 but that may or may not be generally intuitive, so that might need to change.
		const meter = this.getMeterFraction();
		let multiplier = 1;
		if (meter.num === 6 || meter.num === 9 || meter.num === 12)
			multiplier = 3;
		else if (meter.num === 3 && meter.den === 8)
			multiplier = 3;
		else if (meter.den === 8 && (meter.num === 5 || meter.num === 7))
			multiplier = 2

		return multiplier / meter.den;
	}

	getPickupLength(this: TuneObject): number {
		const barLength = this.getBarLength();
		const pickupLength = computePickupLength(this.lines, barLength);

		// If computed pickup length is very close to 0 or the bar length, we assume
		// that we actually have a full bar and hence no pickup.
		return (pickupLength < 1e-8 || barLength-pickupLength < 1e-8) ? 0 : pickupLength;
	}

	getBarLength(this: TuneObject): number {
		const meter = this.getMeterFraction();
		return meter.num / meter.den;
	}

	getTotalTime(this: TuneObject): number | undefined {
		return this.totalTime;
	}

	getTotalBeats(this: TuneObject): number | undefined {
		return this.totalBeats;
	}

	millisecondsPerMeasure(this: TuneObject, bpmOverride?: number): number {
		let bpm;
		if (bpmOverride) {
			bpm = bpmOverride;
		} else {
			const tempo = this.metaText.tempo;
			bpm = this.getBpm(tempo);
		}
		if (bpm <= 0)
			bpm = 1; // I don't think this can happen, but we don't want a possibility of dividing by zero.

		const beatsPerMeasure = this.getBeatsPerMeasure();

		const minutesPerMeasure = beatsPerMeasure / bpm;
		return minutesPerMeasure * 60000;
	}

	getBeatsPerMeasure(this: TuneObject): number {
		const beatLen = this.getBeatLength();
		const barLen = this.getBarLength();
		return barLen / beatLen;
	}

	getMeter(this: TuneObject): Meter {
		for (const line of this.lines) {
			if (line.staff) {
				for (const staff of line.staff) {
					const meter = staff.meter;
					if (meter) {
						return meter;
					}
				}
			}
		}
		return { type: "common_time" };
	}

	getMeterFraction(this: TuneObject): MeterFraction {
		const meter = this.getMeter();
		let num = 4;
		let den = 4;
		if (meter.type === 'specified') {
			// The parser gives a specified meter at least one value; upstream throws a TypeError without one.
			// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
			const value = meter.value![0]!;
			if (value.num.indexOf('+') > 0) {
				const parts = value.num.split('+')
				num = 0;
				for (const part of parts)
					num += parseInt(part,10)
			} else
				num = parseInt(value.num, 10);
			// A meter without a denominator (`M:3`) gives NaN, as parseInt(undefined) did upstream.
			den = value.den === undefined ? NaN : parseInt(value.den,10);
		} else if (meter.type === 'cut_time') {
			num = 2;
			den = 2;
		} else if (meter.type === 'common_time') {
			num = 4;
			den = 4;
		}
		this.meter = { num: num, den: den };
		return this.meter; // TODO-PER: is this saved value used anywhere? A get function shouldn't change state.
	}

	/** The key signature of the first staff; empty when the tune has no music. */
	getKeySignature(this: TuneObject): KeySignature | Partial<KeySignature> {
		for (const line of this.lines) {
			if (line.staff) {
				// Every staff has a key, so upstream's search over the staffs stops at the first.
				const staff = line.staff[0];
				if (staff)
					return staff.key;
			}
		}
		return {  };
	}

	getElementFromChar(this: TuneObject, char: number): VoiceItem | null {
		for (const line of this.lines) {
			if (line.staff) {
				for (const staff of line.staff) {
					for (const voice of staff.voices) {
						for (const elem of voice) {
							if ('startChar' in elem && elem.startChar && elem.endChar &&
								elem.startChar <= char && elem.endChar > char)
								return elem;
						}
					}
				}
			}
		}
		return null;
	}

	addElementToEvents(this: TuneObject, eventHash: Record<string, NoteTimingEvent>, element: TimingElement, voiceTimeMilliseconds: number, top: number, height: number, line: number, measureNumber: number, timeDivider: number, isTiedState: number | undefined, nextIsBar: boolean | undefined): AddElementResult {
		if (element.hint)
			return { isTiedState: undefined, duration: 0 };
		let realDuration = element.durationClass ? element.durationClass : element.duration;
		if (element.abcelem.rest && element.abcelem.rest.type === "spacer")
			realDuration = 0;
		if (realDuration > 0) {
			const es: SVGElement[] = [];
			// If there is an invisible rest, then there are not elements, so don't push a null one.
			for (const svgElement of element.elemset) {
				if (svgElement !== null)
					es.push(svgElement);
			}
			const isTiedToNext = element.startTie;
			const key = "event" + voiceTimeMilliseconds;
			if (isTiedState !== undefined) {
				// Not reached: nothing sets isTiedState (see the TODO below). Upstream throws a TypeError if the tied event is missing.
				// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
				eventHash["event" + isTiedState]!.elements.push(es); // Add the tied note to the first note that it is tied to
				if (nextIsBar) {
					let event = eventHash[key];
					if (!event) {
						event = {
							type: "event",
							milliseconds: voiceTimeMilliseconds,
							line: line,
							measureNumber: measureNumber,
							top: top,
							height: height,
							left: null,
							width: 0,
							elements: [],
							startChar: null,
							endChar: null,
							startCharArray: [],
							endCharArray: []
						};
						eventHash[key] = event;
					}
					event.measureStart = true;
					nextIsBar = false;
				}
				if (!isTiedToNext)
					isTiedState = undefined;
			} else {
				// the last note wasn't tied.
				let event = eventHash[key];
				if (!event) {
					event = {
						type: "event",
						milliseconds: voiceTimeMilliseconds,
						line: line,
						measureNumber: measureNumber,
						top: top,
						height: height,
						left: element.x,
						width: element.w,
						elements: [es],
						startChar: element.abcelem.startChar,
						endChar: element.abcelem.endChar,
						startCharArray: [element.abcelem.startChar],
						endCharArray: [element.abcelem.endChar],
						midiPitches: element.abcelem.midiPitches ? element.abcelem.midiPitches.map(pitch => ({ ...pitch })) : []
					};
					eventHash[key] = event;
					if (element.abcelem.midiGraceNotePitches)
						event.midiGraceNotePitches = element.abcelem.midiGraceNotePitches.map(pitch => ({ ...pitch }));
				} else {
					// If there is more than one voice then two notes can fall at the same time. Usually they would be lined up in the same place, but if it is a whole rest, then it is placed funny. In any case, the left most element wins.
					if (event.left)
						event.left = Math.min(event.left, element.x);
					else
						event.left = element.x;
					event.elements.push(es);
					event.startCharArray.push(element.abcelem.startChar);
					event.endCharArray.push(element.abcelem.endChar);
					if (event.startChar === null)
						event.startChar =element.abcelem.startChar;
					if (event.endChar === null)
						event.endChar =element.abcelem.endChar;
					if (element.abcelem.midiPitches && element.abcelem.midiPitches.length) {
						if (!event.midiPitches)
							event.midiPitches = [];
						for (const pitch of element.abcelem.midiPitches)
							event.midiPitches.push(pitch);
					}
					if (element.abcelem.midiGraceNotePitches && element.abcelem.midiGraceNotePitches.length) {
						if (!event.midiGraceNotePitches)
							event.midiGraceNotePitches = [];
						for (const pitch of element.abcelem.midiGraceNotePitches)
							event.midiGraceNotePitches.push(pitch);
					}
				}
				if (nextIsBar) {
					event.measureStart = true;
					nextIsBar = false;
				}
				// TODO-PER: There doesn't seem to be a harm in letting ties be two different notes and it fixes a bug when a tie goes to a new line. If there aren't other problems with this change, then the variable can be removed completely.
				// if (isTiedToNext)
				// 	isTiedState = voiceTimeMilliseconds;
			}
		}
		return { isTiedState: isTiedState, duration: realDuration / timeDivider, nextIsBar: nextIsBar || element.type === 'bar' };
	}

	makeVoicesArray(this: TuneObject): VoiceTimingElement[][] {
		// First make a new array that is arranged by voice so that the repeats that span different lines are handled correctly.
		const voicesArr: VoiceTimingElement[][] = [];
		const measureNumber: number[] = [];
		const tempos: Record<number, number> = {};
		// For a drawn tune only (setTiming checks); upstream throws a TypeError otherwise.
		// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
		for (const group of this.engraver!.staffgroups) {
			if (group && group.staffs && group.staffs.length > 0) {
				// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- staffs is not empty
				const firstStaff = group.staffs[0]!;
				let middleC = firstStaff.absoluteY;
				const top = middleC - firstStaff.top * spacing.STEP;
				// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- staffs is not empty
				const lastStaff = group.staffs[group.staffs.length - 1]!;
				middleC = lastStaff.absoluteY;
				const bottom = middleC - lastStaff.bottom * spacing.STEP;
				const height = bottom - top;

				for (const [v, voice] of group.voices.entries()) {
					if (voice.staff && voice.staff.isTabStaff)
						continue;
					let noteFound = false;
					const voiceArr = voicesArr[v] ?? [];
					voicesArr[v] = voiceArr;
					let measure = measureNumber[v] ?? 0;
					for (const element of voice.children) {
						if (element.type === "tempo")
							// The engraver makes tempo elements from tempo items.
							tempos[measure] = this.getBpm(element.abcelem as VoiceItemTempo);
						voiceArr.push({top: top, height: height, line: group.line, measureNumber: measure, elem: element});
						if (element.type === 'bar' && noteFound) // Count the measures by counting the bar lines, but skip a bar line that appears at the left of the music, before any notes.
							measure++;
						if (element.type === 'note' || element.type === 'rest')
							noteFound = true;
					}
					measureNumber[v] = measure;
				}
			}
		}
		this.tempoLocations = tempos; // This should be passed back, but the function is accessible publicly so that would break the interface.
		return voicesArr;
	}

	setupEvents(this: TuneObject, startingDelay: number, timeDivider: number, startingBpm: number, warp?: number): TimingEvent[] {
		if (!warp) warp = 1;
		const eventHash: Record<string, NoteTimingEvent> = {};
		// The time is the number of seconds from the beginning of the piece.
		// The units we are scanning are in notation units (i.e. 0.25 is a quarter note)
		const time = startingDelay;
		let isTiedState: number | undefined;
		let nextIsBar: boolean | undefined = true;
		const voices = this.makeVoicesArray();
		const tempoLocations = this.tempoLocations;
		let maxVoiceTimeMilliseconds = 0;
		// Like the `var`s they were upstream, these carry over from one voice to the next.
		let bpm: number | undefined;
		let lastHash: string | undefined;
		for (const elements of voices) {
			let voiceTime = time;
			let voiceTimeMilliseconds = Math.round(voiceTime * 1000);
			let startingRepeatElem = 0;
			let endingRepeatElem = -1;
			bpm = startingBpm;
			timeDivider = this.getBeatLength() * bpm / 60;
			let tempoDone = -1;
			for (const [elem, entry] of elements.entries()) {
				let thisMeasure = entry.measureNumber;
				let tempo = tempoLocations?.[thisMeasure];
				if (tempoDone !== thisMeasure && tempo) {
					bpm = tempo;
					timeDivider = warp * this.getBeatLength() * bpm / 60;
					tempoDone = thisMeasure;
				}
				const element = entry.elem;
				let ret = this.addElementToEvents(eventHash, element, voiceTimeMilliseconds, entry.top, entry.height, entry.line, entry.measureNumber, timeDivider, isTiedState, nextIsBar);
				isTiedState = ret.isTiedState;
				nextIsBar = ret.nextIsBar;
				voiceTime += ret.duration;
				if (element.duration > 0 && eventHash["event" + voiceTimeMilliseconds]) // This won't exist if this is the end of a tie.
					lastHash = "event" + voiceTimeMilliseconds;
				voiceTimeMilliseconds = Math.round(voiceTime * 1000);
				if (element.type === 'bar') {
					const barType = element.abcelem.type;
					const endRepeat = (barType === "bar_right_repeat" || barType === "bar_dbl_repeat");
					const startEnding = (element.abcelem.startEnding === '1');
					const startRepeat = (barType === "bar_left_repeat" || barType === "bar_dbl_repeat" || barType === "bar_right_repeat");
					if (endRepeat) {
						// Force the end of the previous note to the position of the measure - the cursor won't go past the end repeat
						if (elem > 0) {
							// Upstream throws a TypeError when no note came before.
							// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
							eventHash[lastHash!]!.endX = element.x;
						}

						if (endingRepeatElem === -1)
							endingRepeatElem = elem;
						let lastVoiceTimeMilliseconds = 0;
						tempoDone = -1;
						for (const entry2 of elements.slice(startingRepeatElem, endingRepeatElem)) {
							thisMeasure = entry2.measureNumber;
							tempo = tempoLocations?.[thisMeasure];
							if (tempoDone !== thisMeasure && tempo) {
								bpm = tempo;
								timeDivider = warp * this.getBeatLength() * bpm / 60;
								tempoDone = thisMeasure;
							}
							const element2 = entry2.elem;
							ret = this.addElementToEvents(eventHash, element2, voiceTimeMilliseconds, entry2.top, entry2.height, entry2.line, entry2.measureNumber, timeDivider, isTiedState, nextIsBar);
							isTiedState = ret.isTiedState;
							nextIsBar = ret.nextIsBar;
							voiceTime += ret.duration;
							lastVoiceTimeMilliseconds = voiceTimeMilliseconds;
							voiceTimeMilliseconds = Math.round(voiceTime * 1000);
						}
						const lastEvent = eventHash["event" + lastVoiceTimeMilliseconds];
						if (lastEvent) // This won't exist if it is the beginning of the next line. That's ok because we will just count the end of the last line as the end.
							// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- endingRepeatElem is at most this element
							lastEvent.endX = elements[endingRepeatElem]!.elem.x;
						nextIsBar = true;
						endingRepeatElem = -1;
					}
					if (startEnding)
						endingRepeatElem = elem;
					if (startRepeat)
						startingRepeatElem = elem;
				}
			}
			maxVoiceTimeMilliseconds = Math.max(maxVoiceTimeMilliseconds, voiceTimeMilliseconds)
		}
		// now we have all the events, but if there are multiple voices then there may be events out of order or duplicated, so normalize it.
		const noteEvents = makeSortedArray(eventHash);
		addEndPoints(this.lines, noteEvents)
		const timingEvents: TimingEvent[] = noteEvents;
		timingEvents.push({ type: "end", milliseconds: maxVoiceTimeMilliseconds });
		// Without voices upstream passed NaN (undefined * warp), so the tune's own tempo is used.
		this.addUsefulCallbackInfo(timingEvents, bpm === undefined ? undefined : bpm*warp);
		return timingEvents;
	}

	addUsefulCallbackInfo(this: TuneObject, timingEvents: TimingEvent[], bpm?: number) {
		const millisecondsPerMeasure = this.millisecondsPerMeasure(bpm);
		for (const ev of timingEvents) {
			ev.millisecondsPerMeasure = millisecondsPerMeasure;
		}
	}

	getBpm(this: TuneObject, tempo?: TempoProperties | null): number {
		let bpm;
		if (!tempo)
			tempo = this.metaText.tempo;
		if (tempo) {
			const beatLength = this.getBeatLength();
			const statedBeatLength = tempo.duration && tempo.duration.length > 0 ? tempo.duration[0] : beatLength;
			// Without a bpm upstream computed NaN here, which the default below replaces.
			if (tempo.bpm && statedBeatLength !== undefined)
				bpm = tempo.bpm * statedBeatLength / beatLength;
		}
		if (!bpm) {
			bpm = 180;
			// Compensate for compound meter, where the beat isn't a beat.
			const meter = this.getMeterFraction();
			if (meter.num !== 3 && (meter.num % 3 === 0)) {
				bpm = 120;
			}
		}
		return bpm;
	}

	setTiming(this: TuneObject, bpm?: number, measuresOfDelay?: number): TimingEvent[] {
		measuresOfDelay = measuresOfDelay || 0;
		if (!this.engraver) {
			console.log("setTiming cannot be called before the tune is drawn.");
			this.noteTimings = [];
			return this.noteTimings;
		}

		const tempo = this.metaText.tempo;
		const naturalBpm = this.getBpm(tempo);
		let warp = 1;
		if (bpm) {
			if (tempo)
				warp = bpm / naturalBpm;
		} else
			bpm = naturalBpm;

		// Calculate the basic midi data. We only care about the qpm variable here.
		//this.setUpAudio({qpm: bpm});

		const beatLength = this.getBeatLength();
		const beatsPerSecond = bpm / 60;

		const measureLength = this.getBarLength();

		let startingDelay = measureLength / beatLength * measuresOfDelay / beatsPerSecond;
		if (startingDelay)
			startingDelay -= this.getPickupLength() / beatLength / beatsPerSecond;
		const timeDivider = beatLength * beatsPerSecond;

		this.noteTimings = this.setupEvents(startingDelay, timeDivider, bpm, warp);
		const last = this.noteTimings[this.noteTimings.length - 1];
		if (last) {
			this.totalTime = last.milliseconds / 1000;
			this.totalBeats = this.totalTime * beatsPerSecond;
		} else {
			this.totalTime = undefined;
			this.totalBeats = undefined;
		}
		return this.noteTimings;
	}

	setUpAudio(this: TuneObject, options?: SynthOptions): AudioTracks {
		if (!options) options = {};
		const seq = sequence(this, options);
		return flatten(seq, options, this.formatting.percmap, this.formatting.midi);
	}

	deline(this: TuneObject, options?: DelineOptions): TuneLine[] {
		return delineTune(this.lines, options);
	}

	findSelectableElement(this: TuneObject, target: Element): unknown {
		if (this.engraver && this.engraver.selectables)
			return this.engraver.findSelectableElement(target)
		return null
	}

	getSelectableArray(this: TuneObject): unknown[] {
		if (this.engraver && this.engraver.selectables)
			return this.engraver.selectables
		return []
	}
}

function copy(dest: Pick<TuneData, 'metaText' | 'metaTextInfo'>, src: Pick<TuneData, 'metaText' | 'metaTextInfo'>, attrs: MetaTextKey[]) {
	for (const attr of attrs) {
		copyField(dest.metaText, src.metaText, attr);
		copyField(dest.metaTextInfo, src.metaTextInfo, attr);
	}
}

function copyField<T>(dest: T, src: T, key: keyof T) {
	dest[key] = src[key];
}

function computePickupLength(lines: TuneLine[], barLength: number): number {
	let pickupLength = 0;
	for (const line of lines) {
		if (line.staff) {
			for (const staff of line.staff) {
				for (const voice of staff.voices) {
					let tripletMultiplier = 1;
					for (const item of voice) {
						// Only notes and rests have a duration in notes and triplets; a tempo's duration is its beat.
						if (item.el_type === 'note') {
							const isSpacer = item.rest && item.rest.type === "spacer";
							if (item.startTriplet)
								// The parser sets tripletMultiplier with startTriplet.
								// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- see above
								tripletMultiplier = item.tripletMultiplier!;
							if (item.duration && !isSpacer)
								pickupLength += item.duration * tripletMultiplier;
							if (item.endTriplet)
								tripletMultiplier = 1;
						}
						if (pickupLength >= barLength)
							pickupLength -= barLength;
						if (item.el_type === 'bar')
							return pickupLength;
					}
				}
			}
		}
	}

	return pickupLength;
}

// Upstream also handled timing events of type "bar" here, putting them before
// notes at the same time, and added the vertical position of the next event
// and measure to them. Nothing makes such events any more.
function makeSortedArray(hash: Record<string, NoteTimingEvent>): NoteTimingEvent[] {
	return Object.values(hash).sort(function (a, b) {
		const diff = a.milliseconds - b.milliseconds;
		return diff !== 0 ? diff : 1;
	});
}

function skipTies(elements: NoteTimingEvent[], index: number): NoteTimingEvent | undefined {
	while (index < elements.length && elements[index]?.left === null)
		index++;
	return elements[index];
}
function addEndPoints(lines: TuneLine[], elements: NoteTimingEvent[]) {
	if (elements.length < 1)
		return;
	for (const [i, el] of elements.entries()) {
		if (i === elements.length - 1)
			break;
		const next = skipTies(elements, i+1);
		if (el.left !== null) {
			// If there is no left element that is because this is a tie so it should be skipped.
			// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- skipTies returns an event with a left; events come from drawn lines
			const endX = (next && el.top === next.top) ? next.left! : lines[el.line]!.staffGroup!.w;
			// If this is already set, it is because the notes aren't sequential here, like the next thing is a repeat bar line.
			// In that case, the right-most position is passed in. There could still be an intervening note in another voice, so always look for the closest position.
			// If there is a repeat that stays on the same line, the endX set above won't be right because the next note will be before. In that case, use the endX that was calculated.
			if  (el.endX !== undefined) {
				if (endX > el.left)
					el.endX = Math.min(el.endX, endX);
			} else
				el.endX = endX;
		}
	}
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- elements is not empty; events come from drawn lines
	const lastEl = elements[elements.length-1]!;
	// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- as above
	lastEl.endX = lines[lastEl.line]!.staffGroup!.w;
}

export default Tune;
