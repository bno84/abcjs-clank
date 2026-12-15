import getNote from './load-note.ts';
import createNoteMap from './create-note-map.ts';
import registerAudioContext from './register-audio-context.ts';
import activeAudioContext from './active-audio-context.ts';
import supportsAudio from './supports-audio.ts';
import pitchToNoteName from './pitch-to-note-name.ts';
import instrumentIndexToName from './instrument-index-to-name.ts';
import downloadBuffer from './download-buffer.ts';
import placeNote from './place-note.ts';
import soundsCache from './sounds-cache.ts';
import type { LoadedNote } from './sounds-cache.ts';
import type { AudioTrack, SynthOptions } from './abc_midi_flattener.ts';
import type { NoteMapItem } from './create-note-map.ts';
import type { TuneObject } from './../data/abc_tune.ts';

// TODO-PER: remove the midi tests from here: I don't think the object can be constructed unless it passes.
const notSupportedMessage = "MIDI is not supported in this browser.";

const originalSoundFontUrl = "https://paulrosen.github.io/midi-js-soundfonts/abcjs/";
// These are the original soundfonts supplied. They will need a volume boost:
const defaultSoundFontUrl = "https://paulrosen.github.io/midi-js-soundfonts/FluidR3_GM/";
const alternateSoundFontUrl = "https://paulrosen.github.io/midi-js-soundfonts/MusyngKite/";

/** What `init` takes. Either `visualObj` or `sequence` is needed. */
export interface SynthInitOptions {
	audioContext?: AudioContext;
	visualObj?: TuneObject;
	sequence?: FlattenedSequence;
	millisecondsPerMeasure?: number;
	debugCallback?: DebugCallback | undefined;
	options?: SynthOptions;
}

/** The tracks to play: what `setUpAudio` produces or a `SynthSequence`. */
export interface FlattenedSequence {
	tracks: AudioTrack[];
	totalDuration: number;
	tempo?: number;
}

export type DebugCallback = (message: string, detail?: unknown) => void;

/** What `init` resolves to: the notes that were already loaded, the ones that failed and the ones it loaded. */
export interface SynthLoadResult {
	cached: string[];
	error: string[];
	loaded: string[];
}

export interface SynthPrimeResult {
	status: string;
	seconds?: number;
	duration?: number;
}

/** The settings of `init` that are not in the options of the tune. */
interface SynthSoundOptions extends SynthOptions {
	noteEnd?: number;
}

interface NoteToLoad {
	instrument: string;
	note: string;
}

interface MeterFraction {
	num?: number;
	den?: number;
}

