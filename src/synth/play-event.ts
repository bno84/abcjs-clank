import SynthSequence from './synth-sequence.ts';
import CreateSynth from './create-synth.ts';
import activeAudioContext from './active-audio-context.ts';
import type { DebugCallback } from './create-synth.ts';

/** A note to play. */
export interface EventPitch {
	instrument: number;
	pitch: number;
	duration: number;
	volume: number;
	cents?: number;
}

/** A grace note to play before the first note. */
export interface EventGracePitch {
	pitch: number;
	volume: number;
	cents?: number;
}

function playEvent(midiPitches: EventPitch[], midiGracePitches: EventGracePitch[] | undefined, millisecondsPerMeasure: number, soundFontUrl: string, debugCallback?: DebugCallback): Promise<void> {
	const sequence = new SynthSequence();

	for (let i = 0; i < midiPitches.length; i++) {
		const note = midiPitches[i] as EventPitch;
		const trackNum = sequence.addTrack();
		sequence.setInstrument(trackNum, note.instrument);
		if (i === 0 && midiGracePitches) {
			for (let j = 0; j < midiGracePitches.length; j++) {
				const grace = midiGracePitches[j] as EventGracePitch;
				sequence.appendNote(trackNum, grace.pitch, 1 / 64, grace.volume, grace.cents);
			}
		}
		sequence.appendNote(trackNum, note.pitch, note.duration, note.volume, note.cents);
	}

	const ac = activeAudioContext();
	if (ac.state === "suspended") {
		return ac.resume().then(function () {
			return doPlay(sequence, millisecondsPerMeasure, soundFontUrl, debugCallback);
		});
	} else {
		return doPlay(sequence, millisecondsPerMeasure, soundFontUrl, debugCallback);
	}
}

function doPlay(sequence: SynthSequence, millisecondsPerMeasure: number, soundFontUrl: string, debugCallback?: DebugCallback): Promise<void> {
	const buffer = new CreateSynth();
	return buffer.init({
		sequence: sequence,
		millisecondsPerMeasure: millisecondsPerMeasure,
		options: { soundFontUrl: soundFontUrl },
		debugCallback: debugCallback,
	}).then(function () {
		return buffer.prime();
	}).then(function () {
		buffer.start();
		return Promise.resolve();
	});
}

export default playEvent;
