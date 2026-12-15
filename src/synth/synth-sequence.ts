import type { AudioTrack, AudioTrackNote, AudioTrackProgram } from './abc_midi_flattener.ts';

/** The tracks to play, built by hand with `addTrack`, `setInstrument` and `appendNote`. */
class SynthSequence {
	declare tracks: AudioTrack[];
	declare totalDuration: number;
	declare currentInstrument: number[];
	declare starts: number[];
	declare addTrack: () => number;
	declare setInstrument: (trackNumber: number, instrumentNumber: number) => void;
	declare appendNote: (trackNumber: number, pitch: number, durationInMeasures: number, volume: number, cents?: number) => void;

constructor() {
	const self = this;
	self.tracks = [];
	self.totalDuration = 0;
	self.currentInstrument = [];
	self.starts = [];

	self.addTrack = function() {
		self.tracks.push([]);
		self.currentInstrument.push(0);
		self.starts.push(0);
		return self.tracks.length - 1;
	};

	self.setInstrument = function(trackNumber, instrumentNumber) {
		const program: AudioTrackProgram = {
			channel: 0,
			cmd: "program",
			instrument: instrumentNumber
		};
		(self.tracks[trackNumber] as AudioTrack).push(program);
		self.currentInstrument[trackNumber] = instrumentNumber;
	};

	self.appendNote = function(trackNumber, pitch, durationInMeasures, volume, cents) {
		const note: AudioTrackNote = {
			cmd: "note",
			duration: durationInMeasures,
			gap: 0,
			instrument: self.currentInstrument[trackNumber],
			pitch: pitch,
			start: self.starts[trackNumber] as number,
			volume: volume
		};
		if (cents)
			note.cents = cents;
		(self.tracks[trackNumber] as AudioTrack).push(note);
		self.starts[trackNumber] = (self.starts[trackNumber] as number) + durationInMeasures;

		self.totalDuration = Math.max(self.totalDuration, self.starts[trackNumber]);
	};
}
}

export default SynthSequence;
