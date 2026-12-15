import CreateSynthControl from './create-synth-control.ts';
import CreateSynth from './create-synth.ts';
import TimingCallbacks from '../api/abc_timing_callbacks.js';
import activeAudioContext from './active-audio-context.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { SynthOptions } from './abc_midi_flattener.ts';
import type { SynthLoadResult } from './create-synth.ts';

/** The callbacks of the page that shows the cursor while the tune plays, and the settings for the timing. */
export interface CursorControl {
	beatSubdivisions?: number | string;
	extraMeasuresAtBeginning?: number;
	lineEndAnticipation?: number;
	onReady?: (controller: SynthController) => void;
	onStart?: () => void;
	onFinished?: () => void;
	onBeat?: (beatNumber: number, totalBeats: number, totalTime: number, position: unknown) => void;
	onEvent?: (event: unknown) => void;
	onLineEnd?: (lineEvent: unknown, leftEvent: unknown) => void;
}

/** Which of the controls are shown. */
export interface SynthVisualOptions {
	displayLoop?: boolean;
	displayRestart?: boolean;
	displayPlay?: boolean;
	displayProgress?: boolean;
	displayWarp?: boolean;
}

export interface SynthStatus {
	status: string;
	notesStatus?: SynthLoadResult | undefined;
}

/** `TimingCallbacks`, which is not yet TypeScript. */
type TimingCallbacksConstructor = new (visualObj: TuneObject, options: {
	beatCallback: SynthController['beatCallback'];
	eventCallback: SynthController['eventCallback'];
	lineEndCallback: SynthController['lineEndCallback'];
	qpm: number | null;
	extraMeasuresAtBeginning: number | undefined;
	lineEndAnticipation: number | undefined;
	beatSubdivisions: number;
}) => Timer;

/** The click on the progress bar. */
type ProgressClick = MouseEvent;

/** The timing callbacks, as the controller sets them up. */
interface Timer {
	reset: () => void;
	stop: () => void;
	start: (percent?: number) => void;
	pause: () => void;
	setProgress: (percent: number, units?: string) => void;
}

