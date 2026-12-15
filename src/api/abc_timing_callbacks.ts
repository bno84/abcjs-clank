import type { NoteTimingEvent, TimingEvent, TuneObject } from '../data/abc_tune.ts';

/** Where the cursor is, as the beat callback is told. */
export interface BeatPosition {
	top?: number;
	height?: number;
	left?: number | undefined;
}

/** What the beat callback is told about how the position was worked out. */
export interface BeatDebugInfo {
	timestamp: number;
	startTime: number | null;
	ev?: NoteTimingEvent;
	endMs?: number | undefined;
	offMs?: number;
	offPx?: number;
	gapMs?: number;
	gapPx?: number;
}

/** Called for each beat. Return nothing; the cursor position is a hint. */
export type BeatCallback = (beatNumber: number, totalBeats: number, totalTime: number, position: BeatPosition, debugInfo: BeatDebugInfo) => void;

/** Called for each note or rest, and with `null` at the end. It can return `"continue"` (or a promise of it) at the end to keep the timer from stopping. */
export type EventCallback = (event: NoteTimingEvent | null) => string | Promise<string | undefined> | undefined;

/** The start of a line, shortly before the line starts. */
export interface LineEndTiming {
	measureNumber: number;
	milliseconds: number;
	top: number;
	bottom: number;
}

/** What the line end callback is told about the lines. */
export interface LineEndInfo {
	line: number;
	endTimings: LineEndTiming[];
	currentTime?: number;
}

/** Called shortly before a line ends. */
export type LineEndCallback = (lineEndTiming: LineEndTiming | undefined, leftEvent: NoteTimingEvent | undefined, info: LineEndInfo) => void;

/** The options of `TimingCallbacks`. Numbers can also be given as strings. */
export interface TimingCallbacksOptions {
	qpm?: number | string | null | undefined;
	extraMeasuresAtBeginning?: number | string | undefined;
	beatCallback?: BeatCallback | undefined;
	eventCallback?: EventCallback | undefined;
	lineEndCallback?: LineEndCallback | undefined;
	lineEndAnticipation?: number | string | undefined;
	beatSubdivisions?: number | string | undefined;
}

export type ProgressUnits = 'seconds' | 'beats' | 'percent';

interface BeatStart { b: number; ts: number }

/** An element of a list that is known to be there. */
function at<T>(list: T[], index: number): T {
	return list[index] as T;
}

class TimingCallbacks {
	declare qpm: number | null;
	declare extraMeasuresAtBeginning: number;
	declare beatCallback: BeatCallback | undefined;
	declare eventCallback: EventCallback | undefined;
	declare lineEndCallback: LineEndCallback | undefined;
	declare lineEndAnticipation: number;
	declare beatSubdivisions: number;
	declare joggerTimer: ReturnType<typeof setTimeout> | null;
	declare noteTimings: NoteTimingEvent[];
	declare lineEndTimings: LineEndTiming[];
	declare startTime: number | null;
	declare currentBeat: number;
	declare currentEvent: number;
	declare currentLine: number;
	declare currentTime: number;
	declare isPaused: boolean;
	declare isRunning: boolean;
	declare pausedPercent: number | null;
	declare justUnpaused: boolean;
	declare newSeekPercent: number;
	declare lastTimestamp: number;
	declare millisecondsPerBeat: number;
	declare lastMoment: number;
	declare beatStarts: BeatStart[];
	declare totalBeats: number;
	declare reportNext: boolean;
	declare replaceTarget: (newTarget: TuneObject) => void;
	declare doTiming: (timestamp: number) => void;
	declare shouldStop: (promise: string | Promise<string | undefined> | undefined) => Promise<boolean>;
	declare doBeatCallback: (timestamp: number) => number | null;
	declare animationJogger: () => void;
	declare start: (offsetPercent?: number, units?: ProgressUnits) => void;
	declare pause: () => void;
	declare currentMillisecond: () => number;
	declare reset: () => void;
	declare stop: () => void;
	declare setProgress: (position: number, units?: string) => void;

