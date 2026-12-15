export interface LoadedNote {
	instrument: string;
	name: string;
	status: string;
	audioBuffer: AudioBuffer;
	/** Set for a note that failed. */
	message?: string;
}

const soundsCache: Record<string, Record<string, Promise<LoadedNote>>> = {
};

export default soundsCache;
