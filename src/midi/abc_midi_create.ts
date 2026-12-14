//    abc_midi_create.ts: Turn a linear series of events into a midi file.

import rendererFactory from '../synth/abc_midi_renderer.js';
import type { MidiRenderer } from '../synth/abc_midi_renderer.js';
import type { SynthOptions } from '../synth/abc_midi_flattener.js';
import type { TuneObject } from '../data/abc_tune.ts';

/** A note starting (volume above 0) or ending (volume 0) at one time. */
interface NoteChange {
	pitch: number;
	volume: number;
	cents?: number | undefined;
}

const baseDuration = 480*4; // nice and divisible, equals 1 whole note

/** The MIDI file of a parsed tune, as a `data:audio/midi,` URL. */
function create(abcTune: TuneObject, options?: SynthOptions): string {
	if (options === undefined) options = {};
	const commands = abcTune.setUpAudio(options);
	const midi = rendererFactory();
	// A title with font changes is an array; upstream passes it on as is, and
	// the renderer throws for it (see UPSTREAM-BUGS.md).
	let title = abcTune.metaText.title as string | undefined;
	if (title && title.length > 128) title = title.substring(0, 124) + '...';
	const key = abcTune.getKeySignature();
	const time = abcTune.getMeterFraction();

	// MAE 7 July 2024 - Fix for */8 meter tempos
	let tempo = commands.tempo;

	let beatsPerSecond = tempo / 60;

	// Fix tempo for compound meters
	if (time.den === 8 && time.num !== 5 && time.num !== 7){

		// Compute the tempo based on the actual milliseconds per measure, scaled by the number of eight notes and halved to get tempo in bpm.
		const msPerMeasure = abcTune.millisecondsPerMeasure();

		tempo = (60000 / (msPerMeasure/time.num)) / 2;

		beatsPerSecond = tempo/60;

	}

	//var beatLength = abcTune.getBeatLength();
	midi.setGlobalInfo(tempo, title, key, time);

	for (const [i, track] of commands.tracks.entries()) {
		midi.startTrack();
		const notePlacement: Record<number, NoteChange[]> = {};
		for (const event of track) {
			switch (event.cmd) {
				case 'text':
					midi.setText(event.type, event.text);
					break;
				case 'program': {
					let pan = 0;
					if (options.pan && options.pan.length > i)
						// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- i is within pan
						pan = options.pan[i]!;
					if (event.instrument === 128) {
						// If we're using the percussion voice, change to Channel 10
						midi.setChannel(9, pan);
						midi.setInstrument(0);
					} else {
						midi.setChannel(event.channel, pan);
						midi.setInstrument(event.instrument);
					}
					break;
				}
				case 'note': {
					const gapLengthInBeats = event.gap * beatsPerSecond;
					const start = event.start;
					// The staccato and legato are indicated by event.gap.
					// event.gap is in seconds but the durations are in whole notes.
					const end = start + event.duration - gapLengthInBeats;
					const starting = notePlacement[start] ?? [];
					notePlacement[start] = starting;
					starting.push({ pitch: event.pitch, volume: event.volume, cents: event.cents });
					const ending = notePlacement[end] ?? [];
					notePlacement[end] = ending;
					ending.push({ pitch: event.pitch, volume: 0 });
					break;
				}
				default:
					// Unreachable for the commands the flattener makes.
					console.log("MIDI create Unknown: " + (event as { cmd: string }).cmd);
			}
		}
		addNotes(midi, notePlacement, baseDuration);
		midi.endTrack();
	}

	return midi.getData();
}

function addNotes(midi: MidiRenderer, notePlacement: Record<number, NoteChange[]>, baseDuration: number) {
	const times = Object.keys(notePlacement).map(time => parseFloat(time));
	times.sort(function(a,b) {
		return a - b;
	});
	let lastTime = 0;
	for (const time of times) {
		// eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the times are the keys
		const events = notePlacement[time]!;
		if (time > lastTime) {
			const distance = (time - lastTime) * baseDuration;
			midi.addRest(distance);
			lastTime = time;
		}
		for (const event of events) {
			if (event.volume) {
				midi.startNote(event.pitch, event.volume, event.cents);
			} else {
				midi.endNote(event.pitch);
			}
		}
	}
}

export default create;
