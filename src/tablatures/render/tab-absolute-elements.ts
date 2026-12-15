/**
 * Tablature Absolute elements factory
 */
import AbsoluteElement from '../../write/creation/elements/absolute-element.ts';
import type { AbsoluteChild, EngravedItem } from '../../write/creation/elements/absolute-element.ts';
import RelativeElement from '../../write/creation/elements/relative-element.ts';
import type RelativeElementClass from '../../write/creation/elements/relative-element.ts';
import type VoiceElement from '../../write/creation/elements/voice-element.ts';
import type { KeyAccidental } from '../../const/key-accidentals.ts';
import type { NotePitch } from '../../data/model.ts';
import type { StringTabPlugin } from '../instruments/tab-string.ts';
import type { TabPosition, TabNumbers } from '../instruments/string-patterns.ts';

/** What the tablature reads from the item a note, bar, clef or key is drawn for. */
interface SourceItem extends EngravedItem {
	accidentals?: KeyAccidental[];
	gracenotes?: TabPosition[] | NotePitch[];
	barNumber?: number;
}

/** A note of the tablature voice: the numbers to play. */
interface TabVoiceNote {
	el_type: 'note';
	startChar: number | undefined;
	endChar: number | undefined;
	notes: Array<{ num: number | string; str: number; pitch: string }>;
	grace?: boolean;
	abselem?: AbsoluteElement;
}

/** An item of the tablature voice: a note, or a bar copied from the staff. */
type TabVoiceItem = TabVoiceNote | { el_type: string | undefined; type: string | undefined; endChar: number | undefined; startChar: number | undefined; abselem: AbsoluteElement };

function isObject(a: unknown): boolean { return a != null && (a as { constructor: unknown }).constructor === Object; }
function cloneObject(dest: object, src: object): void {
	const from = src as Record<string, unknown>;
	for (const prop in from) {
		if (Object.hasOwn(from, prop)) {
			if (!(Array.isArray(from[prop]) || isObject(from[prop]))) {
				(dest as Record<string, unknown>)[prop] = from[prop];
			}
		}
	}
}

function cloneAbsolute(absSrc: AbsoluteElement): AbsoluteElement {
	const returned = new AbsoluteElement({}, 0, 0, '', 0);
	cloneObject(returned, absSrc);
	returned.top = 0;
	returned.bottom = -1;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
	if (absSrc.abcelem) {
		returned.abcelem = {};
		cloneObject(returned.abcelem, absSrc.abcelem);
		if (returned.abcelem.el_type === "note")
			returned.abcelem.el_type = 'tabNumber';
	}
	// TODO-PER: This fixes the classes because the element isn't created at the right time.
	absSrc.cloned = returned
	return returned;
}

function cloneAbsoluteAndRelatives(absSrc: AbsoluteElement, plugin: StringTabPlugin): AbsoluteElement {
	const returned = cloneAbsolute(absSrc);
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
	if (plugin) {
		const children = absSrc.children;
		// proceed with relative as well
		let first = true;
		for (let ii = 0; ii < children.length; ii++) {
			const child = children[ii] as AbsoluteChild;
			const relative = new RelativeElement('', 0, 0, 0);
			cloneObject(relative, child);
			first = plugin.tablature.setRelative(child, relative, first);
			returned.children.push(relative);
		}
	}
	return returned;
}

function buildTabAbsolute(plugin: StringTabPlugin, absX: number, relX: number): AbsoluteElement {
	let tabIcon = 'tab.tiny';
	let tabYPos = 7.5;
	if (plugin.isTabBig) {
		tabIcon = 'tab.big';
		tabYPos = 10;
	}
	const element = {
		el_type: "tab",
		icon: tabIcon,
		Ypos: tabYPos
	};

	// Offset the TAB symbol position if specified in the tab description
	tabYPos += plugin.tabSymbolOffset;

	// With hideTabSymbol this returns undefined, which the caller adds to the voice (see UPSTREAM-BUGS.md).
	let tabAbsolute: AbsoluteElement | undefined;
	// For tablature like whistle tab where you want the TAB symbol hidden
	if (!plugin.hideTabSymbol) {

		tabAbsolute = new AbsoluteElement(element, 0, 0, "symbol", 0);
		tabAbsolute.x = absX;
		// The upstream option is the string "tab", whose `anchor` method becomes the anchor; kept as it is.
		const tabRelative = new RelativeElement(tabIcon, 0, 0, 7.5, "tab" as unknown as ConstructorParameters<typeof RelativeElementClass>[4]);
		tabRelative.x = relX;
		tabAbsolute.children.push(tabRelative);
		if (tabAbsolute.abcelem.el_type == 'tab') {
			tabRelative.pitch = tabYPos;
		}

	}
	return tabAbsolute as AbsoluteElement;
}

