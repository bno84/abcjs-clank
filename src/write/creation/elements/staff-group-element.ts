//    abc_staff_group_element.js: Definition of the StaffGroupElement class.

// StaffGroupElement contains all the elements that go together to make one line of music.
// That might be multiple staves that are tied together, and it might be multiple voices on one staff.
//
// Methods:
// constructor: some basic initialization
// addVoice(): Called once for each voice. May add a new staff if needed.
// finished(): Called only internally by layout()
// layout(): This does all the layout. It sets the following: spacingunits, startx, minspace, w, and the x-coordinate of each element in each voice.
// draw(): Calls the underlying methods on the voice objects to do the drawing. Sets y and height.
//
// Members:
// staffs: an array of all the staves in this group. Each staff contains the following elements:
//    { top, bottom, highest, lowest, y }
// voices: array of VoiceElement objects. This is mostly passed in, but the VoiceElement objects are modified here.
//
// spacingunits: number of relative x-units in the line. Used by the calling function to pass back in as the "spacing" input parameter.
// TODO-PER: This should actually be passed back as a return value.
// minspace: smallest space between two notes. Used by the calling function to pass back in as the "spacing" input parameter.
// TODO-PER: This should actually be passed back as a return value.
// startx: The left edge, taking the margin and the optional voice name. Used by the draw() method.
// w: The width of the line. Used by calling function to pass back in as the "spacing" input parameter, and the draw() method.
// TODO-PER: This should actually be passed back as a return value.  (TODO-PER: in pixels or spacing units?)
// y: The top of the staff group, in pixels. This is set in the draw method.
// TODO-PER: Where is that used? It looks like it might not be needed.
// height: Set in the draw() method to the height actually used. Used by the calling function to know where to start the next staff group.
// TODO-PER: This should actually be set in the layout method and passed back as a return value.
import type GetTextSize from '../../helpers/get-text-size.ts';
import calcHeight from '../calc-height.ts';
import type { SpecialY } from './absolute-element.ts';
import type BraceElem from './brace-element.ts';
import type VoiceElement from './voice-element.ts';

/** One staff of a staff group. Tablature adds staffs of its own. */
export interface StaffGroupStaff {
	top: number;
	bottom: number;
	lines: number;
	/** The indexes of its voices in the staff group's voices. */
	voices: number[];
	/** The layout adds how many lanes of chords there are. */
	specialY: SpecialY & { chordLines?: { above: number; below: number } };
	// Set by the layout and when drawn.
	absoluteY?: number;
	topLine?: number;
	bottomLine?: number;
	/** A tablature staff. */
	isTabStaff?: boolean;
	/** For a tablature staff: the index of the staff it is for, plus one; set by the tablature, and not read. */
	parentIndex?: number;
	/** Where a tablature staff's lines start, as a fraction of a line; set by the tablature, and not read. */
	dy?: number;
	/** The pitch between two lines; set by the tablature, and 2 without it. */
	linePitch?: number;
	/** The tablature staffs of a staff; set by the tablature. */
	hasTab?: StaffGroupStaff[];
	/** The staff that a tablature staff is for; set by the tablature. */
	hasStaff?: StaffGroupStaff;
	/** The top and bottom before the room for the text above and below was added, and where that text goes; kept for the debug boxes. */
	originalTop?: number;
	originalBottom?: number;
	positionY?: Partial<Record<keyof SpecialY, number>>;
}

class StaffGroupElement {
	declare getTextSize: GetTextSize;
	declare voices: VoiceElement[];
	declare staffs: StaffGroupStaff[];
	declare brace: BraceElem[] | undefined;
	declare bracket: BraceElem[] | undefined;
	// Set by the layout, before anything reads them.
	declare height: number;
	declare w: number;
	/** The smallest space between two notes; for the debug log of the layout. */
	declare minspace?: number;
	declare startx: number;
	/** The index of the line in the tune; set when drawn. */
	declare line?: number;
	/** With the time-based layout: where the music starts and ends on the grid, in pixels. */
	declare gridStart?: number;
	declare gridEnd?: number;

	constructor(getTextSize: GetTextSize) {
		this.getTextSize = getTextSize;
		this.voices = [];
		this.staffs = [];
		this.brace = undefined; //tony
		this.bracket = undefined;
	}

	setLimit(member: keyof SpecialY, voice: VoiceElement): void {
		if (!voice.specialY[member]) return;
		if (!voice.staff.specialY[member])
			voice.staff.specialY[member] = voice.specialY[member];
		else
			voice.staff.specialY[member] = Math.max(voice.staff.specialY[member], voice.specialY[member]);
	}

	addVoice(voice: VoiceElement, staffnumber: number, stafflines: number): void {
		const voiceNum = this.voices.length;
		this.voices[voiceNum] = voice;
		const staff = this.staffs[staffnumber];
		if (staff)
			staff.voices.push(voiceNum);
		else {
			// TODO-PER: how does the min/max change when stafflines is not 5?
			this.staffs[this.staffs.length] = {
				top: 10,
				bottom: 2,
				lines: stafflines,
				voices: [voiceNum],
				specialY: {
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
				}
			};
		}
		// The engraver adds the staffs in order, so this one exists now.
		voice.staff = this.staffs[staffnumber] as StaffGroupStaff;
	}

	setHeight(): void {
		this.height = calcHeight(this);
	}

	setWidth(width: number): void {
		this.w = width;
		for (const voice of this.voices) {
			voice.setWidth(width);
		}
	}

	setStaffLimits(voice: VoiceElement): void {
		voice.staff.top = Math.max(voice.staff.top, voice.top);
		voice.staff.bottom = Math.min(voice.staff.bottom, voice.bottom);
		this.setLimit('tempoHeightAbove', voice);
		this.setLimit('partHeightAbove', voice);
		this.setLimit('volumeHeightAbove', voice);
		this.setLimit('dynamicHeightAbove', voice);
		this.setLimit('endingHeightAbove', voice);
		this.setLimit('chordHeightAbove', voice);
		this.setLimit('lyricHeightAbove', voice);
		this.setLimit('lyricHeightBelow', voice);
		this.setLimit('chordHeightBelow', voice);
		this.setLimit('volumeHeightBelow', voice);
		this.setLimit('dynamicHeightBelow', voice);
	}
}

export default StaffGroupElement;
