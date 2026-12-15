import StringTablature from './string-tablature.ts';
import tabRenderer from '../render/tab-renderer.ts';
import StringPatterns from './string-patterns.ts';
import type { TuneObject } from '../../data/abc_tune.ts';
import type { MusicLine } from '../../data/model.ts';
import type Renderer from '../../write/renderer.ts';
import type { TablatureOptions, TabSettings } from '../abc_tablatures.ts';

/**
 * The plugin that makes tablature for the string instruments.
 */
class StringTabPlugin {
	declare tune: TuneObject;
	declare params: TablatureOptions;
	declare tuneNumber: number;
	declare inError: boolean;
	declare abcTune: TuneObject;
	declare linePitch: number;
	declare nbLines: number;
	declare isTabBig: boolean;
	declare tabSymbolOffset: number;
	declare capo: number | undefined;
	declare transpose: number | undefined;
	declare hideTabSymbol: boolean | undefined;
	declare tablature: StringTablature;
	declare tuning: string[];
	declare semantics: StringPatterns;
	declare error?: string;

	/**
	 * upon init mainly store provided instances for later usage
	 * @param abcTune  the parsed tune AST tree
	 * @param tuneNumber  the number of the tune
	 * @param params  complementary args provided to Tablature Plugin
	 * @param tabSettings  what the instrument needs
	 */
	init(abcTune: TuneObject, tuneNumber: number, params: TablatureOptions, tabSettings: TabSettings): void {
		//console.log("INIT AbcStringTab Plugin.init")
		this.tune = abcTune;
		this.params = params;
		this.tuneNumber = tuneNumber;
		this.inError = false;
		this.abcTune = abcTune;
		this.linePitch = 3;
		this.nbLines = tabSettings.defaultTuning.length;
		this.isTabBig = tabSettings.isTabBig;
		this.tabSymbolOffset = tabSettings.tabSymbolOffset;
		this.capo = params.capo;
		this.transpose = params.visualTranspose;
		this.hideTabSymbol = params.hideTabSymbol;
		this.tablature = new StringTablature(this.nbLines, this.linePitch);
		let tuning = params.tuning;
		if (!tuning) {
			tuning = tabSettings.defaultTuning;
		}
		this.tuning = tuning;
		this.semantics = new StringPatterns(this);
	}

	setError(error?: string): void {
		//console.log("Plugin setError")
		if (error) {
			this.error = error;
			this.inError = true;
			if (this.tune.warnings) {
				this.tune.warnings.push(error);
			} else {
				this.tune.warnings = [error];
			}
		}
	}

	render(renderer: Renderer, line: MusicLine, staffIndex: number): void {
		//console.log("RENDER AbcStringTab Plugin.render")
		if (this.inError) return;
		if (this.tablature.bypass(line)) return;
		tabRenderer(this, renderer, line, staffIndex);
	}
}

//
// Tablature plugin definition
//
const AbcStringTab = function (): { name: string; tablature: typeof StringTabPlugin } {
	return { name: 'StringTab', tablature: StringTabPlugin };
};

export { StringTabPlugin };
export default AbcStringTab;
