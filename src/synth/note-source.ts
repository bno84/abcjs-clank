/**
 * Where the synth gets the sound of one note from.
 * The built-in source loads mp3 files from a URL (`urlNoteSource`). Other sources (a SoundFont file, say) can be passed as `options.noteSource`.
 */
export interface NoteSource {
	/** Get the decoded sound of a note. Asking again for the same note must not load it again. */
	getNote(instrument: string, noteName: string, ctx: BaseAudioContext): Promise<AudioBuffer>;
	/** The sound of a note that was asked for before, loaded or still loading. `undefined` if it wasn't. */
	peek(instrument: string, noteName: string): Promise<AudioBuffer> | undefined;
	/** Drop everything that was loaded. */
	clear(): void;
}

/** Ends in a slash, so the instrument name can be appended. */
function normalizeUrl(url: string): string {
	return url.endsWith('/') ? url : url + '/';
}

/**
 * A note source that loads `<baseUrl><instrument>-mp3/<noteName>.mp3`, the layout of the midi-js-soundfonts.
 * It keeps its own cache of the decoded notes.
 */
export function urlNoteSource(baseUrl: string): NoteSource {
	const url = normalizeUrl(baseUrl);
	const cache = new Map<string, Promise<AudioBuffer>>();
	const key = (instrument: string, noteName: string) => instrument + ':' + noteName;

	return {
		getNote(instrument, noteName, ctx) {
			const k = key(instrument, noteName);
			const cached = cache.get(k);
			if (cached)
				return cached;
			const noteUrl = url + instrument + "-mp3/" + noteName + ".mp3";
			const promise = fetch(noteUrl)
				.then(function (response) {
					if (!response.ok)
						throw Error("Can't load sound at " + noteUrl + ' status=' + response.status);
					return response.arrayBuffer();
				})
				.then(function (data) {
					return ctx.decodeAudioData(data).catch(function () {
						throw Error("Can't decode sound at " + noteUrl);
					});
				})
				.catch(function (err: unknown) {
					// Forget the failure, so that asking again tries again.
					if (cache.get(k) === promise)
						cache.delete(k);
					console.error("Didn't load note", instrument, noteName, ":", (err as Error).message);
					throw err;
				});
			cache.set(k, promise);
			return promise;
		},
		peek(instrument, noteName) {
			return cache.get(key(instrument, noteName));
		},
		clear() {
			cache.clear();
		},
	};
}

const urlSources = new Map<string, NoteSource>();

/** The note source for a `soundFontUrl`. The same URL (with or without the trailing slash) gives the same source, so its notes are loaded once. */
export function soundFontNoteSource(soundFontUrl: string): NoteSource {
	const url = normalizeUrl(soundFontUrl);
	let source = urlSources.get(url);
	if (!source) {
		source = urlNoteSource(url);
		urlSources.set(url, source);
	}
	return source;
}

/** Drop the loaded notes of the soundfont at this URL, or of every soundfont loaded through `soundFontUrl` if no URL is given. */
export function clearSoundFontCache(soundFontUrl?: string): void {
	if (soundFontUrl === undefined) {
		urlSources.forEach(function (source) { source.clear(); });
		return;
	}
	urlSources.get(normalizeUrl(soundFontUrl))?.clear();
}
