import supportsAudio from './supports-audio.ts';
import registerAudioContext from './register-audio-context.ts';
import activeAudioContext from './active-audio-context.ts';

import loopImage from './images/loop.svg.ts';
import playImage from './images/play.svg.ts';
import pauseImage from './images/pause.svg.ts';
import loadingImage from './images/loading.svg.ts';
import resetImage from './images/reset.svg.ts';

/** A control's click or change handler. A handler may take a narrower event than `Event`, such as a `MouseEvent`. */
type Handler<R = unknown> = { handler(ev: Event): R }['handler'];
interface ControlHandlers {
	loopHandler?: Handler | undefined;
	restartHandler?: Handler | undefined;
	playHandler?: Handler | undefined;
	playPromiseHandler?: Handler<Promise<unknown>> | undefined;
	progressHandler?: Handler | undefined;
	warpHandler?: Handler | undefined;
}

/** The settings of the control: the handlers, the texts and the audio context. */
export interface SynthControlOptions extends ControlHandlers {
	ac?: AudioContext;
	afterResume?: (() => Promise<unknown>) | undefined;
	hasClock?: boolean;
	bpm?: string;
	repeatTitle?: string;
	repeatAria?: string;
	restartTitle?: string;
	restartAria?: string;
	playTitle?: string;
	playAria?: string;
	randomTitle?: string;
	randomAria?: string;
	warpTitle?: string;
	warpAria?: string;
}

/** The buttons, progress bar and tempo input of the audio player. */
class CreateSynthControl {
	declare parent: HTMLElement;
	declare options: SynthControlOptions;
	declare disable: (isDisabled: boolean) => void;
	declare setWarp: (tempo: number, warp: number) => void;
	declare setTempo: (tempo: number) => void;
	declare resetAll: () => void;
	declare pushPlay: (push: boolean) => void;
	declare pushLoop: (push: boolean) => void;
	declare setProgress: (percent: number, totalTime: number) => void;

constructor(parentElement: string | HTMLElement, options?: SynthControlOptions) {
	const self = this;
	// parent is either an element or a selector.
	let parent: HTMLElement | null;
	if (typeof parentElement === "string") {
		const selector = parentElement;
		parent = document.querySelector<HTMLElement>(selector);
		if (!parent)
			throw new Error("Cannot find element \"" + selector + "\" in the DOM.");
	} else if (!(parentElement instanceof HTMLElement))
		throw new Error("The first parameter must be a valid element or selector in the DOM.");
	else
		parent = parentElement;

	self.parent = parent;
	self.options = {};
	if (options)
		self.options = Object.assign({},options);

	// This can be called in the following cases:
	// AC already registered and not suspended
	// AC already registered and suspended
	// AC not registered and not passed in
	// AC not registered but passed in (but suspended)
	// AC not registered but passed in (not suspended)
	// If the AC is already registered, then just use it - ignore what is passed in
	// Create the AC if necessary if there isn't one already.
	// We don't care right now if the AC is suspended - whenever a button is clicked then we check it.
	if (self.options.ac)
		registerAudioContext(self.options.ac);
	buildDom(self.parent, self.options);
	attachListeners(self);

	self.disable = function(isDisabled) {
		const el = self.parent.querySelector(".abcjs-inline-audio") as HTMLElement;
		if (isDisabled)
			el.classList.add("abcjs-disabled");
		else
			el.classList.remove("abcjs-disabled");
	};
	self.setWarp = function(tempo, warp) {
		const el = self.parent.querySelector(".abcjs-midi-tempo") as HTMLInputElement;
		el.value = String(Math.round(warp));
		self.setTempo(tempo)
	};
	self.setTempo = function(tempo) {
		const el = self.parent.querySelector(".abcjs-midi-current-tempo");
		if (el)
			el.textContent = String(Math.round(tempo));
	};
	self.resetAll = function() {
		const pushedButtons = self.parent.querySelectorAll(".abcjs-pushed");
		for (let i = 0; i < pushedButtons.length; i++) {
			const button = pushedButtons[i] as Element;
			button.classList.remove("abcjs-pushed");
		}
	};
	self.pushPlay = function(push) {
		const startButton = self.parent.querySelector(".abcjs-midi-start");
		if (!startButton)
			return;
		if (push)
			startButton.classList.add("abcjs-pushed");
		else
			startButton.classList.remove("abcjs-pushed");
	};
	self.pushLoop = function(push) {
		const loopButton = self.parent.querySelector(".abcjs-midi-loop");
		if (!loopButton)
			return;
		if (push)
			loopButton.classList.add("abcjs-pushed");
		else
			loopButton.classList.remove("abcjs-pushed");
	};

	self.setProgress = function (percent, totalTime) {
		const progressBackground = self.parent.querySelector(".abcjs-midi-progress-background");
		const progressThumb = self.parent.querySelector<HTMLElement>(".abcjs-midi-progress-indicator");
		if (!progressBackground || !progressThumb)
			return;
		const width = progressBackground.clientWidth;
		const left = width * percent;
		progressThumb.style.left = left + "px";

		const clock = self.parent.querySelector(".abcjs-midi-clock");
		if (clock) {
			const totalSeconds = (totalTime * percent) / 1000;
			const minutes = Math.floor(totalSeconds / 60);
			const seconds = Math.floor(totalSeconds % 60);
			const secondsFormatted = seconds < 10 ? "0" + seconds : seconds;
			clock.textContent = minutes + ":" + secondsFormatted;
		}
	};

	if (self.options.afterResume) {
		let isResumed = false;
		if (self.options.ac) {
			isResumed = self.options.ac.state !== "suspended";
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- activeAudioContext is typed as always present
		} else if (activeAudioContext()) {
			isResumed = activeAudioContext().state !== "suspended";
		}
		if (isResumed)
			void self.options.afterResume();
	}
}
}

