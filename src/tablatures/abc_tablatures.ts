/*
 * Tablature Plugins
 * tablature are defined dynamically and registered inside abcjs
 * by calling abcTablatures.register(plugin) 
 * where plugin represents a plugin instance 
 * 
 */

// This is the only entry point to the tablatures. It is called both after parsing a tune and just before engraving

import TabString from './instruments/tab-string.ts';
import type { StringTabPlugin } from './instruments/tab-string.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { TuneLine } from '../data/model.ts';
import type Renderer from '../write/renderer.ts';

/** The instruments that tablature can be made for. An empty one leaves that staff without. */
export type TablatureInstrument = 'violin' | 'fiddle' | 'mandolin' | 'guitar' | 'fiveString' | '';

/** The `tablature` option of `renderAbc`: one entry for each staff. */
export interface TablatureOptions {
	instrument?: TablatureInstrument | undefined;
	/** The fret of the capo; the strings are tuned higher by it. */
	capo?: number | undefined;
	/** The label before the tab; `%T` is replaced by the tuning. */
	label?: string | undefined;
	/** The notes of the open strings, from the lowest. */
	tuning?: string[] | undefined;
	/** The highest note to make tab for. */
	highestNote?: string | undefined;
	hideTabSymbol?: boolean | undefined;
	/** Only the first staff of the tune gets the label. */
	firstStaffOnly?: boolean | undefined;
	/** Set while drawing: no label. */
	suppress?: boolean | undefined;
	/** Set from the `visualTranspose` option. */
	visualTranspose?: number | undefined;
	abcSrc?: string | undefined;
}

/** The list of `TablatureOptions`; `renderAbc` adds the id of the warnings element. */
export type TablatureList = TablatureOptions[] & { warning_id?: string; abcSrc?: string };

/** What an instrument needs to make its tablature. */
export interface TabSettings {
	name: string;
	defaultTuning: string[];
	isTabBig: boolean;
	tabSymbolOffset: number;
}

/** A tablature plugin to register. */
export interface TablaturePlugin {
	name: string;
	tablature: typeof StringTabPlugin;
}

/** The tablature of one staff of a tune, as the layout runs it. */
export interface PluginInstance {
	classz: typeof StringTabPlugin;
	tuneNumber: number;
	params: TablatureOptions;
	instance: StringTabPlugin | null;
	tabType: TabSettings;
}

/** What `preparePlugins` reads from the options of `renderAbc`. */
interface TablatureParams {
	tablature?: TablatureOptions[] | undefined;
	visualTranspose?: number | undefined;
}

/* extend the table below when adding a new instrument plugin */

// Existing tab classes 
const pluginTab: Record<string, TabSettings> = {
	'violin': { name: 'StringTab', defaultTuning: ['G,', 'D', 'A', 'e'], isTabBig: false, tabSymbolOffset: 0 },
	'fiddle': { name: 'StringTab', defaultTuning: ['G,', 'D', 'A', 'e'], isTabBig: false, tabSymbolOffset: 0 },
	'mandolin': { name: 'StringTab', defaultTuning: ['G,', 'D', 'A', 'e'], isTabBig: false, tabSymbolOffset: 0 },
	'guitar': { name: 'StringTab', defaultTuning: ['E,', 'A,', 'D', 'G', 'B', 'e'], isTabBig: true, tabSymbolOffset: 0 },
	'fiveString': { name: 'StringTab', defaultTuning: ['C,', 'G,', 'D', 'A', 'e'], isTabBig: false, tabSymbolOffset: -.95 },
};

