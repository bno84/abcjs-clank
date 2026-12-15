import VoiceElement from '../../write/creation/elements/voice-element.ts';
import TabAbsoluteElements from './tab-absolute-elements.ts';
import spacing from '../../write/helpers/spacing.ts';
import type { MusicLine, Staff } from '../../data/model.ts';
import type Renderer from '../../write/renderer.ts';
import type { SpecialY } from '../../write/creation/elements/absolute-element.ts';
import type StaffGroupElement from '../../write/creation/elements/staff-group-element.ts';
import type { StaffGroupStaff } from '../../write/creation/elements/staff-group-element.ts';
import type { StringTabPlugin } from '../instruments/tab-string.ts';
import type AbsoluteElement from '../../write/creation/elements/absolute-element.ts';

/** An element of a list that is known to be there. */
function at<T>(list: T[], index: number): T {
	return list[index] as T;
}

function initSpecialY(): SpecialY {
	return {
		tempoHeightAbove: 0,
		partHeightAbove: 0,
		volumeHeightAbove: 0,
		dynamicHeightAbove: 0,
		endingHeightAbove: 0,
		chordHeightAbove: 0,
		lyricHeightAbove: 0,
		lyricHeightBelow: 0,
		chordHeightBelow: 0,
		volumeHeightBelow: 0,
		dynamicHeightBelow: 0
	};
}

function getLyricHeight(voice: VoiceElement): number {
	let maxLyricHeight = 0;
	for (let ii = 0; ii < voice.children.length; ii++) {
		const curAbs = at(voice.children, ii);
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- always set; the check is upstream's
		if (curAbs.specialY) {
			if (curAbs.specialY.lyricHeightBelow > maxLyricHeight) {
				maxLyricHeight = curAbs.specialY.lyricHeightBelow;
			}
		}
	}
	return maxLyricHeight; // add spacing
}

function buildTabName(plugin: StringTabPlugin, renderer: Renderer, dest: VoiceElement): number {
	const stringSemantics = plugin.semantics;
	const textSize = renderer.controller.getTextSize;
	const tabName = stringSemantics.tabInfos(plugin);
	const suppress = stringSemantics.suppress(plugin);
	let doDraw = true;

	if (suppress) {
		doDraw = false
	}


	if (doDraw) {
		const size = textSize.calc(tabName, 'tablabelfont', 'text instrumentname');
		dest.tabNameInfos = {
			textSize: { height: size.height, width: size.width },
			name: tabName
		};
		return size.height;
	}
	return 0

}

function islastTabInStaff(index: number, staffGroup: StaffGroupStaff[]): boolean {
	if (at(staffGroup, index).isTabStaff) {
		if (index === staffGroup.length - 1) return true;
		if (at(staffGroup, index + 1).isTabStaff) {
			return false;
		} else {
			return true;
		}
	}
	return false;
}

function getStaffNumbers(staffs: StaffGroupStaff[]): number {
	let nbStaffs = 0;
	for (let ii = 0; ii < staffs.length; ii++) {
		if (!at(staffs, ii).isTabStaff) {
			nbStaffs++;
		}
	}
	return nbStaffs;
}

function getParentStaffIndex(staffs: StaffGroupStaff[], index: number): number {
	for (let ii = index; ii >= 0; ii--) {
		if (!at(staffs, ii).isTabStaff) {
			return ii;
		}
	}
	return -1;
}


function linkStaffAndTabs(staffs: StaffGroupStaff[]): void {
	for (let ii = 0; ii < staffs.length; ii++) {
		if (at(staffs, ii).isTabStaff) {
			// link to parent staff
			const parentIndex = getParentStaffIndex(staffs, ii);
			at(staffs, ii).hasStaff = at(staffs, parentIndex);
			if (!at(staffs, parentIndex).hasTab) at(staffs, parentIndex).hasTab = [];
			(at(staffs, parentIndex).hasTab as StaffGroupStaff[]).push(at(staffs, ii));
		}
	}
}

function isMultiVoiceSingleStaff(staffs: StaffGroupStaff[], parent: StaffGroupStaff): boolean {
	if (getStaffNumbers(staffs) === 1) {
		if (parent.voices.length > 1) return true;
	}
	return false;
}


function getNextTabPos(tabIndex: number, staffGroup: StaffGroupStaff[]): number {
	let startIndex = 0;
	let handledVoices = 0;
	let nbVoices = 0;
	for (;;) {
		//for (let ii = 0; ii < staffGroup.length; ii++) {
		if (!staffGroup[startIndex])
			return -1;
		if (!at(staffGroup, startIndex).isTabStaff) {
			nbVoices = at(staffGroup, startIndex).voices.length; // get number of staff voices
		}
		if (at(staffGroup, startIndex).isTabStaff) {
			handledVoices++;
			if (islastTabInStaff(startIndex, staffGroup)) {
				if (handledVoices < nbVoices) return startIndex + 1;
			}
		} else {
			handledVoices = 0;
			if (startIndex >= tabIndex) {
				if (startIndex + 1 == staffGroup.length) return startIndex + 1;
				if (!at(staffGroup, startIndex + 1).isTabStaff) return startIndex + 1;
			}
		}
		startIndex++;
		// out of space case
		if (startIndex > staffGroup.length) return -1;
	}
}

