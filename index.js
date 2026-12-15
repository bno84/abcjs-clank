import version from './version.js';
import tuneBook from './src/api/abc_tunebook.js';
import sequence from './src/synth/abc_midi_sequencer.ts';
import strTranspose from './src/str/output.ts';
import renderAbc from './src/api/abc_tunebook_svg.js';
import tuneMetrics from './src/api/tune-metrics.js';
import TimingCallbacks from './src/api/abc_timing_callbacks.js';
import glyphs from './src/write/creation/glyphs.ts';
import CreateSynth from './src/synth/create-synth.ts';
import instrumentIndexToName from './src/synth/instrument-index-to-name.ts';
import pitchToNoteName from './src/synth/pitch-to-note-name.ts';
import SynthSequence from './src/synth/synth-sequence.ts';
import CreateSynthControl from './src/synth/create-synth-control.ts';
import registerAudioContext from './src/synth/register-audio-context.ts';
import activeAudioContext from './src/synth/active-audio-context.ts';
import supportsAudio from './src/synth/supports-audio.ts';
import playEvent from './src/synth/play-event.ts';
import SynthController from './src/synth/synth-controller.ts';
import getMidiFile from './src/synth/get-midi-file.ts';
import midiRenderer from './src/synth/abc_midi_renderer.ts';

export var signature = "abcjs-clank v" + version;

export var numberOfTunes = tuneBook.numberOfTunes;
export var TuneBook = tuneBook.TuneBook;
export var renderEngine = tuneBook.renderEngine;
export var extractMeasures = tuneBook.extractMeasures;

export var setGlyph = glyphs.setSymbol;

export { renderAbc, tuneMetrics, TimingCallbacks, strTranspose };

export var synth = {
	CreateSynth: CreateSynth,
	instrumentIndexToName: instrumentIndexToName,
	pitchToNoteName: pitchToNoteName,
	SynthController: SynthController,
	SynthSequence: SynthSequence,
	CreateSynthControl: CreateSynthControl,
	registerAudioContext: registerAudioContext,
	activeAudioContext: activeAudioContext,
	supportsAudio: supportsAudio,
	playEvent: playEvent,
	getMidiFile: getMidiFile,
	sequence: sequence,
	midiRenderer: midiRenderer,
};

var abcjs = {
	signature: signature,
	numberOfTunes: numberOfTunes,
	TuneBook: TuneBook,
	renderEngine: renderEngine,
	extractMeasures: extractMeasures,
	renderAbc: renderAbc,
	tuneMetrics: tuneMetrics,
	TimingCallbacks: TimingCallbacks,
	setGlyph: setGlyph,
	strTranspose: strTranspose,
	synth: synth,
};

export default abcjs;