function lyricsDim(abs: AbsoluteElement): { bottom: number; height: number } | null {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
	if (abs.extra) {
		for (let ii = 0; ii < abs.extra.length; ii++) {
			const extra = abs.extra[ii] as RelativeElementClass;
			if (extra.type == 'lyric') {
				return {
					bottom: extra.bottom as number,
					height: extra.height
				};
			}
		}
	}
	return null;
}

class TabAbsoluteElements {
	declare accidentals: KeyAccidental[] | null;

	constructor() {
		//console.log("RENDER TabAbsoluteElements constructor")
		this.accidentals = null;
	}

	/**
	 * Build tab absolutes by scanning current staff line absolute array
	 */
	build(plugin: StringTabPlugin,
		staffAbsolute: VoiceElement[],
		tabVoice: TabVoiceItem[],
		voiceIndex: number,
		staffIndex: number,
		keySig: AbsoluteElement | 'none' | null,
		tabVoiceIndex: number): void {
		//console.log("RENDER TabAbsoluteElements build")
		const source = staffAbsolute[staffIndex + voiceIndex] as VoiceElement;
		const dest = staffAbsolute[tabVoiceIndex] as VoiceElement;
		let tabPos: TabNumbers;
		let defNote: TabVoiceNote;
		// Kept across the elements, as upstream's function scope does: a grace note on a rest goes to the last note's element.
		let abs: AbsoluteElement | undefined;
		if (((source.children[0] as AbsoluteElement).abcelem as SourceItem).el_type != 'clef') {
			// keysig missing => provide one for tabs
			if (keySig != 'none') {
				source.children.splice(0, 0, keySig as AbsoluteElement);
			}
		}
		for (let ii = 0; ii < source.children.length; ii++) {
			const absChild = source.children[ii] as AbsoluteElement;
			const absX = absChild.x;
			const relX = absX;
			// if (absChild.children.length > 0) {
			//   relX = absChild.children[0].x;
			// }
			if ((absChild.isClef)) {
				dest.children.push(buildTabAbsolute(plugin, absX, relX));
				if ((absChild.abcelem.type as string).indexOf('-8') >= 0) plugin.semantics.clefTranspose = -12
				if ((absChild.abcelem.type as string).indexOf('+8') >= 0) plugin.semantics.clefTranspose = 12
			}
			switch (absChild.type) {
				case 'staff-extra key-signature':
					// refresh key accidentals
					this.accidentals = (absChild.abcelem as SourceItem).accidentals as KeyAccidental[];
					plugin.semantics.accidentals = this.accidentals;
					break;
				case 'bar': {
					plugin.semantics.measureAccidentals = {}
					let lastBar = false;
					if (ii === source.children.length - 1) {
						// used for final line bar drawing
						// for multi tabs / multi staves
						lastBar = true;
					}
					const cloned = cloneAbsoluteAndRelatives(absChild, plugin);
					if ((cloned.abcelem as SourceItem).barNumber) {
						delete (cloned.abcelem as SourceItem).barNumber;
						for (let bn = 0; bn < cloned.children.length; bn++) {
							if ((cloned.children[bn] as AbsoluteChild).type === "barNumber") {
								cloned.children.splice(bn, 1);
								break;
							}
						}
					}
					cloned.abcelem.lastBar = lastBar;
					dest.children.push(cloned);
					tabVoice.push({
						el_type: absChild.abcelem.el_type,
						type: absChild.abcelem.type,
						endChar: absChild.abcelem.endChar,
						startChar: absChild.abcelem.startChar,
						abselem: cloned
					});
					break;
				}
				case 'rest': {
					const restGraces = graceInRest(absChild);
					if (restGraces) {
						// to number conversion
						tabPos = convertToNumber(plugin, null, restGraces);
						if (tabPos.error) return;
						// build relative for grace
						buildGraceRelativesForRest(plugin, abs as AbsoluteElement, absChild, tabPos.graces as TabPosition[], tabVoice);
					}
					break;
				}
				case 'note': {
					abs = cloneAbsolute(absChild);
					abs.x = (absChild.heads[0] as RelativeElementClass).x + (absChild.heads[0] as RelativeElementClass).w / 2; // center the number
					abs.lyricDim = lyricsDim(absChild);
					const pitches = absChild.abcelem.pitches as NotePitch[];
					const graceNotes = (absChild.abcelem as SourceItem).gracenotes as NotePitch[] | undefined;
					abs.type = 'tabNumber';
					// to number conversion
					tabPos = convertToNumber(plugin, pitches, graceNotes);
					if (tabPos.error) return;
					if (tabPos.graces) {
						// add graces to last note in notes
						const posNote = (tabPos.notes as TabPosition[]).length - 1;
						((tabPos.notes as TabPosition[])[posNote] as TabPosition).graces = tabPos.graces;
					}
					// build relative
					defNote = { el_type: "note", startChar: absChild.abcelem.startChar, endChar: absChild.abcelem.endChar, notes: [] };
					const tabNotes = tabPos.notes as TabPosition[];
					for (let ll = 0; ll < tabNotes.length; ll++) {
						const curNote = tabNotes[ll] as TabPosition;
						if (curNote.graces) {
							for (let mm = 0; mm < curNote.graces.length; mm++) {
								const defGrace: TabVoiceNote = { el_type: "note", startChar: absChild.abcelem.startChar, endChar: absChild.abcelem.endChar, notes: [], grace: true };
								const graceX = getXGrace(absChild, mm);
								const curGrace = curNote.graces[mm] as TabPosition;
								const tabGraceRelative = buildRelativeTabNote(plugin, graceX, defGrace, curGrace, true);
								abs.children.push(tabGraceRelative);
								tabVoice.push(defGrace);
							}
						}
						const tabNoteRelative = buildRelativeTabNote(plugin, abs.x + (absChild.heads[ll] as RelativeElementClass).dx, defNote, curNote, false);
						abs.children.push(tabNoteRelative);
					}
					if (defNote.notes.length > 0) {
						defNote.abselem = abs;
						tabVoice.push(defNote);
						dest.children.push(abs);
					}
					break;
				}
			}
		}
	}
}

