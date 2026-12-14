// draw: draws a whole tune: the text above the music, the staff groups with their
// non-music lines between them, the chord grid if there is one, and the text below.
// It sets the size of the paper last. Returns the staff groups and the selectable elements.

import drawStaffGroup from './staff-group.ts';
import setPaperSize from './set-paper-size.ts';
import nonMusic from './non-music.ts';
import spacing from '../helpers/spacing.ts';
import Selectables from './selectables.ts';
import drawChordGrid from './chord-grid.ts';
import type { ChordGridLine, Formatting } from '../../data/model.ts';
import type { TextBlockRow } from '../creation/add-text-if.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type { StaffGroupStaff } from '../creation/elements/staff-group-element.ts';
import type Classes from '../helpers/classes.ts';
import type { GroupOptions } from '../svg.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type { Selectable, SelectTypes } from './selectables.ts';

/** Rows of text, as a TopText, a BottomText, a Subtitle, a FreeText or a Separator has them. */
export interface TextRows {
	rows: TextBlockRow[];
}

/** A line of the tune, as the engraver controller has prepared it for drawing. */
export interface DrawnLine {
	/** Set for a line of music; then there is a staffGroup. */
	staff?: unknown;
	vskip?: number | undefined;
	staffGroup: StaffGroupElement;
	nonMusic?: TextRows;
}

/** The tune, as the engraver controller has prepared it for drawing. */
export interface DrawnTune {
	formatting: Formatting;
	lines: DrawnLine[];
	topText: TextRows;
	bottomText?: TextRows;
	chordGrid?: ChordGridLine[];
}

/** What draw returns. The staff groups know which line they are from. */
export interface DrawResult {
	staffgroups: StaffGroupElement[];
	selectables: Selectable[];
}

function draw(renderer: DrawRenderer, classes: Classes, abcTune: DrawnTune, width: number, maxWidth: number, responsive: string | undefined, scale: number, selectTypes: SelectTypes, tuneNumber: number, lineOffset: number, chordGrid: string | boolean | undefined): DrawResult {
	const selectables = new Selectables(renderer.paper, selectTypes, tuneNumber);
	const groupClasses: GroupOptions = {}
	if (classes.shouldAddClasses)
		groupClasses.klass = "abcjs-meta-top"
	renderer.paper.openGroup(groupClasses)
	renderer.moveY(renderer.padding.top);
	nonMusic(renderer, abcTune.topText, selectables);
	renderer.paper.closeGroup()
	renderer.moveY(renderer.spacing.music);

	let suppressMusic = false
	if (chordGrid && abcTune.chordGrid) {
		drawChordGrid(renderer, abcTune.chordGrid, renderer.padding.left, width, abcTune.formatting)
		if (chordGrid === 'noMusic')
			suppressMusic = true
	}

	const staffgroups: StaffGroupElement[] = [];
	let nStaves = 0;
	if (!suppressMusic) {
		for (const [line, abcLine] of abcTune.lines.entries()) {
			classes.incrLine();
			if (abcLine.staff) {
				// MAE 26 May 2025 - for incipits staff count limiting
				nStaves++;
				if (abcTune.formatting.maxStaves) {
					if (nStaves > abcTune.formatting.maxStaves) {
						break;
					}
				}
				if (classes.shouldAddClasses)
					groupClasses.klass = "abcjs-staff-wrapper abcjs-l" + String(classes.lineNumber)
				renderer.paper.openGroup(groupClasses)
				if (abcLine.vskip) {
					renderer.moveY(abcLine.vskip);
				}
				const lastStaffGroup = staffgroups[staffgroups.length - 1];
				if (lastStaffGroup)
					addStaffPadding(renderer, renderer.spacing.staffSeparation, lastStaffGroup, abcLine.staffGroup);
				else if (line > 0) // This happens if there is non-music stuff before the first staff line
					renderer.moveY(renderer.spacing.staffSeparation)
				const staffgroup = engraveStaffLine(renderer, abcLine.staffGroup, selectables, line);
				staffgroup.line = lineOffset + line; // If there are non-music lines then the staffgroup array won't line up with the line array, so this keeps track.
				staffgroups.push(staffgroup);
				renderer.paper.closeGroup()
			} else if (abcLine.nonMusic) {
				if (classes.shouldAddClasses)
					groupClasses.klass = "abcjs-non-music"
				renderer.paper.openGroup(groupClasses)
				nonMusic(renderer, abcLine.nonMusic, selectables);
				renderer.paper.closeGroup()
			}
		}
	}

	classes.reset();
	if (!suppressMusic) {
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a footer without rows
		if (abcTune.bottomText && abcTune.bottomText.rows && abcTune.bottomText.rows.length > 0) {
			if (classes.shouldAddClasses)
				groupClasses.klass = "abcjs-meta-bottom"
			renderer.paper.openGroup(groupClasses)
			renderer.moveY(24); // TODO-PER: Empirically discovered. What variable should this be?
			nonMusic(renderer, abcTune.bottomText, selectables);
			renderer.paper.closeGroup()
		}
	}
	setPaperSize(renderer, maxWidth, scale, responsive);
	return { staffgroups: staffgroups, selectables: selectables.getElements() };
}

function engraveStaffLine(renderer: DrawRenderer, staffGroup: StaffGroupElement, selectables: Selectables, lineNumber: number): StaffGroupElement {
	drawStaffGroup(renderer, staffGroup, selectables, lineNumber);
	const height = staffGroup.height * spacing.STEP;
	renderer.moveY(height);
	return staffGroup;
}

function addStaffPadding(renderer: DrawRenderer, staffSeparation: number, lastStaffGroup: StaffGroupElement, thisStaffGroup: StaffGroupElement): void {
	const lastStaff = lastStaffGroup.staffs[lastStaffGroup.staffs.length - 1] as StaffGroupStaff;
	const lastBottomLine = -(lastStaff.bottom - 2); // The 2 is because the scale goes to 2 below the last line.
	const nextTopLine = (thisStaffGroup.staffs[0] as StaffGroupStaff).top - 10; // Because 10 represents the top line.
	const naturalSeparation = nextTopLine + lastBottomLine; // This is how far apart they'd be without extra spacing
	const separationInPixels = naturalSeparation * spacing.STEP;
	if (separationInPixels < staffSeparation)
		renderer.moveY(staffSeparation - separationInPixels);
}

export default draw;