	constructor(target: TuneObject, params?: TimingCallbacksOptions) {
		const self = this;
		const options: TimingCallbacksOptions = params ?? {};
	self.qpm = options.qpm ? parseInt(String(options.qpm), 10) : null;
	self.extraMeasuresAtBeginning = options.extraMeasuresAtBeginning ? parseInt(String(options.extraMeasuresAtBeginning), 10) : 0;
	self.beatCallback = options.beatCallback; // This is called for each beat.
	self.eventCallback = options.eventCallback;   // This is called for each note or rest encountered.
	self.lineEndCallback = options.lineEndCallback;   // This is called when the end of a line is approaching.
	self.lineEndAnticipation = options.lineEndAnticipation ? parseInt(String(options.lineEndAnticipation), 10) : 0;   // How many milliseconds before the end should the call happen.
	self.beatSubdivisions = options.beatSubdivisions ? parseInt(String(options.beatSubdivisions), 10) : 1; // how many callbacks per beat is desired.
	if (!self.beatSubdivisions) self.beatSubdivisions = 1
	self.joggerTimer = null;

	self.replaceTarget = function(newTarget: TuneObject) {
		if (!options.qpm) {
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- metaText is unset on an unparsed target
			const tempo = newTarget.metaText ? newTarget.metaText.tempo : null;
			self.qpm = newTarget.getBpm(tempo);
		}
		// setTiming's end event has no position; the code below treats every event as if it had one, as upstream does.
		self.noteTimings = newTarget.setTiming(self.qpm ?? undefined, self.extraMeasuresAtBeginning) as NoteTimingEvent[];
		if ((newTarget.noteTimings as TimingEvent[]).length === 0)
			self.noteTimings = newTarget.setTiming(0,0) as NoteTimingEvent[];
		if (self.lineEndCallback) {
			self.lineEndTimings = getLineEndTimings(newTarget.noteTimings as NoteTimingEvent[], self.lineEndAnticipation);
		}
		self.startTime = null;
		self.currentBeat = 0;
		self.currentEvent = 0;
		self.currentLine = 0;
		self.currentTime = 0;
		self.isPaused = false;
		self.isRunning = false;
		self.pausedPercent = null;
		self.justUnpaused = false;
		self.newSeekPercent = 0;
		self.lastTimestamp = 0;

		if (self.noteTimings.length === 0)
			return;
		// noteTimings contains an array of events sorted by time. Events that happen at the same time are in the same element of the array.
		self.millisecondsPerBeat = 1000 / ((self.qpm as number) / 60) / self.beatSubdivisions;
		self.lastMoment = at(self.noteTimings, self.noteTimings.length-1).milliseconds;

		// For irregular time sigs that specify the beat divisions (that is, something like `M: 2+3/8`)
		// Then the beat is not a regular pulse. To keep most of this logic easy, the beat will be specified
		// as half as long, but the callback will happen according to the pattern. That is,
		// for bpm=60 at the above time signature, internally the beat callback will happen at 120 bpm, but
		// the callback function will be called at 2 sub beats, then 3 sub beats, etc.
		// The beat number will be an integer for all of them and count up by one each time.
		const meter = newTarget.getMeter()
		let irregularMeter = ''
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- getMeter can return a meter without a value
		if (meter && meter.type === "specified" && meter.value && meter.value.length > 0 && at(meter.value, 0).num.indexOf('+') > 0)
			irregularMeter = at(meter.value, 0).num
		// for subdivisions = 1, then this should contain only whole numbers and the callbacks are irregular
		// for subdivisions = 2, then this should be 1/8 notes. The beats should be something like: 0, 0.5, 1, 1.33, 1.66 2 (For M:2+3/8)
		// etc for more subdivisions - they are just multiplied
		self.beatStarts = []
		if (irregularMeter) {
			const measureLength = at(self.noteTimings, self.noteTimings.length-1).millisecondsPerMeasure as number
			const numMeasures = self.lastMoment / measureLength
			const parts: number[] = []
			for (const part of irregularMeter.split("+"))
				parts.push(parseInt(part,10) / 2) // since we count a beat as a quarter note, but these numbers refer to 1/8 notes, we convert the beat length
			let currentTs = 0
			let beatNumber = 0
			// For the input: parts = [ 1, 1.5 ] and beatSubdivisions = 2
			// beatNumbers = 0 0.5 1 1.33 1.67 2 2.5 3 3.33 3.67 ...
			// when part=1 then there is 1 extra sub beat and it is 0.5
			// when part=1.5 then there are 2 extra sub beats at 0.33 and 0.67
			//
			// beatSubdivision | numFor1 | numFor1.5
			//        2        |    2    |     3
			//        3        |    3    |     4.5
			//        4        |    4    |     6
			for (let measureNumber = 0; measureNumber < numMeasures; measureNumber++) {
				const measureStartTs = measureNumber * measureLength
				let subBeatCounter = 0
				for (let kk = 0; kk < parts.length; kk++) {
					const beatLength = at(parts, kk) // This is either 1 or 1.5 (how many quarter notes in this beat)
					if (self.beatSubdivisions === 1) {
							if (currentTs < self.lastMoment) {
								self.beatStarts.push({b: beatNumber, ts: currentTs})
							}
							currentTs += beatLength * self.millisecondsPerBeat
					} else {
						const numDivisions = beatLength * self.beatSubdivisions
						for (let k = 0; k < Math.floor(numDivisions); k++) {
							const subBeat = k / numDivisions
							const ts = Math.round(measureStartTs + subBeatCounter * self.millisecondsPerBeat)
							if (ts < self.lastMoment) {
								self.beatStarts.push({b: beatNumber + subBeat, ts: ts})
							}
							subBeatCounter++
						}
					}
					beatNumber++
				}
			}
			self.beatStarts.push({b: numMeasures * parts.length, ts: self.lastMoment})
			self.totalBeats = self.beatStarts.length
		} else {
			self.totalBeats = Math.round(self.lastMoment / self.millisecondsPerBeat);
			// Add one so the last beat is the last moment
			for (let j = 0; j < self.totalBeats+1; j++) {
				self.beatStarts.push({b: j/self.beatSubdivisions, ts: Math.round(j * self.millisecondsPerBeat)})
			}
		}
		//console.log({lastMoment: self.lastMoment, beatStarts: self.beatStarts})
	};

	self.replaceTarget(target);

	self.doTiming = function (timestamp) {
		// This is called 60 times a second, that is, every 16 msecs.
		//console.log("doTiming", timestamp, timestamp-self.lastTimestamp);
		if (self.lastTimestamp === timestamp)
			return; // If there are multiple seeks or other calls, then we can easily get multiple callbacks for the same instant.
		self.lastTimestamp = timestamp;

		if (!self.isPaused && self.isRunning) {
			if (!self.startTime) {
				self.startTime = timestamp;
			}
			self.currentTime = timestamp - (self.startTime);
			self.currentTime += 16; // Add a little slop because this function isn't called exactly.
			while (self.noteTimings.length > self.currentEvent && at(self.noteTimings, self.currentEvent).milliseconds < self.currentTime) {
				// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the last event has type 'end'; noteTimings is typed by the fields the callbacks read
				if (self.eventCallback && at(self.noteTimings, self.currentEvent).type === 'event') {
					const thisStartTime: number | null = self.startTime; // the event callback can call seek and change the position from beneath us.
					void self.eventCallback(at(self.noteTimings, self.currentEvent));
					if (thisStartTime !== self.startTime) {
						self.currentTime = timestamp - (self.startTime);
					}
				}
				self.currentEvent++;
			}
			if (self.lineEndCallback && self.lineEndTimings.length > self.currentLine && at(self.lineEndTimings, self.currentLine).milliseconds < self.currentTime && self.currentEvent < self.noteTimings.length) {
				const leftEvent = at(self.noteTimings, self.currentEvent).milliseconds === self.currentTime ? at(self.noteTimings, self.currentEvent) : at(self.noteTimings, self.currentEvent-1)
				self.lineEndCallback(self.lineEndTimings[self.currentLine], leftEvent, { line: self.currentLine, endTimings: self.lineEndTimings, currentTime: self.currentTime });
				self.currentLine++;
			}
			if (self.currentTime < self.lastMoment) {
				requestAnimationFrame(self.doTiming);
				if (self.currentBeat < self.beatStarts.length && at(self.beatStarts, self.currentBeat).ts <= self.currentTime) {
					const ret = self.doBeatCallback(timestamp);
					self.currentBeat++
					if (ret !== null)
						self.currentTime = ret;
				}
			} else if (self.currentBeat <= self.totalBeats) {
				// Because of timing issues (for instance, if the browser tab isn't active), the beat callbacks might not have happened when they are supposed to. To keep the client programs from having to deal with that, this will keep calling the loop until all of them have been sent.
				if (self.beatCallback) {
					const ret2 = self.doBeatCallback(timestamp);
					self.currentBeat++
					if (ret2 !== null)
						self.currentTime = ret2;
					requestAnimationFrame(self.doTiming);
				}
			}

			if (self.currentTime >= self.lastMoment) {
				if (self.eventCallback) {
					// At the end, the event callback can return "continue" to keep from stopping.
					// The event callback can either be a promise or not.
					const promise = self.eventCallback(null);
					void self.shouldStop(promise).then(function(shouldStop) {
						if (shouldStop)
							self.stop();
					})
				} else
					self.stop();
			}
		}
	};

	self.shouldStop = function(promise: string | Promise<string | undefined> | undefined) {
		// The return of the last event callback can be "continue" or a promise that returns "continue".
		// If it is then don't call stop. Any other value calls stop.
		return new Promise(function (resolve) {
			if (!promise)
				{ resolve(true); return; }
			if (promise === "continue")
				{ resolve(false); return; }
			if (typeof promise !== 'string') {
				void promise.then(function (result) {
					resolve(result !== "continue");
				});
			}
		});
	};

	self.doBeatCallback = function(timestamp) {
		if (self.beatCallback) {
			let next = self.currentEvent;
			while (next < self.noteTimings.length && at(self.noteTimings, next).left === null)
				next++;
			let endMs: number | undefined;
			let ev: NoteTimingEvent | undefined;
			if (next < self.noteTimings.length) {
				endMs = at(self.noteTimings, next).milliseconds;
				next = Math.max(0, self.currentEvent - 1);
				while (next >= 0 && at(self.noteTimings, next).left === null)
					next--;

				ev = self.noteTimings[next];
			}

			const position: BeatPosition = {};
			let debugInfo: BeatDebugInfo;
			if (ev) {
				position.top = ev.top;
				position.height = ev.height;

				// timestamp = the time passed in from the animation timer
				// self.startTime = the time that the tune was started (if there was seeking or pausing, it is adjusted to keep the math the same)
				// ev = the event that is either happening now or has most recently passed.
				// ev.milliseconds = the time that the current event starts (relative to self.startTime)
				// endMs = the time that the next event starts
				// ev.endX = the x coordinate that the next event happens (or the end of the line or repeat measure)
				// ev.left = the x coordinate of the current event
				//
				// The output is the X coordinate of the current cursor location. It is calculated with the ratio of the length of the event and the width of it.
				const offMs = Math.max(0, timestamp-(self.startTime as number)-ev.milliseconds); // Offset in time from the last beat
				const gapMs = (endMs as number) - ev.milliseconds; // Length of this event in time
				const gapPx = (ev.endX as number) - (ev.left as number); // The length in pixels
				const offPx = gapMs ? offMs * gapPx / gapMs : 0;
				position.left = (ev.left as number) + offPx;
				// See if this is before the first event - that is the case where there are "prep beats"
				if (self.currentEvent === 0 && ev.milliseconds > timestamp-(self.startTime as number))
					position.left = undefined
				
				debugInfo = {
					timestamp: timestamp,
					startTime: self.startTime,
					ev: ev,
					endMs: endMs,
					offMs: offMs,
					offPx: offPx,
					gapMs: gapMs,
					gapPx: gapPx
				};
			} else {
				debugInfo = {
					timestamp: timestamp,
					startTime: self.startTime,
				};
			}

			// there is a case where at(self.beatStarts, self.currentBeat) doesn't exist, but I don't know how. Give more info in that case for better debugging.
			if (self.currentBeat < 0 || self.currentBeat >= self.beatStarts.length || !self.beatStarts[self.currentBeat]) {
				const obj = {
					currentBeat: self.currentBeat,
					beatStartLength: self.beatStarts.length,
					totalBeats: self.totalBeats,

					startTime: self.startTime,
					currentTime: self.currentTime,
					lastMoment: self.lastMoment,
					lastTimestamp: self.lastTimestamp,

					qpm: self.qpm,
					millisecondsPerBeat: self.millisecondsPerBeat,
					beatSubdivisions: self.beatSubdivisions,

					currentEvent: self.currentEvent,
					currentLine: self.currentLine,

					isPaused: self.isPaused,
					isRunning: self.isRunning,
					pausedPercent: self.pausedPercent,
					justUnpaused: self.justUnpaused,
					newSeekPercent: self.newSeekPercent,
				}
				setTimeout(function() {
					// throw the error outside of the normal processing so that everything else continues working.
					throw new Error("abcjs-timing-callback error: " + JSON.stringify(obj))
				}, 1)
			} else {
				const thisStartTime: number | null = self.startTime; // the beat callback can call seek and change the position from beneath us.
				self.beatCallback(
					at(self.beatStarts, self.currentBeat).b,
					self.totalBeats / self.beatSubdivisions,
					self.lastMoment,
					position,
					debugInfo);
				if (thisStartTime !== self.startTime) {
					return timestamp - (self.startTime as number);
				}
			}
		}
		return null;
	};

	// In general music doesn't need a timer at 60 fps because notes don't happen that fast.
	// For instance, at 120 beats per minute, a sixteenth note takes 125ms. So just as a
	// compromise value between performance and jank this is set about half that.
	const JOGGING_INTERVAL = 60;

	self.animationJogger = function() {
		// There are some cases where the animation timer doesn't work: for instance when
		// this isn't running in a visible tab and sometimes on mobile devices. We compensate
		// by having a backup timer using setTimeout. This won't be accurate so the performance
		// will be jerky, but without it the requestAnimationFrame might be skipped and so
		// not called again.
		if (self.isRunning) {
			self.doTiming(performance.now());
			self.joggerTimer = setTimeout(self.animationJogger, JOGGING_INTERVAL);
		}
	};

	self.start = function(offsetPercent, units) {
		self.isRunning = true;
		if (self.isPaused) {
			self.isPaused = false;
			if (offsetPercent === undefined)
				self.justUnpaused = true;
		}
		if (offsetPercent) {
			self.setProgress(offsetPercent, units);
		} else if (offsetPercent === 0) {
			self.reset();
		} else if (self.pausedPercent !== null) {
			const now = performance.now();
			self.currentTime = self.lastMoment * self.pausedPercent;
			self.startTime = now - self.currentTime;
			self.pausedPercent = null;
			self.reportNext = true;
		}
		requestAnimationFrame(self.doTiming);
		self.joggerTimer = setTimeout(self.animationJogger, JOGGING_INTERVAL);
	};
	self.pause = function() {
		self.isPaused = true;
		const now = performance.now();
		self.pausedPercent = (now - (self.startTime as number)) / self.lastMoment;
		self.isRunning = false;
		if (self.joggerTimer) {
			clearTimeout(self.joggerTimer);
			self.joggerTimer = null;
		}
	};
	self.currentMillisecond = function() {
		return self.currentTime;
	};
	self.reset = function() {
		self.currentBeat = 0;
		self.currentEvent = 0;
		self.currentLine = 0;
		self.startTime = null;
		self.pausedPercent = null;
	};
	self.stop = function() {
		self.pause();
		self.reset();
	};
	self.setProgress = function(position, units) {
		// the effect of this function is to move startTime so that the callbacks happen correctly for the new seek.
		let percent;
		switch (units) {
			case "seconds":
				self.currentTime = position * 1000;
				if (self.currentTime < 0) self.currentTime = 0;
				if (self.currentTime > self.lastMoment) self.currentTime = self.lastMoment;
				percent = self.currentTime / self.lastMoment;
				break;
			case "beats":
				self.currentTime = position * self.millisecondsPerBeat * self.beatSubdivisions;
				if (self.currentTime < 0) self.currentTime = 0;
				if (self.currentTime > self.lastMoment) self.currentTime = self.lastMoment;
				percent = self.currentTime / self.lastMoment;
				break;
			default:
				// this is "percent" or any illegal value
				// this is passed a value between 0 and 1.
				percent = position;
				if (percent < 0) percent = 0;
				if (percent > 1) percent = 1;
				self.currentTime = self.lastMoment * percent;
				break;
		}

		if (!self.isRunning)
			self.pausedPercent = percent;

		const now = performance.now();
		self.startTime = now - self.currentTime;

		self.currentEvent = 0;
		while (self.noteTimings.length > self.currentEvent && at(self.noteTimings, self.currentEvent).milliseconds < self.currentTime) {
			self.currentEvent++;
		}

		if (self.lineEndCallback) {
			self.currentLine = 0;
			while (self.lineEndTimings.length > self.currentLine && at(self.lineEndTimings, self.currentLine).milliseconds + self.lineEndAnticipation < self.currentTime) {
				self.currentLine++;
			}
		}

		//console.log({jump:self.currentTime})
		const oldBeat = self.currentBeat;
		for (self.currentBeat = 0; self.currentBeat < self.beatStarts.length; self.currentBeat++) {
			if (at(self.beatStarts, self.currentBeat).ts > self.currentTime)
				break
		}
		self.currentBeat--
		if (self.beatCallback && oldBeat !== self.currentBeat) {
			// If the movement caused the beat to change, then immediately report it to the client.
			self.doBeatCallback(self.startTime + self.currentTime);
			self.currentBeat++
		}

		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the last event has type 'end'; noteTimings is typed by the fields the callbacks read
		if (self.eventCallback && self.currentEvent >= 0 && at(self.noteTimings, self.currentEvent).type === 'event')
			void self.eventCallback(at(self.noteTimings, self.currentEvent));
		if (self.lineEndCallback)
			self.lineEndCallback(self.lineEndTimings[self.currentLine], at(self.noteTimings, self.currentEvent), { line: self.currentLine, endTimings: self.lineEndTimings });

		self.joggerTimer = setTimeout(self.animationJogger, JOGGING_INTERVAL);
	};
	}
}

function getLineEndTimings(timings: TimingEvent[], anticipation: number): LineEndTiming[] {
	// Returns an array of milliseconds to call the lineEndCallback.
	// This figures out the timing of the beginning of each line and subtracts the anticipation from it.
	const callbackTimes = [];
	let lastTop = null;
	for (let i = 0; i < timings.length; i++) {
		const timing = at(timings, i);
		if (timing.type !== 'end' && timing.top !== lastTop) {
			callbackTimes.push({ measureNumber: timing.measureNumber, milliseconds: timing.milliseconds-anticipation, top: timing.top, bottom: timing.top+timing.height });
			lastTop = timing.top;
		}
	}
	return callbackTimes;
}

export default TimingCallbacks;
