import version from './version.ts';
import tuneBook, { TuneBook } from './src/api/abc_tunebook.ts';
import sequence from './src/synth/abc_midi_sequencer.ts';
import strTranspose from './src/str/output.ts';
import renderAbc from './src/api/abc_tunebook_svg.ts';
import tuneMetrics from './src/api/tune-metrics.ts';
import TimingCallbacks from './src/api/abc_timing_callbacks.ts';
import glyphs from './src/write/creation/glyphs.ts';
import type { Glyph } from './src/write/creation/glyphs.ts';
import CreateSynth, { abcjsSoundFontProgramOffsets } from './src/synth/create-synth.ts';
import { urlNoteSource, clearSoundFontCache } from './src/synth/note-source.ts';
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

export const signature = "abcjs-clank v" + version;

export const numberOfTunes = tuneBook.numberOfTunes;
export const renderEngine = tuneBook.renderEngine;
export const extractMeasures = tuneBook.extractMeasures;

export const setGlyph = (name: string, glyph: Glyph): void => { glyphs.setSymbol(name, glyph); };

export { renderAbc, tuneMetrics, TimingCallbacks, strTranspose, TuneBook };

// The synth classes, for `instanceof` and for their types.
export { CreateSynth, SynthController, SynthSequence };
export { urlNoteSource, clearSoundFontCache };

// The tune model: what the parser produces and the renderer and the synth read.
export type * from './src/data/model.ts';
export type { Tune, TuneObject, TimingEvent, NoteTimingEvent, EndTimingEvent, MeterFraction } from './src/data/abc_tune.ts';

// Parsing and rendering.
export type { ParseOptions } from './src/parse/abc_parse.ts';
export type { RenderOptions, EngraverOptions } from './src/api/abc_tunebook_svg.ts';
export type { RenderTarget, RenderEngineParams, RenderEngineCallback, MeasureDef, MeasureList } from './src/api/abc_tunebook.ts';
export type { BookTune, Book } from './src/parse/abc_parse_book.ts';
export type { TuneMetrics } from './src/api/tune-metrics.ts';
export type { WrapOptions, MeasureWidths, WrapExplanation } from './src/parse/wrap_lines.ts';
export type { TablatureOptions, TablatureInstrument } from './src/tablatures/abc_tablatures.ts';
export type { EngraverParams, SelectListener, DragInfo, MeasureSection } from './src/write/engraver-controller.ts';
export type { Analysis } from './src/write/interactive/create-analysis.ts';
export type { SelectableItem, SelectTypes } from './src/write/draw/selectables.ts';
export type { Glyph, GlyphName, GlyphPath, PathCommand } from './src/write/creation/glyphs.ts';

// Timing.
export type { TimingCallbacksOptions, BeatCallback, EventCallback, LineEndCallback, LineEndTiming, LineEndInfo, BeatPosition, BeatDebugInfo, ProgressUnits } from './src/api/abc_timing_callbacks.ts';

// Synth.
export type { NoteSource } from './src/synth/note-source.ts';
export type { SynthOptions } from './src/synth/abc_midi_flattener.ts';
export type { SynthInitOptions, SynthLoadResult, SynthPrimeResult, FlattenedSequence, DebugCallback } from './src/synth/create-synth.ts';
export type { SynthControlOptions } from './src/synth/create-synth-control.ts';
export type { CursorControl, SynthVisualOptions, SynthStatus } from './src/synth/synth-controller.ts';
export type { MidiFileOptions, MidiOutputType } from './src/synth/get-midi-file.ts';
export type { MidiRenderer, MidiTimeSignature } from './src/synth/abc_midi_renderer.ts';
export type { EventPitch, EventGracePitch } from './src/synth/play-event.ts';
export type * from './src/synth/abc_midi_sequencer.ts';

export const synth = {
	CreateSynth: CreateSynth,
	abcjsSoundFontProgramOffsets: abcjsSoundFontProgramOffsets,
	urlNoteSource: urlNoteSource,
	clearSoundFontCache: clearSoundFontCache,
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

const abcjs = {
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
