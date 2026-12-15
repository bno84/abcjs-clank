// setUpperAndLowerElements: places the elements that go above and below the staves, such as chords, lyrics, dynamics and endings, and sets the height of each staff.

import spacing from '../helpers/spacing.ts';
import type Renderer from '../renderer.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type { AbsoluteChild, SpecialY } from '../creation/elements/absolute-element.ts';
import type CrescendoElem from '../creation/elements/crescendo-element.ts';
import type DynamicDecoration from '../creation/elements/dynamic-decoration.ts';
import type EndingElem from '../creation/elements/ending-element.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type TieElem from '../creation/elements/tie-element.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type { StaffGroupStaff } from '../creation/elements/staff-group-element.ts';
import type TempoElement from '../creation/elements/tempo-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';
import type { VerticalSpacing } from '../renderer.ts';

/** The pitch where each kind of element above and below the staff starts. */
type PositionY = Record<keyof SpecialY, number>;

function setUpperAndLowerElements(renderer: Renderer, staffGroup: StaffGroupElement): void {
	// Each staff already has the top and bottom set, now we see if there are elements that are always on top and bottom, and resolve their pitch.
	// Also, get the overall height of all the staves in this group.
	let lastStaffBottom: number | undefined;
	for (let i = 0; i < staffGroup.staffs.length; i++) {
		const staff = staffGroup.staffs[i] as StaffGroupStaff;
		// the vertical order of elements that are above is: tempo, part, volume/dynamic, ending/chord, lyric
		// the vertical order of elements that are below is: lyric, chord, volume/dynamic
		const positionY: PositionY = {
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

		if (renderer.showDebug && renderer.showDebug.indexOf("box") >= 0) {
			staff.originalTop = staff.top; // This is just being stored for debugging purposes.
			staff.originalBottom = staff.bottom; // This is just being stored for debugging purposes.
		}

		incTop(staff, positionY, 'lyricHeightAbove');
		// The layout of the voices has set the chord lines.
		const chordLines = staff.specialY.chordLines as { above: number; below: number };
		incTop(staff, positionY, 'chordHeightAbove', chordLines.above);
		if (staff.specialY.endingHeightAbove) {
			if (staff.specialY.chordHeightAbove)
				staff.top += 2;
			else
				staff.top += staff.specialY.endingHeightAbove + margin;
			positionY.endingHeightAbove = staff.top;
		}
		if (staff.specialY.dynamicHeightAbove && staff.specialY.volumeHeightAbove) {
			staff.top += Math.max(staff.specialY.dynamicHeightAbove, staff.specialY.volumeHeightAbove) + margin;
			positionY.dynamicHeightAbove = staff.top;
			positionY.volumeHeightAbove = staff.top;
		} else {
			incTop(staff, positionY, 'dynamicHeightAbove');
			incTop(staff, positionY, 'volumeHeightAbove');
		}
		incTop(staff, positionY, 'partHeightAbove');
		incTop(staff, positionY, 'tempoHeightAbove');

		if (staff.specialY.lyricHeightBelow) {
			staff.specialY.lyricHeightBelow += renderer.spacing.vocal / spacing.STEP;
			positionY.lyricHeightBelow = staff.bottom;
			staff.bottom -= (staff.specialY.lyricHeightBelow + margin);
		}
		if (staff.specialY.chordHeightBelow) {
			positionY.chordHeightBelow = staff.bottom;
			let hgt = staff.specialY.chordHeightBelow;
			if (chordLines.below)
				hgt *= chordLines.below;
			staff.bottom -= (hgt + margin);
		}
		if (staff.specialY.volumeHeightBelow && staff.specialY.dynamicHeightBelow) {
			positionY.volumeHeightBelow = staff.bottom;
			positionY.dynamicHeightBelow = staff.bottom;
			staff.bottom -= (Math.max(staff.specialY.volumeHeightBelow, staff.specialY.dynamicHeightBelow) + margin);
		} else if (staff.specialY.volumeHeightBelow) {
			positionY.volumeHeightBelow = staff.bottom; staff.bottom -= (staff.specialY.volumeHeightBelow + margin);
		} else if (staff.specialY.dynamicHeightBelow) {
			positionY.dynamicHeightBelow = staff.bottom; staff.bottom -= (staff.specialY.dynamicHeightBelow + margin);
		}

		if (renderer.showDebug && renderer.showDebug.indexOf("box") >= 0)
			staff.positionY = positionY; // This is just being stored for debugging purposes.

		for (let j = 0; j < staff.voices.length; j++) {
			const voice = staffGroup.voices[staff.voices[j] as number] as VoiceElement;
			const diff = setUpperAndLowerVoiceElements(positionY, voice, renderer.spacing);
			staff.bottom -= diff//
		}
		// We might need a little space in between staves if the staves haven't been pushed far enough apart by notes or extra vertical stuff.
		// Only try to put in extra space if this isn't the top staff.
		if (lastStaffBottom !== undefined) {
			const thisStaffTop = staff.top - 10;
			const forcedSpacingBetween = lastStaffBottom + thisStaffTop;
			const minSpacingInPitches = renderer.spacing.systemStaffSeparation / spacing.STEP;
			const addedSpace = minSpacingInPitches - forcedSpacingBetween;
			if (addedSpace > 0)
				staff.top += addedSpace;
		}
		staff.top += renderer.spacing.staffTopMargin / spacing.STEP

		lastStaffBottom = 2 - staff.bottom; // the staff starts at position 2 and the bottom variable is negative. Therefore to find out how large the bottom is, we reverse the sign of the bottom, and add the 2 in.

		// Now we need a little margin on the top, so we'll just throw that in.
		//staff.top += 4;
		//console.log("Staff Y: ",i,heightInPitches,staff.top,staff.bottom);
	}
	//console.log("Staff Height: ",heightInPitches,this.height);
}

const margin = 1;
function incTop(staff: StaffGroupStaff, positionY: PositionY, item: keyof SpecialY, count?: number): void {
	if (staff.specialY[item]) {
		let height = staff.specialY[item];
		if (count)
			height *= count;
		staff.top += height + margin;
		positionY[item] = staff.top;
	}
}

function setUpperAndLowerVoiceElements(positionY: PositionY, voice: VoiceElement, spacing: VerticalSpacing): number {
	let i: number;
	let diff = 0
	for (i = 0; i < voice.children.length; i++) {
		const abselem = voice.children[i] as AbsoluteElement;
		const bottom = setUpperAndLowerAbsoluteElements(positionY, abselem, spacing);
		if (bottom < (abselem.bottom as number)) {
			// We're moving things down so tell the staff that it needs to be taller
			diff = (abselem.bottom as number) - bottom
			abselem.bottom = bottom//
			voice.bottom = bottom//
		}
	}
	for (i = 0; i < voice.otherchildren.length; i++) {
		const abselem = voice.otherchildren[i] as VoiceElement['otherchildren'][number];
		// A bar in the list has no type, as ever.
		switch ((abselem as Exclude<typeof abselem, 'bar'>).type) {
			case 'CrescendoElem':
				setUpperAndLowerCrescendoElements(positionY, abselem as CrescendoElem);
				break;
			case 'DynamicDecoration':
				setUpperAndLowerDynamicElements(positionY, abselem as DynamicDecoration);
				break;
			case 'EndingElem':
				setUpperAndLowerEndingElements(positionY, abselem as EndingElem);
				break;
			case 'TieElem': {
				// If a tie element is the highest or lowest thing then space might need to make room for it.
				const yBounds = (abselem as TieElem).getYBounds()
				voice.staff.top = Math.max(voice.staff.top, yBounds[0])
				voice.staff.top = Math.max(voice.staff.top, yBounds[1])
				voice.staff.bottom = Math.min(voice.staff.bottom, yBounds[0])
				voice.staff.bottom = Math.min(voice.staff.bottom, yBounds[1])
				break;
			}
		}
	}
	return diff
}

// For each of the relative elements that can't be placed in advance (because their vertical placement depends on everything
// else on the line), this iterates through them and sets their pitch. By the time this is called, specialYResolved contains a
// hash with the vertical placement (in pitch units) for each type.
// TODO-PER: I think this needs to be separated by "above" and "below". How do we know that for dynamics at the point where they are being defined, though? We need a pass through all the relative elements to set "above" and "below".
function setUpperAndLowerAbsoluteElements(specialYResolved: PositionY, element: AbsoluteElement, spacing: VerticalSpacing): number {
	let bottom = element.bottom as number
	// specialYResolved contains the actual pitch for each of the classes of elements.
	for (let i = 0; i < element.children.length; i++) {
		const child = element.children[i] as AbsoluteChild;
		for (const k in element.specialY) {
			const key = k as keyof SpecialY; // for each class of element that needs to be placed vertically
			if (Object.hasOwn(element.specialY, key)) {
				if ((child as Partial<SpecialY>)[key]) { // If this relative element has defined a height for this class of element
					child.pitch = specialYResolved[key];
					if (key === 'lyricHeightBelow' && child.type === 'lyric' && child.voiceNumber) {
						// TODO-PER: This can result in extra unused vertical space if there are lyrics only on the second but not the first voice.
						child.pitch = (child.pitch) - child.voiceNumber*((child as Partial<SpecialY>)[key] as number)//
						bottom = Math.min(element.bottom as number, child.pitch)//
					}
					if (child.top === undefined) { // TODO-PER: HACK! Not sure this is the right place to do this.
						if (child.type === 'TempoElement') {
							setUpperAndLowerTempoElement(specialYResolved, child);
						} else {
							setUpperAndLowerRelativeElements(specialYResolved, child, spacing);
						}
						element.pushTop(child.top);
						element.pushBottom(child.bottom);
					}
				}
			}
		}
	}
	return bottom
}

function setUpperAndLowerCrescendoElements(positionY: PositionY, element: CrescendoElem): void {
	if (element.dynamicHeightAbove)
		element.pitch = positionY.dynamicHeightAbove;
	else
		element.pitch = positionY.dynamicHeightBelow;
}

function setUpperAndLowerDynamicElements(positionY: PositionY, element: DynamicDecoration): void {
	if (element.volumeHeightAbove)
		element.pitch = positionY.volumeHeightAbove;
	else
		element.pitch = positionY.volumeHeightBelow;
}

function setUpperAndLowerEndingElements(positionY: PositionY, element: EndingElem): void {
	element.pitch = positionY.endingHeightAbove - 2;
}

function setUpperAndLowerTempoElement(positionY: PositionY, element: TempoElement): void {
	element.pitch = positionY.tempoHeightAbove;
	element.top = positionY.tempoHeightAbove;
	element.bottom = positionY.tempoHeightAbove;
	if (element.note) {
		const tempoPitch = element.pitch - element.totalHeightInPitches + 1; // The pitch we receive is the top of the allotted area: change that to practically the bottom.
		element.note.top = tempoPitch;
		element.note.bottom = tempoPitch;
		for (let i = 0; i < element.note.children.length; i++) {
			const child = element.note.children[i] as RelativeElement;
			child.top = (child.top as number) + tempoPitch;
			child.bottom = (child.bottom as number) + tempoPitch;
			child.pitch = (child.pitch as number) + tempoPitch;
			if (child.pitch2 !== undefined)
				child.pitch2 += tempoPitch;
		}
	}
}

function setUpperAndLowerRelativeElements(positionY: PositionY, element: RelativeElement, renderSpacing: VerticalSpacing): void {
	switch (element.type) {
		case "part":
			element.top = positionY.partHeightAbove + element.height;
			element.bottom = positionY.partHeightAbove;
			break;
		case "text":
		case "chord":
			if (element.chordHeightAbove) {
				element.top = positionY.chordHeightAbove;
				element.bottom = positionY.chordHeightAbove;
			} else {
				element.top = positionY.chordHeightBelow;
				element.bottom = positionY.chordHeightBelow;
			}
			break;
		case "lyric":
			if (element.lyricHeightAbove) {
				element.top = positionY.lyricHeightAbove;
				element.bottom = positionY.lyricHeightAbove;
			} else {
				element.top = positionY.lyricHeightBelow + renderSpacing.vocal / spacing.STEP;
				element.bottom = positionY.lyricHeightBelow + renderSpacing.vocal / spacing.STEP;
				element.pitch = (element.pitch as number) - renderSpacing.vocal / spacing.STEP;
			}
			break;
		case "debug":
			element.top = positionY.chordHeightAbove;
			element.bottom = positionY.chordHeightAbove;
			break;
	}
	if (element.pitch === undefined || element.top === undefined)
		console.error("RelativeElement position not set.", element.type, element.pitch, element.top, positionY);
}

export default setUpperAndLowerElements;