const abcTablatures = {

	inited: false,
	plugins: {} as Record<string, typeof StringTabPlugin>,


	/**
	 * to be called once per plugin for registration 
	 * @param {*} plugin 
	 */
	register: function (plugin: TablaturePlugin): void {
		const name = plugin.name;
		const tablature = plugin.tablature;
		this.plugins[name] = tablature;
	},

	setError: function (tune: TuneObject, msg: string): void {
		if (tune.warnings) {
			// `warning` is not a field, so this throws (see UPSTREAM-BUGS.md).
			(tune as unknown as { warning: string[] }).warning.push(msg);
		} else {
			tune.warnings = [msg];
		}
	},

	/**
	 * handle params for current processed score
	 * @param {*} tune current tune 
	 * @param {*} tuneNumber number in tune list
	 * @param {*} params params to be processed for tablature
	 * @return prepared tablatures plugin instances for current tune
	 */
	preparePlugins: function (tune: TuneObject, tuneNumber: number, params: TablatureParams): Array<PluginInstance | null> | null {
		// Called after parsing a tune and before engraving it
		if (!this.inited) {
			// TODO-PER: I don't think this is needed - the plugin array can be hard coded, right?
			this.register(TabString());
			this.inited = true;
		}
		let returned: Array<PluginInstance | null> | null = null;
		if (params.tablature) {
			// validate requested plugins 
			const tabs = params.tablature;
			returned = [];
			for (let ii = 0; ii < tabs.length; ii++) {
				const args = tabs[ii] as TablatureOptions;
				const instrument = args['instrument'];
				if (instrument == null) {
					this.setError(tune, "tablature 'instrument' is missing");
					return returned;
				}
				const tabName = pluginTab[instrument];
				let plugin: typeof StringTabPlugin | null | undefined = null;
				if (tabName) {
					plugin = this.plugins[tabName.name];
				}
				if (plugin) {
					if (params.visualTranspose != 0) {
						// populate transposition request to tabs
						args.visualTranspose = params.visualTranspose;
					}
					args.abcSrc = (params.tablature as TablatureList).abcSrc;
					const pluginInstance: PluginInstance = {
						classz: plugin,
						tuneNumber: tuneNumber,
						params: args,
						instance: null,
						tabType: tabName as TabSettings,
					};
					// proceed with tab plugin  init 
					// plugin.init(tune, tuneNumber, args, ii);
					returned.push(pluginInstance);
				} else if (instrument === '') {
					// create a placeholder - there is no tab for this staff
					returned.push(null)
				} else {
					// unknown tab plugin 
					//this.emit_error('Undefined tablature plugin: ' + tabName)
					this.setError(tune, 'Undefined tablature plugin: ' + instrument);
					return returned;
				}
			}
		}
		return returned;
	},

	/**
	 * Call requested plugin
	 * @param {*} renderer 
	 * @param {*} abcTune 
	 */
	layoutTablatures: function layoutTablatures(renderer: Renderer, abcTune: TuneObject): void {
		const tabs = abcTune.tablatures as Array<PluginInstance | null>;

		// chack tabs request for each staffs
		let staffLineCount = 0;

		// Clear the suppression flag
		if (tabs.length > 0) {
			const nTabs = tabs.length;
			for (let kk = 0; kk < nTabs; ++kk) {
				const tab = tabs[kk];
				if (tab && tab.params.firstStaffOnly) {
					tab.params.suppress = false;
				}
			}
		}

		for (let ii = 0; ii < abcTune.lines.length; ii++) {
			const line = abcTune.lines[ii] as TuneLine;

			if (line.staff) {
				staffLineCount++;
			}

			// MAE 27Nov2023
			// If tab param "firstStaffOnly", remove the tab label after the first staff
			if (staffLineCount > 1) {
				if (tabs.length > 0) {
					const nTabs = tabs.length;
					for (let kk = 0; kk < nTabs; ++kk) {
						// A staff without tablature is null, which throws here (see UPSTREAM-BUGS.md).
						const tab = tabs[kk] as PluginInstance;
						if (tab.params.firstStaffOnly) {
							// Set the staff draw suppression flag
							tab.params.suppress = true;
						}
					}
				}
			}

			const curStaff = line.staff;
			if (curStaff) {
				const maxStaves = curStaff.length
				for (let jj = 0; jj < curStaff.length; jj++) {

					const tabPlugin = tabs[jj];
					if (tabPlugin && jj < maxStaves) {
						// tablature requested for staff
						if (tabPlugin.instance == null) {
							//console.log("★★★★ Tab Init line: " + ii + " staff: " + jj)
							tabPlugin.instance = new tabPlugin.classz();
							// plugin.init(tune, tuneNumber, args, ii);
							// call initer first
							tabPlugin.instance.init(abcTune,
								tabPlugin.tuneNumber,
								tabPlugin.params,
								tabPlugin.tabType
							);
						}
						// render next
						//console.log("★★★★ Tab Render line: " + ii + " staff: " + jj)
						tabPlugin.instance.render(renderer, line, jj);
					}
				}
			}
		}
	},

};


export default abcTablatures;