/** The audio of one tune: loads the notes, renders them into an audio buffer and plays it. */
class CreateSynth {
	declare audioBufferPossible: boolean | undefined;
	declare directSource: AudioBufferSourceNode[];
	declare startTimeSec: number | undefined;
	declare pausedTimeSec: number | undefined;
	declare audioBuffers: AudioBuffer[];
	declare duration: number | undefined;
	declare isRunning: boolean;
	declare options: SynthSoundOptions;
	declare pickupLength: number;
	declare debugCallback: DebugCallback | undefined;
	declare soundFontUrl: string;
	declare soundFontVolumeMultiplier: number;
	declare programOffsets: Record<string, number>;
	declare fadeLength: number;
	declare noteEnd: number;
	declare pan: number[] | undefined;
	declare meterSize: number;
	declare flattened: FlattenedSequence;
	declare millisecondsPerMeasure: number;
	declare beatsPerMeasure: number;
	declare sequenceCallback: SynthOptions['sequenceCallback'];
	declare callbackContext: unknown;
	declare onEnded: SynthOptions['onEnded'];
	declare meterFraction: MeterFraction;
	declare init: (options?: SynthInitOptions) => Promise<SynthLoadResult>;
	declare _loadBatch: (batch: NoteToLoad[], soundFontUrl: string, startTime: number, delay?: number) => Promise<Partial<SynthLoadResult> | undefined>;
	declare prime: () => Promise<SynthPrimeResult>;
	declare start: () => void;
	declare pause: () => number;
	declare resume: () => void;
	declare seek: (position: number, units?: string) => void;
	declare stop: () => number;
	declare finished: () => void;
	declare download: () => string;
	declare getAudioBuffer: () => AudioBuffer | undefined;
	declare getIsRunning: () => boolean;
	declare _deviceCapable: () => boolean;
	declare _kickOffSound: (seconds: number) => void;

constructor() {
	const self = this;
	self.audioBufferPossible = undefined;
	self.directSource = []; // type: AudioBufferSourceNode
	self.startTimeSec = undefined; // the time (in seconds) that the audio started: used for pause to get the pausedTimeSec.
	self.pausedTimeSec = undefined; // the position (in seconds) that the audio was paused: used for resume.
	self.audioBuffers = []; // cache of the buffers so starting play can be fast.
	self.duration = undefined; // the duration of the tune in seconds.
	self.isRunning = false; // whether there is currently a sound buffer running.
	self.options = {} // Thx tomohirohiratsuka
	self.pickupLength = 0

	// Load and cache all needed sounds
	self.init = function(options?: SynthInitOptions) {
		if (!options)
			options = {};
		if (options.options)
			self.options = options.options
		registerAudioContext(options.audioContext); // This works no matter what - if there is already an ac it is a nop; if the context is not passed in, then it creates one.
		let startTime = activeAudioContext().currentTime;
		self.debugCallback = options.debugCallback;
		if (self.debugCallback)
			self.debugCallback("init called");
		self.audioBufferPossible = self._deviceCapable();
		if (!self.audioBufferPossible)
			// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- callers read the status and message
			return Promise.reject({ status: "NotSupported", message: notSupportedMessage});
		const params: SynthSoundOptions = options.options ? options.options : {};
		self.soundFontUrl = params.soundFontUrl ? params.soundFontUrl : defaultSoundFontUrl;
		if (self.soundFontUrl[self.soundFontUrl.length-1] !== '/')
			self.soundFontUrl += '/';
		if (params.soundFontVolumeMultiplier || params.soundFontVolumeMultiplier === 0)
			self.soundFontVolumeMultiplier = params.soundFontVolumeMultiplier;
		else if (self.soundFontUrl === defaultSoundFontUrl || self.soundFontUrl === alternateSoundFontUrl)
			self.soundFontVolumeMultiplier = 3.0;
		else if (self.soundFontUrl === originalSoundFontUrl)
			self.soundFontVolumeMultiplier = 0.4;
		else
			self.soundFontVolumeMultiplier = 1.0;
		if (params.programOffsets)
			self.programOffsets = params.programOffsets;
		else if (self.soundFontUrl === originalSoundFontUrl)
			self.programOffsets = {
				"bright_acoustic_piano": 20,
				"honkytonk_piano": 20,
				"electric_piano_1": 30,
				"electric_piano_2": 30,
				"harpsichord": 40,
				"clavinet": 20,
				"celesta": 20,
				"glockenspiel": 40,
				"vibraphone": 30,
				"marimba": 35,
				"xylophone": 30,
				"tubular_bells": 35,
				"dulcimer": 30,
				"drawbar_organ": 20,
				"percussive_organ": 25,
				"rock_organ": 20,
				"church_organ": 40,
				"reed_organ": 40,
				"accordion": 40,
				"harmonica": 40,
				"acoustic_guitar_nylon": 20,
				"acoustic_guitar_steel": 30,
				"electric_guitar_jazz": 25,
				"electric_guitar_clean": 15,
				"electric_guitar_muted": 35,
				"overdriven_guitar": 25,
				"distortion_guitar": 20,
				"guitar_harmonics": 30,
				"electric_bass_finger": 15,
				"electric_bass_pick": 30,
				"fretless_bass": 40,
				"violin": 105,
				"viola": 50,
				"cello": 40,
				"contrabass": 60,
				"trumpet": 10,
				"trombone": 90,
				"alto_sax": 20,
				"tenor_sax": 20,
				"clarinet": 20,
				"flute": 50,
				"banjo": 50,
				"woodblock": 20,
			};
		else
			self.programOffsets = {};
		let p = params.fadeLength !== undefined ? parseInt(String(params.fadeLength),10) : NaN;
		self.fadeLength = isNaN(p) ? 200 : p;
		p = params.noteEnd !== undefined ? parseInt(String(params.noteEnd),10) : NaN;
		self.noteEnd = isNaN(p) ? 0 : p;

		self.pan = params.pan;
		self.meterSize = 1;
		if (options.visualObj) {
			self.flattened = options.visualObj.setUpAudio(params);
			const meter = options.visualObj.getMeterFraction();
			if (meter.den)
				self.meterSize = meter.num / meter.den;
			self.pickupLength = options.visualObj.getPickupLength()
		} else if (options.sequence)
			self.flattened = options.sequence;
		else
			return Promise.reject(new Error("Must pass in either a visualObj or a sequence"));
		self.millisecondsPerMeasure = options.millisecondsPerMeasure ? options.millisecondsPerMeasure : (options.visualObj ? options.visualObj.millisecondsPerMeasure(self.flattened.tempo) : 1000);
		self.beatsPerMeasure = options.visualObj ? options.visualObj.getBeatsPerMeasure() : 4;
		self.sequenceCallback = params.sequenceCallback;
		self.callbackContext = params.callbackContext;
		self.onEnded = params.onEnded;
		self.meterFraction = options.visualObj ? options.visualObj.getMeterFraction() : {den: 1} // If we are given a sequence instead of a regular visual obj, then don't do the swing

		const allNotes: Record<string, Record<string, boolean>> = {};
		const cached: string[] = [];
		const errorNotes: string[] = [];
		let currentInstrument = instrumentIndexToName[0];
		self.flattened.tracks.forEach(function(track) {
			track.forEach(function(event) {
				if (event.cmd === "program" && instrumentIndexToName[event.instrument])
					currentInstrument = instrumentIndexToName[event.instrument];
				if ('pitch' in event) {
					const pitchNumber = event.pitch;
					const noteName = pitchToNoteName[pitchNumber];
					const inst = (event.instrument !== undefined ? instrumentIndexToName[event.instrument] : currentInstrument) as string;
					if (noteName) {
						const instNotes = allNotes[inst] ?? (allNotes[inst] = {});
						const cachedInst = soundsCache[inst];
						if (!cachedInst || !cachedInst[noteName])
							instNotes[noteName] = true;
						else {
							const label2 = inst+":"+noteName
							if (cached.indexOf(label2) < 0)
								cached.push(label2);
						}
					} else {
						const label = inst+":"+noteName
						console.log("Can't find note: ", pitchNumber, label);
						if (errorNotes.indexOf(label) < 0)
							errorNotes.push(label)
					}
				}
			});
		});
		if (self.debugCallback)
			self.debugCallback("note gathering time = " + Math.floor((activeAudioContext().currentTime - startTime)*1000)+"ms");
		startTime = activeAudioContext().currentTime;

		const notes: NoteToLoad[] = [];
		Object.keys(allNotes).forEach(function(instrument) {
			Object.keys(allNotes[instrument] as Record<string, boolean>).forEach(function(note) {
				notes.push({ instrument: instrument, note: note });
			});
		});
		if (self.debugCallback)
			self.debugCallback("notes "+JSON.stringify(notes));

		// If there are lots of notes, load them in batches
		const batches: NoteToLoad[][] = [];
		const CHUNK = 256;
		for (let i=0; i < notes.length; i += CHUNK) {
			batches.push(notes.slice(i, i + CHUNK));
		}

		return new Promise(function(resolve, reject) {
			const results: SynthLoadResult = {
				cached: cached,
				error: errorNotes,
				loaded: []
			};

			let index = 0;
			const next = function() {
				if (self.debugCallback)
					self.debugCallback("loadBatch idx="+index+ " len="+batches.length);
	
				if (index < batches.length) {
					self._loadBatch(batches[index] as NoteToLoad[], self.soundFontUrl, startTime).then(function(data) {
						if (self.debugCallback)
							self.debugCallback("loadBatch then");
						startTime = activeAudioContext().currentTime;
						if (data) {
							if (data.error)
								results.error = results.error.concat(data.error);
							if (data.loaded)
								results.loaded = results.loaded.concat(data.loaded);
						}
						index++;
						next();
					}, reject);
				} else {
					if (self.debugCallback)
						self.debugCallback("resolve init");
		
					resolve(results);
				}
			};
			next();
		});
	};

	self._loadBatch = (function(batch: NoteToLoad[], soundFontUrl: string, startTime: number, delay?: number) {
		// This is called recursively to see if the sounds have loaded. The "delay" parameter is how long it has been since the original call.
		const promises: Array<Promise<LoadedNote>> = [];
		batch.forEach(function(item) {
			if (self.debugCallback)
				self.debugCallback("getNote " + item.instrument+':'+item.note);
			promises.push(getNote(soundFontUrl, item.instrument, item.note, activeAudioContext()));
		});
		return Promise.all(promises).then(function(response) {
			if (self.debugCallback)
				self.debugCallback("mp3 load time = " + Math.floor((activeAudioContext().currentTime - startTime)*1000)+"ms");
			const loaded: string[] = [];
			const cached: string[] = [];
			const pending: string[] = [];
			const error: string[] = [];
			for (let i = 0; i < response.length; i++) {
				const oneResponse = response[i] as LoadedNote;
				const which: string | string[] = oneResponse.instrument + ":" + oneResponse.name;
				if (oneResponse.status === "loaded")
					loaded.push(which);
				else if (oneResponse.status === "pending")
					pending.push(which);
				else if (oneResponse.status === "cached")
					cached.push(which);
				else
					error.push(which + ' ' + oneResponse.message);
			}
			if (pending.length > 0) {
				if (self.debugCallback)
					self.debugCallback("pending " + JSON.stringify(pending));
				// There was probably a second call for notes before the first one finished, so just retry a few times to see if they stop being pending.
				// Retry quickly at first so that there isn't an unnecessary delay, but increase the delay each time.
				if (!delay)
					delay = 50;
				else
					delay = delay * 2;
				if (delay < 90000) {
					return new Promise<Partial<SynthLoadResult> | undefined>(function (resolve, reject) {
						setTimeout(function () {
							const newBatch: NoteToLoad[] = [];
							for (let i = 0; i < pending.length; i++) {
								const which = (pending[i] as string).split(":");
								newBatch.push({instrument: which[0] as string, note: which[1] as string});
							}
							if (self.debugCallback)
								self.debugCallback("retry " + JSON.stringify(newBatch));
									self._loadBatch(newBatch, soundFontUrl, startTime, delay).then(function (response) {
								resolve(response);
							}).catch(function (error: unknown) {
								// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- passes on whatever the retry rejected with
								reject(error);
							});
						}, delay);
					});
				} else {
					const list: string[] = [];
					for (let j = 0; j < batch.length; j++)
						list.push((batch[j] as NoteToLoad).instrument+'/'+(batch[j] as NoteToLoad).note)
						if (self.debugCallback)
							self.debugCallback("loadBatch timeout")
						return Promise.reject(new Error("timeout attempting to load: " + list.join(", ")));
				}
			} else {
				if (self.debugCallback)
					self.debugCallback("loadBatch resolve")
				return Promise.resolve({loaded: loaded, cached: cached, error: error});
			}
		}).catch(function (error: unknown) {
			if (self.debugCallback)
				self.debugCallback("loadBatch catch "+(error as Error).message)
			return undefined;
		});
	});

	self.prime = function() {
		// At this point all of the notes are loaded. This function writes them into the output buffer.
		// Most music has a lot of repeating notes. If a note is the same pitch, volume, length, etc. as another one,
		// It saves a lot of time to just create it once and place it repeatedly where ever it needs to be.
		const fadeTimeSec = self.fadeLength/1000;
		self.isRunning = false;
		if (!self.audioBufferPossible)
			return Promise.reject(new Error(notSupportedMessage));
		if (self.debugCallback)
			self.debugCallback("prime called");

		return new Promise(function(resolve, reject) {
			try {
				const startTime = activeAudioContext().currentTime;
				const tempoMultiplier = self.millisecondsPerMeasure / 1000 / self.meterSize;
				self.duration = self.flattened.totalDuration * tempoMultiplier;
				if (self.duration <= 0) {
					self.audioBuffers = [];
					resolve({status: "empty", seconds: 0}); return;
				}
				self.duration += fadeTimeSec;
				const totalSamples = Math.floor(activeAudioContext().sampleRate * self.duration);

				// There might be a previous run that needs to be turned off.
				self.stop();

				const noteMapTracks = createNoteMap(self.flattened);

				if (self.options.swing) {
					// If we have a drum intro, then the pickup is already incorporated into the beat.
					// That is, without a drum intro, the first note starts at 0 whether it
					// is a pickup or not. With a drum intro, the first note will be in its
					// proper place.
					const pickupLength = self.options.drumIntro ? 0 : self.pickupLength
					addSwing(noteMapTracks, self.options.swing, self.meterFraction, pickupLength)
				}

				if (self.sequenceCallback)
					self.sequenceCallback(noteMapTracks, self.callbackContext);

				const panDistances = setPan(noteMapTracks.length, self.pan);

				// Create a simple list of all the unique sounds in this music and where they should be placed.
				// There appears to be a limit on how many audio buffers can be created at once so this technique limits the number needed.
				const uniqueSounds: Record<string, number[]> = {};
				noteMapTracks.forEach(function (noteMap, trackNumber) {
					const panDistance = panDistances && panDistances.length > trackNumber ? panDistances[trackNumber] as number : 0;
					noteMap.forEach(function (note) {
						const key = note.instrument + ':' + note.pitch + ':' + note.volume + ':' + Math.round((note.end - note.start) * 1000) / 1000 + ':' + panDistance + ':' + tempoMultiplier + ':' + (note.cents ? note.cents : 0);
						if (self.debugCallback)
							self.debugCallback("noteMapTrack " + key)
						const starts = uniqueSounds[key] ?? (uniqueSounds[key] = []);
						starts.push(note.start);
					});
				});

				// Now that we know what we are trying to create, construct the audio buffer by creating each sound and placing it.
				const allPromises: Array<Promise<void>> = [];
				const audioBuffer = activeAudioContext().createBuffer(2, totalSamples, activeAudioContext().sampleRate);
				for (let key2 = 0; key2 < Object.keys(uniqueSounds).length; key2++) {
					const k = Object.keys(uniqueSounds)[key2] as string;
					const fields = k.split(":") as [string, string, string, string, string, string, string?];
					const cents = fields[6] !== undefined ? parseFloat(fields[6]) : 0;
					const parts = {instrument: fields[0], pitch: parseInt(fields[1], 10), volume: parseInt(fields[2], 10), len: parseFloat(fields[3]), pan: parseFloat(fields[4]), tempoMultiplier: parseFloat(fields[5]), cents: cents};
					allPromises.push(placeNote(audioBuffer, activeAudioContext().sampleRate, parts, uniqueSounds[k] as number[], self.soundFontVolumeMultiplier, self.programOffsets[parts.instrument], fadeTimeSec, self.noteEnd / 1000, self.debugCallback));
				}
				self.audioBuffers = [audioBuffer];

				if (self.debugCallback) {
					self.debugCallback("sampleRate = " + activeAudioContext().sampleRate);
					self.debugCallback("totalSamples = " + totalSamples);
					self.debugCallback("creationTime = " + Math.floor((activeAudioContext().currentTime - startTime) * 1000) + "ms");
				}

				function resolveData(me: CreateSynth) {
					// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a missing synth
					const duration = me && me.audioBuffers && me.audioBuffers.length > 0 ? (me.audioBuffers[0] as AudioBuffer).duration : 0;
					return {status: activeAudioContext().state, duration: duration}
				}

				Promise.all(allPromises).then(function () {
					// Safari iOS can mess with the audioContext state, so resume if needed.
					if (activeAudioContext().state === "suspended") {
						void activeAudioContext().resume().then(function () {
							resolve(resolveData(self));
						})
					} else if (activeAudioContext().state === "interrupted") {
						void activeAudioContext().suspend().then(function () {
							void activeAudioContext().resume().then(function () {
								resolve(resolveData(self));
							})
						})
					} else {
						resolve(resolveData(self));
					}
				}).catch(function (error: unknown) {
					// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- passes on whatever the render rejected with
					reject(error)
				});
			} catch (error) {
				// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- passes on whatever was thrown
				reject(error)
			}
		});
	};

	function setPan(numTracks: number, panParam: number[] | undefined | null): number[] | null {
		// panParam, if it is set, can be either a number representing the separation between each track,
		// or an array, which is the absolute pan position for each track.
		if (panParam === null || panParam === undefined)
			return null;

		const panDistances: number[] = [];
		if (panParam.length) {
			// We received an array. If there are the same number of items in the pan array as the number of tracks,
			// it all lines up perfectly. If there are more items in the pan array than the tracks then the excess items are ignored.
			// If there are more tracks than items in the pan array then the remaining tracks are placed in the middle.
			// If any of the pan numbers are out of range then they are adjusted.
			for (let pp = 0; pp < numTracks; pp++) {
				if (pp < panParam.length) {
					let x = parseFloat(panParam[pp] as unknown as string);
					if (x < -1)
						x = -1;
					else if (x > 1)
						x = 1;
					panDistances.push(x);
				} else
					panDistances.push(0)
			}
			return panDistances;
		} else {
			const panNumber = parseFloat(panParam as unknown as string);
			// the separation needs to be no further than 2 (i.e. -1 to 1) so test to see if there are too many tracks for the passed in distance
			if (panNumber*(numTracks-1) > 2)
				return null;

			// If there are an even number of tracks, then offset so that the first two are centered around the middle
			let even = numTracks % 2 === 0;
			let currLow = even ? 0 - panNumber/2 : 0;
			let currHigh = currLow+panNumber;
			// Now add the tracks to either side
			for (let p = 0; p < numTracks; p++) {
				even = p % 2 === 0;
				if (even) {
					panDistances.push(currLow);
					currLow -= panNumber;
				} else {
					panDistances.push(currHigh);
					currHigh += panNumber;
				}
			}
			return panDistances;
		}
	}

	// This is called after everything is set up, so it can quickly make sound
	self.start = function() {
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("start called");

		const resumePosition = self.pausedTimeSec ? self.pausedTimeSec : 0;
		self._kickOffSound(resumePosition);
		self.startTimeSec = activeAudioContext().currentTime - resumePosition;
		self.pausedTimeSec = undefined;

		if (self.debugCallback)
			self.debugCallback("MIDI STARTED", self.startTimeSec);
	};

	self.pause = function() {
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("pause called");

		self.pausedTimeSec = self.stop();
		return self.pausedTimeSec;
	};

	self.resume = function() {
		self.start();
	};

	self.seek = function(position, units) {
		let offset;
		switch (units) {
			case "seconds":
				offset = position;
				break;
			case "beats":
				offset = position * self.millisecondsPerMeasure / self.beatsPerMeasure / 1000;
				break;
			default:
				// this is "percent" or any illegal value
				offset = ((self.duration as number)-self.fadeLength/1000) * position;
				break;
		}

		// TODO-PER: can seek when paused or when playing
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("seek called sec=" + offset);

		if (self.isRunning) {
			self.stop();
			self._kickOffSound(offset);
		} else {
			self.pausedTimeSec = offset;
		}
		self.pausedTimeSec = offset;
	};

	self.stop = function() {
		self.isRunning = false;
		self.pausedTimeSec = undefined;
		self.directSource.forEach(function(source) {
			try {
				source.stop();
			} catch (error) {
				// We don't care if self succeeds: it might fail if something else turned off the sound or it ended for some reason.
				console.log("direct source didn't stop:", error)
			}
		});
		self.directSource = [];
		const elapsed = activeAudioContext().currentTime - (self.startTimeSec as number);
		return elapsed;
	};
	self.finished = function() {
		self.startTimeSec = undefined;
		self.pausedTimeSec = undefined;
		self.isRunning = false;
	};

	self.download = function() {
		return downloadBuffer(self);
	};

	self.getAudioBuffer = function() {
		return self.audioBuffers[0];
	};

	self.getIsRunning = function() {
		return self.isRunning;
	}

	/////////////// Private functions //////////////

	self._deviceCapable = function() {
		if (!supportsAudio()) {
			console.warn(notSupportedMessage);
			if (self.debugCallback)
				self.debugCallback(notSupportedMessage);
			return false;
		}
		return true;
	};

	self._kickOffSound = function(seconds) {
		self.isRunning = true;
		self.directSource = [];
		self.audioBuffers.forEach(function(audioBuffer, trackNum) {
			self.directSource[trackNum] = activeAudioContext().createBufferSource(); // creates a sound source
			self.directSource[trackNum].buffer = audioBuffer; // tell the source which sound to play
			self.directSource[trackNum].connect(activeAudioContext().destination); // connect the source to the context's destination (the speakers)
		});
		self.directSource.forEach(function(source) {
			source.start(0, seconds);
		});
		if (self.onEnded) {
			(self.directSource[0] as AudioBufferSourceNode).onended = function () {
				(self.onEnded as NonNullable<typeof self.onEnded>)(self.callbackContext);
			};
		}
	};

	function addSwing(noteMapTracks: NoteMapItem[][], swingParam: number | string, meterFraction: MeterFraction, pickupLength: number) {

		// we can only swing in X/4 and X/8 meters.
		if (meterFraction.den !== 4 && meterFraction.den !== 8)
			return;

		let swing = parseFloat(swingParam as string);

		// 50 (or less) is no swing, 
		if (isNaN(swing) || swing <= 50)
			return;

		// 66 is triplet swing 2:1, and 
		// 60 is swing with a ratio of 3:2. 
		// 75 is the maximum swing where the first eight is played as a dotted eight and the second as a sixteenth. 
		if (swing > 75)
			swing = 75;

		// convert the swing percentage to a percentage of increase for the first half of the beat
		swing = swing/50 - 1;

		// The volume of the swung notes is increased by this factor
		// could be also in the settings. Try out values such 0.1, 0.2
		const volumeIncrease = 0.0;

		// the beatLength in X/4 meters
		let beatLength = 0.25; 

		// in X/8 meters the 16s swing so the beatLength is halved
		if (meterFraction.den === 8) 
			beatLength = beatLength/2; 

		// duration of a half beat
		const halfbeatLength = beatLength/2;

		// the extra duration of the first swung notes and the delay of the second notes
		const swingDuration = halfbeatLength * swing;

		for (let t = 0; t < noteMapTracks.length; t++) {
			const track = noteMapTracks[t] as NoteMapItem[];
			for (let i = 0; i < track.length; i++) {
				const event = track[i] as NoteMapItem;
				const before = track[i-1] as NoteMapItem;
				const after = track[i+1] as NoteMapItem;
				if (
					// is halfbeat
					(event.start-pickupLength) % halfbeatLength === 0 && (event.start-pickupLength) % beatLength !== 0
					&& (
						// the previous note is on the beat or before OR there is no previous note 
						i === 0
						|| before.start <= event.start - halfbeatLength
					)
					&& (
						// the next note is on the beat or after OR there is no next note
						i === track.length - 1
						|| after.start >= event.start + halfbeatLength
					)
				) {
					const oldEventStart = event.start;

					event.start += swingDuration;

					// Increase volume of swung notes
					event.volume *= 1 + volumeIncrease;

					// if there is a previous note ending at the start of this note, extend its end
					// and decrease its volume
					if (i > 0 && before.end === oldEventStart) {
						before.end = event.start;
						before.volume *= 1 - volumeIncrease;
					}
				}
			}
		}
	}
	
}
}

export default CreateSynth;
