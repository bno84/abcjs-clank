// Convert the input structure to a more useful structure where each item has a length of its own.

import instrumentIndexToName from './instrument-index-to-name.ts';
import type { AudioTrackEvent } from './abc_midi_flattener.ts';

/** A note with its own start and end, in whole notes. */
export interface NoteMapItem {
	pitch: number;
	instrument: string | undefined;
	start: number;
	end: number;
	volume: number;
	startChar?: number;
	endChar?: number;
	style?: string;
	cents?: number;
}

/** The tracks a synth plays. */
export interface NoteMapSequence {
	tracks: AudioTrackEvent[][];
}

const createNoteMap = function(sequence: NoteMapSequence): NoteMapItem[][] {
	const map: NoteMapItem[][] = [];
	for (let i = 0; i < sequence.tracks.length; i++)
		map.push([]);

	// TODO-PER: handle more than one note in a track
	let currentInstrument = instrumentIndexToName[0];
	// ev.start and ev.duration are in whole notes. Need to turn them into
	sequence.tracks.forEach(function(track: AudioTrackEvent[], i: number) {
		track.forEach(function(ev) {
			switch (ev.cmd) {
				case "note": {
					// ev contains:
					// {"cmd":"note","pitch":72,"volume":95,"start":0.125,"duration":0.25,"instrument":0,"gap":0}
					// where start and duration are in whole notes, gap is in 1/1920 of a second (i.e. MIDI ticks)
					const inst = ev.instrument !== undefined ? instrumentIndexToName[ev.instrument] : currentInstrument
					if (ev.duration > 0) {
						let gap = ev.gap ? ev.gap : 0;
						const len = ev.duration;
						gap = Math.min(gap, len * 2 / 3);
						const obj: NoteMapItem = {
							pitch: ev.pitch,
							instrument: inst,
							start: Math.round((ev.start) * 1000000)/1000000,
							end: Math.round((ev.start + len - gap) * 1000000)/1000000,
							volume: ev.volume
						};
						if (ev.startChar)
							obj.startChar = ev.startChar;
						if (ev.endChar)
							obj.endChar = ev.endChar;
						if (ev.style)
							obj.style = ev.style;
						if (ev.cents)
							obj.cents = ev.cents;
						(map[i] as NoteMapItem[]).push(obj);
					}
					break;
				}
				case "program":
					currentInstrument = instrumentIndexToName[ev.instrument];
					break;
				case "text":
					// Ignore the track names - that is just for midi files.
					break;
				default:
					// TODO-PER: handle other event types
					console.log("Unhandled midi event", ev);
			}
		});
	});
	return map;
};

export default createNoteMap;
