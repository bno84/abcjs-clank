import tunebook from '../api/abc_tunebook.ts';
import type { RenderEngineParams } from '../api/abc_tunebook.ts';
import midiCreate from '../midi/abc_midi_create.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { SynthOptions } from './abc_midi_flattener.ts';

/** The ways to get the MIDI file: a link to it, a `data:` URL, or its bytes. */
export type MidiOutputType = 'link' | 'encoded' | 'binary';

export interface MidiFileOptions extends SynthOptions {
	midiOutputType?: MidiOutputType;
	generateInline?: boolean;
	downloadClass?: string;
	preTextDownload?: string;
	downloadLabel?: string | ((tune: TuneObject, index: number) => string);
	postTextDownload?: string;
	fileName?: string;
}

/**
 * Makes the MIDI file of a tune. For the ABC of a tune book it makes one for
 * each tune.
 */
function getMidiFile(source: string, options?: MidiFileOptions): Array<string | Uint8Array>;
function getMidiFile(source: TuneObject, options?: MidiFileOptions): string | Uint8Array;
function getMidiFile(source: string | TuneObject, options?: MidiFileOptions): string | Uint8Array | Array<string | Uint8Array> {
	const params: MidiFileOptions = {};
	if (options) {
		for (const key in options) {
			if (Object.hasOwn(options, key)) {
				(params as Record<string, unknown>)[key] = (options as Record<string, unknown>)[key];
			}
		}
	}
	params.generateInline = false;

	function callback(_div: unknown, tune: TuneObject, index: number): string | Uint8Array {
		const downloadMidi = midiCreate(tune, params);
		switch (params.midiOutputType) {
			case "encoded":
				return downloadMidi;
			case "binary": {
				let decoded = downloadMidi.replace("data:audio/midi,", "");
				decoded = decoded.replace(/MThd/g,"%4d%54%68%64");
				decoded = decoded.replace(/MTrk/g,"%4d%54%72%6b");
				const buffer = new ArrayBuffer(decoded.length/3);
				const output = new Uint8Array(buffer);
				for (let i = 0; i < decoded.length/3; i++) {
					const p = i*3+1;
					const d = parseInt(decoded.substring(p, p+2), 16);
					output[i] = d;
				}
				return output;
			}
			case "link":
			default:
				return generateMidiDownloadLink(tune, params, downloadMidi, index);
		}
	}

	if (typeof source === "string")
		// The options go to the parser whole, which reads the ones it knows.
		return tunebook.renderEngine(callback, "*", source, params as unknown as RenderEngineParams) as Array<string | Uint8Array>;
	else
		return callback(null, source, 0);
}

function isFunction(functionToCheck: unknown): boolean {
	const getType = {};
	return !!functionToCheck && getType.toString.call(functionToCheck) === '[object Function]';
}

const generateMidiDownloadLink = function(tune: TuneObject, midiParams: MidiFileOptions, midi: string, index: number): string {
	const divClasses = ['abcjs-download-midi', 'abcjs-midi-' + index]
	if (midiParams.downloadClass)
		divClasses.push(midiParams.downloadClass)
	let html = '<div class="' + divClasses.join(' ') + '">';
	if (midiParams.preTextDownload)
		html += midiParams.preTextDownload;
	// A title with font changes is an array; upstream treats it as a string and throws below (see UPSTREAM-BUGS.md).
	let title = (tune.metaText.title ? tune.metaText.title : 'Untitled') as string;
	let label: string;
	if (midiParams.downloadLabel && isFunction(midiParams.downloadLabel))
		label = (midiParams.downloadLabel as (tune: TuneObject, index: number) => string)(tune, index);
	else if (midiParams.downloadLabel)
		label = (midiParams.downloadLabel as string).replace(/%T/, title);
	else
		label = "Download MIDI for \"" + title + "\"";
	title = title.toLowerCase().replace(/'/g, '').replace(/\W/g, '_').replace(/__/g, '_');
	const filename = (midiParams.fileName) ? midiParams.fileName :  title + '.midi';
	html += '<a download="' + filename + '" href="' + midi + '">' + label + '</a>';
	if (midiParams.postTextDownload)
		html += midiParams.postTextDownload;
	return html + "</div>";
};


export default getMidiFile;