function buildDom(parent: HTMLElement, options: SynthControlOptions) {
	const hasLoop = !!options.loopHandler;
	const hasRestart = !!options.restartHandler;
	const hasPlay = !!options.playHandler || !!options.playPromiseHandler;
	const hasProgress = !!options.progressHandler;
	const hasWarp = !!options.warpHandler;
	const hasClock = options.hasClock !== false;

	const root = document.createElement("div");
	root.className = "abcjs-inline-audio";
	root.append("\n");
	const add = function (el: Element) {
		root.append(el, "\n");
	};
	const button = function (className: string, title: string, aria: string, children: Node[]) {
		const btn = document.createElement("button");
		btn.setAttribute("type", "button");
		btn.setAttribute("class", className);
		btn.setAttribute("title", title);
		btn.setAttribute("aria-label", aria);
		btn.append(...children);
		add(btn);
	};
	if (hasLoop) {
		const repeatTitle = options.repeatTitle ? options.repeatTitle : "Click to toggle play once/repeat.";
		const repeatAria = options.repeatAria ? options.repeatAria : repeatTitle;
		button("abcjs-midi-loop abcjs-btn", repeatTitle, repeatAria, [loopImage()]);
	}
	if (hasRestart) {
		const restartTitle = options.restartTitle ? options.restartTitle : "Click to go to beginning.";
		const restartAria = options.restartAria ? options.restartAria : restartTitle;
		button("abcjs-midi-reset abcjs-btn", restartTitle, restartAria, [resetImage()]);
	}
	if (hasPlay) {
		const playTitle = options.playTitle ? options.playTitle : "Click to play/pause.";
		const playAria = options.playAria ? options.playAria : playTitle;
		button("abcjs-midi-start abcjs-btn", playTitle, playAria, [playImage(), pauseImage(), loadingImage()]);
	}
	if (hasProgress) {
		const randomTitle = options.randomTitle ? options.randomTitle : "Click to change the playback position.";
		const randomAria = options.randomAria ? options.randomAria : randomTitle;
		const indicator = document.createElement("span");
		indicator.className = "abcjs-midi-progress-indicator";
		button("abcjs-midi-progress-background", randomTitle, randomAria, [indicator]);
	}
	if (hasClock) {
		const clock = document.createElement("span");
		clock.className = "abcjs-midi-clock";
		add(clock);
	}
	if (hasWarp) {
		const warpTitle = options.warpTitle ? options.warpTitle : "Change the playback speed.";
		const warpAria = options.warpAria ? options.warpAria : warpTitle;
		const bpm = options.bpm ? options.bpm : "BPM";
		const wrapper = document.createElement("span");
		wrapper.className = "abcjs-tempo-wrapper";
		const label = document.createElement("label");
		const input = document.createElement("input");
		input.setAttribute("class", "abcjs-midi-tempo");
		input.setAttribute("type", "number");
		input.setAttribute("min", "1");
		input.setAttribute("max", "300");
		input.setAttribute("value", "100");
		input.setAttribute("title", warpTitle);
		input.setAttribute("aria-label", warpAria);
		label.append(input, "%");
		const current = document.createElement("span");
		current.className = "abcjs-midi-current-tempo";
		const rest = document.createElement("span");
		rest.append("\u00a0(", current, " " + bpm + ")");
		wrapper.append(label, rest);
		add(wrapper);
	}
	const warning = document.createElement("div");
	warning.className = "abcjs-css-warning";
	warning.setAttribute("style", "font-size: 12px;color:red;border: 1px solid red;text-align: center;width: 300px;margin-top: 4px;font-weight: bold;border-radius: 4px;");
	warning.textContent = "CSS required: load abcjs-audio.css";
	root.append(warning, "\n");
	parent.replaceChildren(root, "\n");
}

