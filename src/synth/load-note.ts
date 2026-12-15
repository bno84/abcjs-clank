// Load one mp3 file for one note.
// url = the base url for the soundfont
// instrument = the instrument name (e.g. "acoustic_grand_piano")
// name = the pitch name (e.g. "A3")
import { getSoundsCache } from './sounds-cache.ts';
import type { LoadedNote } from './sounds-cache.ts';

const getNote = function (url: string, instrument: string, name: string, audioContext: BaseAudioContext): Promise<LoadedNote> {
	const soundsCache = getSoundsCache(url);
	if (!soundsCache[instrument]) soundsCache[instrument] = {};
	const instrumentCache = soundsCache[instrument];

	if (!instrumentCache[name])
		instrumentCache[name] = new Promise<LoadedNote>(function (resolve, reject) {
			const xhr = new XMLHttpRequest();
			const noteUrl = url + instrument + "-mp3/" + name + ".mp3";
			xhr.open("GET", noteUrl, true);
			xhr.responseType = "arraybuffer";
			xhr.onload = function () {
				if (xhr.status !== 200) {
					reject(Error("Can't load sound at " + noteUrl + ' status=' + xhr.status));
					return
				}
				const noteDecoded = function(audioBuffer: AudioBuffer) {
					resolve({instrument: instrument, name: name, status: "loaded", audioBuffer: audioBuffer})
				}
				const maybePromise = audioContext.decodeAudioData(xhr.response as ArrayBuffer, noteDecoded, function () {
					reject(Error("Can't decode sound at " + noteUrl));
				});
				// In older browsers `BaseAudioContext.decodeAudio()` did not return a promise
				// eslint-disable-next-line @typescript-eslint/no-misused-promises, @typescript-eslint/no-unnecessary-condition -- older browsers return nothing
				if (maybePromise && typeof maybePromise.catch === "function") maybePromise.catch(reject);
			};
			xhr.onerror = function () {
				reject(Error("Can't load sound at " + noteUrl));
			};
			xhr.send();
		})
			.catch((err: unknown) => {
				console.error("Didn't load note", instrument, name, ":", (err as Error).message);
				throw err;
			});

	return instrumentCache[name];
};

export default getNote;