function buildRelativeTabNote(plugin: StringTabPlugin, relX: number, def: TabVoiceNote, curNote: TabPosition, isGrace: boolean): RelativeElementClass {
	let strNote = curNote.num;
	if (curNote.note.quarter != null) {
		// add tab quarter => needs to string conversion then
		strNote = strNote.toString();
		strNote += curNote.note.quarter;
	}
	const pitch = plugin.semantics.stringToPitch(curNote.str);
	def.notes.push({ num: strNote, str: curNote.str, pitch: curNote.note.emit() });
	const opt = {
		type: 'tabNumber' as const
	};
	const tabNoteRelative = new RelativeElement(
		strNote, 0, 0, pitch + 0.3, opt);
	tabNoteRelative.x = relX;
	tabNoteRelative.isGrace = isGrace;
	tabNoteRelative.isAltered = curNote.note.isAltered;
	return tabNoteRelative;
}

function getXGrace(abs: AbsoluteElement, index: number): number {
	let found = 0;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
	if (abs.extra) {
		for (let ii = 0; ii < abs.extra.length; ii++) {
			const extra = abs.extra[ii] as RelativeElementClass;
			if ((extra.c as unknown as string).indexOf('noteheads') >= 0) {
				if (found === index) {
					return extra.x + extra.w / 2;
				} else {
					found++;
				}
			}
		}
	}
	return -1;
}

function graceInRest(absElem: AbsoluteElement): NotePitch[] | null | undefined {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
	if (absElem.abcelem) {
		const elem = absElem.abcelem as SourceItem;
		if (elem.rest) {
			return elem.gracenotes as NotePitch[] | undefined;
		}
	}
	return null;
}

function convertToNumber(plugin: StringTabPlugin, pitches: NotePitch[] | null, graceNotes: NotePitch[] | null | undefined): TabNumbers {
	const tabPos = plugin.semantics.notesToNumber(pitches, graceNotes);
	if (tabPos.error) {
		plugin.setError(tabPos.error);
		return tabPos; // give up on error here
	}
	if (tabPos.graces && tabPos.notes) {
		// add graces to last note in notes
		const posNote = tabPos.notes.length - 1;
		(tabPos.notes[posNote] as TabPosition).graces = tabPos.graces;
	}
	return tabPos;
}

function buildGraceRelativesForRest(plugin: StringTabPlugin, abs: AbsoluteElement, absChild: AbsoluteElement, graceNotes: TabPosition[], tabVoice: TabVoiceItem[]): void {
	for (let mm = 0; mm < graceNotes.length; mm++) {
		const defGrace: TabVoiceNote = { el_type: "note", startChar: absChild.abcelem.startChar, endChar: absChild.abcelem.endChar, notes: [], grace: true };
		const graceX = getXGrace(absChild, mm);
		const curGrace = graceNotes[mm] as TabPosition;
		const tabGraceRelative = buildRelativeTabNote(plugin, graceX, defGrace, curGrace, true);
		abs.children.push(tabGraceRelative);
		tabVoice.push(defGrace);
	}
}

export default TabAbsoluteElements;
