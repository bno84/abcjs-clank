import soundsCache from './sounds-cache.ts';
import pitchToNoteName from './pitch-to-note-name.ts';
import centsToFactor from './cents-to-factor.ts';
import type { DebugCallback } from './create-synth.ts';
import type { LoadedNote } from './sounds-cache.ts';

/** One kind of sound to place: the same note, volume and length wherever it is repeated. */
export interface SoundToPlace {
	instrument: string;
	pitch: number;
	volume: number;
	/** In whole notes. */
	len: number;
	pan: number;
	tempoMultiplier: number;
	cents: number;
}

declare global {
	interface Window {
		webkitOfflineAudioContext?: typeof OfflineAudioContext;
	}
}

/** The old name of `stop` on a source node. */
type LegacySource = AudioBufferSourceNode & { noteOff?: (when: number) => void };

function placeNote(outputAudioBuffer: AudioBuffer, sampleRate: number, sound: SoundToPlace, startArray: number[], volumeMultiplier: number, ofsMs: number | undefined, fadeTimeSec: number, noteEndSec: number, debugCallback?: DebugCallback): Promise<void> {
	// sound contains { instrument, pitch, volume, len, pan, tempoMultiplier
	// len is in whole notes. Multiply by tempoMultiplier to get seconds.
	// ofsMs is an offset to subtract from the note to line up programs that have different length onsets.
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Safari had only the prefixed one
	const OfflineAC = (window.OfflineAudioContext ||
		window.webkitOfflineAudioContext);

	let len = sound.len * sound.tempoMultiplier;
	if (ofsMs)
		len +=ofsMs/1000;
	len -= noteEndSec;
	if (len < 0)
		len = 0.005; // Have some small audible length no matter how short the note is.
	const offlineCtx = new OfflineAC(2,Math.floor((len+fadeTimeSec)*sampleRate),sampleRate);
	const noteName = pitchToNoteName[sound.pitch];
	if (!soundsCache[sound.instrument]) {
		// It shouldn't happen that the entire instrument cache wasn't created, but this has been seen in practice, so guard against it.
		if (debugCallback)
			debugCallback('placeNote skipped (instrument empty): '+sound.instrument+':'+noteName)
		return Promise.resolve();
	}
	const noteBufferPromise = (soundsCache[sound.instrument] as Record<string, Promise<LoadedNote> | undefined>)[noteName as string];

	if (!noteBufferPromise) {
		// if the note isn't present then just skip it - it will leave a blank spot in the audio.
		if (debugCallback)
			debugCallback('placeNote skipped: '+sound.instrument+':'+noteName)
		return Promise.resolve();
	}

	return noteBufferPromise
		.then(function (response: LoadedNote) {
			// create audio buffer
			const source: LegacySource = offlineCtx.createBufferSource();
			source.buffer = response.audioBuffer;

			// add gain
			// volume can be between 1 to 127. This translation to gain is just trial and error.
			// The smaller the first number, the more dynamic range between the quietest to loudest.
			// The larger the second number, the louder it will be in general.
			const volume = (sound.volume / 96) * volumeMultiplier;
			const gainNode = offlineCtx.createGain();
			let panNode: StereoPannerNode | undefined;

			// add pan if supported and present
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- feature test for old browsers
			if (sound.pan && offlineCtx.createStereoPanner) {
				panNode = offlineCtx.createStereoPanner();
				panNode.pan.setValueAtTime(sound.pan, 0);
			}
			gainNode.gain.value = volume; // Math.min(2, Math.max(0, volume));
			gainNode.gain.linearRampToValueAtTime(gainNode.gain.value, len);
			gainNode.gain.linearRampToValueAtTime(0.0, len + fadeTimeSec);

			if (sound.cents) {
				source.playbackRate.value = centsToFactor(sound.cents);
			}

			// connect all the nodes
			if (panNode) {
				panNode.connect(offlineCtx.destination);
				gainNode.connect(panNode);
			} else {
				gainNode.connect(offlineCtx.destination);
			}
			source.connect(gainNode);

			// Do the process of creating the sound and placing it in the buffer
			source.start(0);

			if (source.noteOff) {
				source.noteOff(len + fadeTimeSec);
			} else {
				source.stop(len + fadeTimeSec);
			}
			let fnResolve: () => void;
			offlineCtx.oncomplete = function(e: OfflineAudioCompletionEvent) {
				// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a failed render can leave no buffer
				if (e.renderedBuffer && (e.renderedBuffer.getChannelData as AudioBuffer['getChannelData'] | undefined)) { // If the system gets overloaded or there are network problems then this can start failing. Just drop the note if so.
					for (let i = 0; i < startArray.length; i++) {
						//Math.floor(startArray[i] * sound.tempoMultiplier * sampleRate)
						let start = (startArray[i] as number) * sound.tempoMultiplier;
						if (ofsMs)
							start -=ofsMs/1000;
						if (start < 0)
							start = 0; // If the item that is moved back is at the very beginning of the buffer then don't move it back. To do that would be to push everything else forward. TODO-PER: this should probably be done at some point but then it would change timing in existing apps.
						start = Math.floor(start*sampleRate);
						copyToChannel(outputAudioBuffer, e.renderedBuffer, start);
					}
				}
				if (debugCallback)
					debugCallback('placeNote: '+sound.instrument+':'+noteName)
				fnResolve();
			};
			void offlineCtx.startRendering();
			return new Promise<void>(function(resolve) {
				fnResolve = resolve;
			});
		})
		.catch(function (error: unknown) {
			if (debugCallback)
				debugCallback('placeNote catch: '+(error as Error).message)
			// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- passes on whatever the note rejected with
			return Promise.reject(error)
		});
}

const copyToChannel = function(toBuffer: AudioBuffer, fromBuffer: AudioBuffer, start: number) {
	for (let ch = 0; ch < 2; ch++) {
		const fromData = fromBuffer.getChannelData(ch);
		const toData = toBuffer.getChannelData(ch);

		// Mix the current note into the existing track
		for (let n = 0; n < fromData.length; n++) {
			toData[n + start] = (toData[n + start] as number) + (fromData[n] as number);
		}
	}
};

export default placeNote;