function acResumerMiddleWare(next: Handler, ev: Event, playBtn: Element | null, afterResume: SynthControlOptions['afterResume'], isPromise?: boolean) {
	let needsInit = true;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- activeAudioContext is typed as always present
	if (!activeAudioContext()) {
		registerAudioContext();
	} else {
		needsInit = activeAudioContext().state === "suspended";
	}
	if (!supportsAudio()) {
		// eslint-disable-next-line @typescript-eslint/only-throw-error -- callers read the status and message of what is thrown
		throw { status: "NotSupported", message: "This browser does not support audio."};
	}

	if ((needsInit || isPromise) && playBtn)
		playBtn.classList.add("abcjs-loading");

	if (needsInit) {
		void activeAudioContext().resume().then(function () {
			if (afterResume) {
				void afterResume().then(function () {
					doNext(next, ev, playBtn, isPromise);
				});
			} else {
				doNext(next, ev, playBtn, isPromise);
			}
		});
	} else {
		doNext(next, ev, playBtn, isPromise);
	}
}

function doNext(next: Handler, ev: Event, playBtn: Element | null, isPromise?: boolean) {
	if (isPromise) {
		void (next(ev) as Promise<unknown>).then(function() {
			if (playBtn)
				playBtn.classList.remove("abcjs-loading");
		});
	} else {
		next(ev);
		if (playBtn)
			playBtn.classList.remove("abcjs-loading");
	}
}

function attachListeners(self: CreateSynthControl) {
	const options = self.options;
	const loopHandler = options.loopHandler;
	const restartHandler = options.restartHandler;
	const playHandler = options.playPromiseHandler || options.playHandler;
	const progressHandler = options.progressHandler;
	const warpHandler = options.warpHandler;
	const playBtn = self.parent.querySelector(".abcjs-midi-start");

	// A handler is only given when its control was built, so the element is there.
	if (loopHandler)
		(self.parent.querySelector(".abcjs-midi-loop") as Element).addEventListener("click", function(ev){acResumerMiddleWare(loopHandler, ev, playBtn, options.afterResume)});
	if (restartHandler)
		(self.parent.querySelector(".abcjs-midi-reset") as Element).addEventListener("click", function(ev){acResumerMiddleWare(restartHandler, ev, playBtn, options.afterResume)});
	if (playHandler)
		(playBtn as Element).addEventListener("click", function(ev){
			acResumerMiddleWare(
				playHandler,
				ev,
				playBtn,
				options.afterResume,
				!!options.playPromiseHandler)
		});
	if (progressHandler)
		(self.parent.querySelector(".abcjs-midi-progress-background") as Element).addEventListener("click", function(ev){acResumerMiddleWare(progressHandler, ev, playBtn, options.afterResume)});
	if (warpHandler)
		(self.parent.querySelector(".abcjs-midi-tempo") as Element).addEventListener("change", function(ev){acResumerMiddleWare(warpHandler, ev, playBtn, options.afterResume)});
}
export default CreateSynthControl;
