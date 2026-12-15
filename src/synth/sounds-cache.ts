export interface LoadedNote {
	instrument: string;
	name: string;
	status: string;
	audioBuffer: AudioBuffer;
	/** Set for a note that failed. */
	message?: string;
}

/** The decoded notes of one soundfont: instrument, then note name. */
export type SoundsCache = Record<string, Record<string, Promise<LoadedNote>>>;

const soundsCaches: Record<string, SoundsCache> = {};

/** The cache of the soundfont at this url. Each soundfont has its own: the same note of another soundfont is another sound. */
export function getSoundsCache(url: string): SoundsCache {
	return soundsCaches[url] ?? (soundsCaches[url] = {});
}