function getLastStaff(staffs: StaffGroupStaff[], lastTab: number): StaffGroupStaff | null {
	for (let ii = lastTab; ii >= 0; ii--) {
		if (!at(staffs, ii).isTabStaff) {
			return at(staffs, ii);
		}
	}
	return null;
}

function checkVoiceKeySig(voices: VoiceElement[], ii: number): AbsoluteElement | 'none' | null {
	const curVoice = at(voices, ii);
	// on multivoice multistaff only the first voice has key signature
	// folling consecutive do not have one => we should provide the first voice key sig back then
	const elem0 = at(curVoice.children, 0).abcelem;
	if (elem0.el_type === 'clef') return null;
	if (ii == 0) {
		// not found => clef=none case
		return 'none';
	}
	return at(at(voices, ii - 1).children, 0);
}

function tabRenderer(plugin: StringTabPlugin, renderer: Renderer, line: MusicLine, staffIndex: number): void {
	//console.log("RENDER tabRenderer")
	const absolutes = new TabAbsoluteElements();
	// A staff that only has a clef and the voices of its tablature; the rest of a staff is not read.
	const tabStaff = {
		clef: {
			type: 'TAB'
		}
	} as { clef: { type: string }; voices: Array<Parameters<TabAbsoluteElements['build']>[2]> };
	const tabSize = (plugin.linePitch * plugin.nbLines);
	const staffs = line.staff;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- upstream checks, from before staff was always set
	if (staffs) {
		// give up on staffline=0 in key 
		const firstStaff = staffs[0];
		 
		if (firstStaff) {
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the clef is always set by the parser
			if (firstStaff.clef) {
				if (firstStaff.clef.stafflines == 0) {
					plugin.setError("No tablatures when stafflines=0");
					return;
				}
			}
		}
		staffs.splice(
			staffs.length, 0,
			tabStaff as unknown as Staff
		);
	}
	const staffGroup = line.staffGroup as StaffGroupElement;

	const voices = staffGroup.voices;
	const firstVoice = voices[0] as VoiceElement;
	// take lyrics into account if any
	const lyricsHeight = getLyricHeight(firstVoice);
	const padd = 3;
	const prevIndex = staffIndex;
	const previousStaff = at(staffGroup.staffs, prevIndex);
	let tabTop = tabSize + padd - previousStaff.bottom - lyricsHeight;
	if (previousStaff.isTabStaff) {
		tabTop = previousStaff.top;
	}
	// A staff for the drawing code: the tablature has no voices of its own here.
	const staffGroupInfos = {
		bottom: -1,
		isTabStaff: true,
		specialY: initSpecialY(),
		lines: plugin.nbLines,
		linePitch: plugin.linePitch,
		dy: 0.15,
		top: tabTop,
	} as StaffGroupStaff;
	const nextTabPos = getNextTabPos(staffIndex, staffGroup.staffs);
	if (nextTabPos === -1)
		return;
	staffGroupInfos.parentIndex = nextTabPos - 1;
	staffGroup.staffs.splice(nextTabPos, 0, staffGroupInfos);
	// staffGroup.staffs.push(staffGroupInfos);
	staffGroup.height += tabSize + padd;
	const parentStaff = getLastStaff(staffGroup.staffs, nextTabPos) as StaffGroupStaff;
	let nbVoices = 1;
	if (isMultiVoiceSingleStaff(staffGroup.staffs, parentStaff)) {
		nbVoices = parentStaff.voices.length;
	}
	// build from staff
	tabStaff.voices = [];
	for (let ii = 0; ii < nbVoices; ii++) {
		const tabVoice = new VoiceElement(0, 0);
		if (ii > 0) tabVoice.duplicate = true;
		let nameHeight = buildTabName(plugin, renderer, tabVoice) / spacing.STEP;
		nameHeight = Math.max(nameHeight, 1) // If there is no label for the tab line, then there needs to be a little padding
		// This was pushing down the top staff by the tab label height
		//staffGroup.staffs[staffIndex].top += nameHeight;
		at(staffGroup.staffs, staffIndex).top += 1;
		staffGroup.height += nameHeight;
		tabVoice.staff = staffGroupInfos;
		const tabVoiceIndex = voices.length
		voices.splice(voices.length, 0, tabVoice);
		const keySig = checkVoiceKeySig(voices, ii + staffIndex);
		const tabVoiceItems: Parameters<TabAbsoluteElements['build']>[2] = [];
		tabStaff.voices[ii] = tabVoiceItems;
		absolutes.build(plugin, voices, tabVoiceItems, ii, staffIndex, keySig, tabVoiceIndex);
	}
	linkStaffAndTabs(staffGroup.staffs); // crossreference tabs and staff
}

export default tabRenderer;