class SynthController {
	declare warp: number;
	declare cursorControl: CursorControl | null | undefined;
	declare visualObj: TuneObject | null;
	declare timer: Timer | null;
	declare midiBuffer: CreateSynth | null;
	declare options: SynthOptions | null;
	declare currentTempo: number | null;
	declare control: CreateSynthControl | null;
	declare isLooping: boolean;
	declare isStarted: boolean;
	declare isLoaded: boolean;
	declare isLoading: boolean;
	/** Set by `go`, before anything reads it. */
	declare percent: number;
	declare load: (selector: string | HTMLElement, cursorControl?: CursorControl | null, visualOptions?: SynthVisualOptions) => void;
	declare disable: (isDisabled: boolean) => void;
	declare setTune: (visualObj: TuneObject, userAction: boolean, audioParams?: SynthOptions) => Promise<SynthStatus>;
	declare go: () => Promise<SynthStatus>;
	declare destroy: () => void;
	declare play: () => Promise<SynthStatus>;
	declare runWhenReady: <A>(fn: (arg: A) => Promise<SynthStatus>, arg1: A) => Promise<SynthStatus>;
	declare _play: () => Promise<SynthStatus>;
	declare pause: () => void;
	declare toggleLoop: () => void;
	declare restart: () => void;
	declare randomAccess: (ev: ProgressClick) => Promise<SynthStatus>;
	declare _randomAccess: (ev: ProgressClick) => Promise<SynthStatus>;
	declare seek: (percent: number, units?: string) => void;
	declare setWarp: (newWarp: number | string) => Promise<void>;
	declare onWarp: (ev: Event) => Promise<void>;
	declare setProgress: (percent: number, totalTime: number) => void;
	declare finished: () => string | undefined;
	declare beatCallback: (beatNumber: number, totalBeats: number, totalTime: number, position: unknown) => void;
	declare eventCallback: (event: unknown) => string | undefined;
	declare lineEndCallback: (lineEvent: unknown, leftEvent: unknown) => void;
	declare getUrl: () => string;
	declare download: (fileName?: string) => void;
	/** Never assigned: `load` passes it as `afterResume`, so that is always undefined (see UPSTREAM-BUGS.md). */
	declare init: undefined;

constructor() {
	const self = this;
	self.warp = 100;
	self.cursorControl = null;
	self.visualObj = null;
	self.timer = null;
	self.midiBuffer = null;
	self.options = null;
	self.currentTempo = null;
	self.control = null;
	self.isLooping = false;
	self.isStarted = false;
	self.isLoaded = false;
	self.isLoading = false;

	self.load = function (selector, cursorControl, visualOptions) {
		if (!visualOptions)
			visualOptions = {};
		if (visualOptions.displayPlay === undefined)
			visualOptions.displayPlay = true
		if (visualOptions.displayProgress === undefined)
			visualOptions.displayProgress = true
		self.control = new CreateSynthControl(selector, {
			loopHandler: visualOptions.displayLoop ? self.toggleLoop : undefined,
			restartHandler: visualOptions.displayRestart ? self.restart : undefined,
			playPromiseHandler: visualOptions.displayPlay ? self.play : undefined,
			progressHandler: visualOptions.displayProgress ? self.randomAccess : undefined,
			warpHandler: visualOptions.displayWarp ? self.onWarp : undefined,
			afterResume: self.init
		});
		self.cursorControl = cursorControl;
		self.disable(true);
	};

	self.disable = function(isDisabled) {
		if (self.control)
			self.control.disable(isDisabled);
	};

	self.setTune = function(visualObj, userAction, audioParams) {
		self.visualObj = visualObj;
		self.disable(false);
		self.options = audioParams ? audioParams : {};

		if (self.control) {
			self.pause();
			self.setProgress(0, 1);
			self.control.resetAll();
			self.restart();
			self.isStarted = false;
		}
		self.isLooping = false;

		if (userAction)
			return self.go();
		else {
			return Promise.resolve({status: "no-audio-context"});
		}
	};

	self.go = function () {
		self.isLoading = true;
		const visualObj = self.visualObj as TuneObject;
		const millisecondsPerMeasure = visualObj.millisecondsPerMeasure() * 100 / self.warp;
		self.currentTempo = Math.round(visualObj.getBeatsPerMeasure() / millisecondsPerMeasure * 60000);
		if (self.control)
			self.control.setTempo(self.currentTempo);
		self.percent = 0;
		let loadingResponse: SynthLoadResult | undefined;

		if (!self.midiBuffer)
			self.midiBuffer = new CreateSynth();
		return activeAudioContext().resume().then(function () {
			return (self.midiBuffer as CreateSynth).init({
				visualObj: visualObj,
				options: self.options as SynthOptions,
				millisecondsPerMeasure: millisecondsPerMeasure
			});
		}).then(function (response) {
			loadingResponse = response;
			return (self.midiBuffer as CreateSynth).prime();
		}).then(function () {
			let subdivisions = 16;
			if (self.cursorControl &&
				self.cursorControl.beatSubdivisions !== undefined &&
				parseInt(String(self.cursorControl.beatSubdivisions), 10) >= 1 &&
				parseInt(String(self.cursorControl.beatSubdivisions), 10) <= 64)
				subdivisions = parseInt(String(self.cursorControl.beatSubdivisions), 10);

			// Need to create the TimingCallbacks after priming the midi so that the midi data is available for the callbacks.
			self.timer = new (TimingCallbacks as unknown as TimingCallbacksConstructor)(visualObj, {
				beatCallback: self.beatCallback,
				eventCallback: self.eventCallback,
				lineEndCallback: self.lineEndCallback,
				qpm: self.currentTempo,

				extraMeasuresAtBeginning: self.cursorControl ? self.cursorControl.extraMeasuresAtBeginning : undefined,
				lineEndAnticipation: self.cursorControl ? self.cursorControl.lineEndAnticipation : 0,
				beatSubdivisions: subdivisions,
			});
			if (self.cursorControl && self.cursorControl.onReady && typeof self.cursorControl.onReady  === 'function')
				self.cursorControl.onReady(self);
			self.isLoaded = true;
			self.isLoading = false;
			return Promise.resolve({ status: "created", notesStatus: loadingResponse });
		});
	};

	self.destroy = function () {
		if (self.timer) {
			self.timer.reset();
			self.timer.stop();
			self.timer = null;
		}
		if (self.midiBuffer) {
			self.midiBuffer.stop();
			self.midiBuffer = null;
		}
		self.setProgress(0, 1);
		if (self.control)
			self.control.resetAll();
	};

	self.play = function () {
		return self.runWhenReady(self._play, undefined);
	};

	function sleep(ms: number) {
		return new Promise(function (resolve) {
			setTimeout(resolve, ms)
		});
	}

	self.runWhenReady = function<A>(fn: (arg: A) => Promise<SynthStatus>, arg1: A): Promise<SynthStatus> {
		if (!self.visualObj)
			return Promise.resolve({status: "loading"});
		if (self.isLoading) {
			// Some other promise is waiting for the tune to be loaded, so just wait.
			return sleep(500).then(function() {
				if (self.isLoading)
					return self.runWhenReady(fn, arg1);
				return fn(arg1);
			})
		} else if (!self.isLoaded) {
			return self.go().then(function () {
				return fn(arg1);
			});
		} else {
			return fn(arg1);
		}
	};

	self._play = function () {
		return activeAudioContext().resume().then(function () {
			self.isStarted = !self.isStarted;
			if (self.isStarted) {
				if (self.cursorControl && self.cursorControl.onStart && typeof self.cursorControl.onStart === 'function')
					self.cursorControl.onStart();
				(self.midiBuffer as CreateSynth).start();
				(self.timer as Timer).start(self.percent);
				if (self.control)
					self.control.pushPlay(true);
			} else {
				self.pause();
			}
			return Promise.resolve({status: "ok"});
		})
	};

	self.pause = function() {
		if (self.timer) {
			self.timer.pause();
			(self.midiBuffer as CreateSynth).pause();
			if (self.control)
				self.control.pushPlay(false);
		}
	};

	self.toggleLoop = function () {
		self.isLooping = !self.isLooping;
		if (self.control)
			self.control.pushLoop(self.isLooping);
	};

	self.restart = function () {
		if (self.timer) {
			self.timer.setProgress(0);
			(self.midiBuffer as CreateSynth).seek(0);
		}
	};

	self.randomAccess = function (ev) {
		return self.runWhenReady(self._randomAccess, ev);
	};

	self._randomAccess = function (ev) {
		const target = ev.target as HTMLElement;
		const background = (target.classList.contains('abcjs-midi-progress-indicator')) ? target.parentNode as HTMLElement : target;
		let percent = (ev.x - background.getBoundingClientRect().left) / background.offsetWidth;
		if (percent < 0)
			percent = 0;
		if (percent > 1)
			percent = 1;
		self.seek(percent);
		return Promise.resolve({status: "ok"});
	};

	self.seek = function (percent, units) {
		if (self.timer && self.midiBuffer) {
			self.timer.setProgress(percent, units);
			self.midiBuffer.seek(percent, units);
		}
	};

	self.setWarp = function (newWarp) {
		if (parseInt(newWarp as string, 10) > 0) {
			self.warp = parseInt(newWarp as string, 10);
			const wasPlaying = self.isStarted;
			const startPercent = self.percent;
			self.destroy();
			self.isStarted = false;
			return self.go().then(function () {
				self.setProgress(startPercent, ((self.midiBuffer as CreateSynth).duration as number) * 1000);
				if (self.control)
					self.control.setWarp(self.currentTempo as number, self.warp);
				if (wasPlaying) {
					return self.play().then(function () {
						self.seek(startPercent);
						return Promise.resolve();
					});
				}
				self.seek(startPercent);
				return Promise.resolve();
			});
		}
		return Promise.resolve();
	};

	self.onWarp = function (ev) {
		const newWarp = (ev.target as HTMLInputElement).value;
		return self.setWarp(newWarp);
	};

	self.setProgress = function (percent, totalTime) {
		self.percent = percent;
		if (self.control)
			self.control.setProgress(percent, totalTime);
	};

	self.finished = function () {
		const timer = self.timer as Timer;
		timer.reset();
		if (self.isLooping) {
			timer.start(0);
			(self.midiBuffer as CreateSynth).finished();
			(self.midiBuffer as CreateSynth).start();
			return "continue";
		} else {
			timer.stop();
			if (self.isStarted) {
				if (self.control)
					self.control.pushPlay(false);
				self.isStarted = false;
				(self.midiBuffer as CreateSynth).finished();
				if (self.cursorControl && self.cursorControl.onFinished && typeof self.cursorControl.onFinished  === 'function')
					self.cursorControl.onFinished();
				self.setProgress(0, 1);
			}
		}
		return undefined;
	};

	self.beatCallback = function (beatNumber, totalBeats, totalTime, position) {
		const percent = beatNumber / totalBeats;
		self.setProgress(percent, totalTime);
		if (self.cursorControl && self.cursorControl.onBeat && typeof self.cursorControl.onBeat  === 'function')
			self.cursorControl.onBeat(beatNumber, totalBeats, totalTime, position);
	};

	self.eventCallback = function (event) {
		if (event) {
			if (self.cursorControl && self.cursorControl.onEvent && typeof self.cursorControl.onEvent  === 'function')
				self.cursorControl.onEvent(event);
		} else {
			return self.finished();
		}
		return undefined;
	};

	self.lineEndCallback = function (lineEvent, leftEvent) {
		if (self.cursorControl && self.cursorControl.onLineEnd && typeof self.cursorControl.onLineEnd  === 'function')
			self.cursorControl.onLineEnd(lineEvent, leftEvent);
	};

	self.getUrl = function () {
		return (self.midiBuffer as CreateSynth).download();
	};

	self.download = function(fileName) {
		const url = self.getUrl();
		const link = document.createElement('a');
		document.body.appendChild(link);
		link.setAttribute("style","display: none;");
		link.href = url;
		link.download = fileName ? fileName : 'output.wav';
		link.click();
		window.URL.revokeObjectURL(url);
		document.body.removeChild(link);
	};
}
}

export default SynthController;
