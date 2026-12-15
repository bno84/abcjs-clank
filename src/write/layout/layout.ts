// layout: the x-axis and collision layout of the lines of a tune.

import layoutVoice from './voice.ts';
import setUpperAndLowerElements from './set-upper-and-lower-elements.ts';
import layoutStaffGroup from './staff-group.ts';
import getLeftEdgeOfStaff from './get-left-edge-of-staff.ts';
import layoutInGrid from './layout-in-grid.ts';
import toTimeAndStaffBased from './to-time-and-staff-based.ts';
import type { TimeSlots } from './to-time-and-staff-based.ts';
import type { TimeBasedLayout } from './layout-in-grid.ts';
import type Renderer from '../renderer.ts';
import type { Formatting, TuneData, TuneLine } from '../../data/model.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';

// This sets the "x" attribute on all the children in abctune.lines
// It also sets the "w" and "startx" attributes on "voices"
// It also sets the "w" and "startx" attributes on "voices.children"
function layout(renderer: Renderer, abctune: TuneData, width: number, space: number, expandToWidest: boolean | undefined, timeBasedLayout: TimeBasedLayout | undefined): number {
	let i: number;
	let abcLine: TuneLine;
	// Adjust the x-coordinates to their absolute positions
	let maxWidth = width;
	for (i = 0; i < abctune.lines.length; i++) {
		abcLine = abctune.lines[i] as TuneLine;
		if (abcLine.staff) {
			// console.log("=== line", i)
			// The controller made a staff group for each music line.
			const staffGroup = abcLine.staffGroup as StaffGroupElement;
			let thisWidth: number;
			if (timeBasedLayout !== undefined)
				thisWidth = layoutInGrid(renderer, staffGroup, timeBasedLayout);
			else
				thisWidth = setXSpacing(renderer, maxWidth, space, staffGroup, abctune.formatting, i === abctune.lines.length - 1, false);
			// console.log(thisWidth, maxWidth)
			if (Math.round(thisWidth) > Math.round(maxWidth)) { // to take care of floating point weirdness
				maxWidth = thisWidth
				if (expandToWidest)
					i = -1 // do the calculations over with the new width
			}
		}
	}

	// Layout the beams and add the stems to the beamed notes.
	for (i = 0; i < abctune.lines.length; i++) {
		abcLine = abctune.lines[i] as TuneLine;
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream
		if (abcLine.staffGroup && abcLine.staffGroup.voices) {
			for (let j = 0; j < abcLine.staffGroup.voices.length; j++)
				layoutVoice(abcLine.staffGroup.voices[j] as VoiceElement);
			setUpperAndLowerElements(renderer, abcLine.staffGroup);
		}
	}

	// See if there are collisions between voices that need to be tweaked
	const timeBased = toTimeAndStaffBased(abctune.lines)
	for (i = 0; i < abctune.lines.length; i++) {
		abcLine = abctune.lines[i] as TuneLine;
		if (abcLine.staffGroup) {
			fixVoiceCollisions(timeBased[i] as TimeSlots[])
			//setUpperAndLowerElements(renderer, abcLine.staffGroup);
		}
	}

	// Set the staff spacing
	// TODO-PER: we should have been able to do this by the time we called setUpperAndLowerElements, but for some reason the "bottom" element seems to be set as a side effect of setting the X spacing.
	for (i = 0; i < abctune.lines.length; i++) {
		abcLine = abctune.lines[i] as TuneLine;
		if (abcLine.staffGroup) {
			abcLine.staffGroup.setHeight();
		}
	}
	return maxWidth;
}
// Do the x-axis positioning for a single line (a group of related staffs)
function setXSpacing(renderer: Renderer, width: number, space: number, staffGroup: StaffGroupElement, formatting: Formatting, isLastLine: boolean, debug: boolean): number {
	const leftEdge = getLeftEdgeOfStaff(renderer, staffGroup.getTextSize, staffGroup.voices, staffGroup.brace, staffGroup.bracket);
	let newspace: number | null = space;
	for (let it = 0; it < 8; it++) { // TODO-PER: shouldn't need multiple passes, but each pass gets it closer to the right spacing. (Only affects long lines: normal lines break out of this loop quickly.)
		// console.log("iteration", it)
		const ret = layoutStaffGroup(newspace, renderer.minPadding, debug, staffGroup, leftEdge);
		newspace = calcHorizontalSpacing(isLastLine, formatting.stretchlast, width + renderer.padding.left, staffGroup.w, newspace, ret.spacingUnits, ret.minSpace, renderer.padding.left + renderer.padding.right);
		 
		if (debug)
			console.log("setXSpace", it, staffGroup.w, newspace, staffGroup.minspace);
		if (newspace === null) break;
	}
	centerWholeRests(staffGroup.voices);
	return staffGroup.w - leftEdge
}

function calcHorizontalSpacing(isLastLine: boolean, stretchLast: number | undefined, targetWidth: number, lineWidth: number, spacing: number, spacingUnits: number, minSpace: number, padding: number): number | null {
	if (isLastLine) {
		if (stretchLast === undefined) {
			if (lineWidth / targetWidth < 0.66) return null; // keep this for backward compatibility. The break isn't quite the same for some reason.
		} else {
			// "Stretch the last music line of a tune when it lacks less than the float fraction of the page width."
			const lack = 1 - (lineWidth + padding) / targetWidth;
			const stretch = lack < stretchLast;
			if (!stretch) return null; // don't stretch last line too much
		}
	}
	if (Math.abs(targetWidth - lineWidth) < 2) return null; // if we are already near the target width, we're done.
	const relSpace = spacingUnits * spacing;
	const constSpace = lineWidth - relSpace;
	if (spacingUnits > 0) {
		spacing = (targetWidth - constSpace) / spacingUnits;
		if (spacing * minSpace > 50) {
			spacing = 50 / minSpace;
		}
		return spacing;
	}
	return null;
}

function centerWholeRests(voices: VoiceElement[]): void {
	// whole rests are a special case: if they are by themselves in a measure, then they should be centered.
	// (If they are not by themselves, that is probably a user error, but we'll just center it between the two items to either side of it.)
	for (let i = 0; i < voices.length; i++) {
		const voice = voices[i] as VoiceElement;
		// Look through all of the elements except for the first and last. If the whole note appears there then there isn't anything to center it between anyway.
		for (let j = 1; j < voice.children.length - 1; j++) {
			const absElem = voice.children[j] as AbsoluteElement;
			if (absElem.abcelem.rest && (absElem.abcelem.rest.type === 'whole' || absElem.abcelem.rest.type === 'multimeasure')) {
				const before = voice.children[j - 1] as AbsoluteElement;
				const after = voice.children[j + 1] as AbsoluteElement;
				absElem.center(before, after);
			}
		}
	}
}

/** A child that is found by its name is a relative element, and has a numeric position, as the layout has always assumed. */
type PositionedChild = RelativeElement & { top: number; bottom: number; pitch: number };

function fixVoiceCollisions(timeBasedLine: TimeSlots[]): void {
	for (let s = 0; s < timeBasedLine.length; s++) {
		const timeSlot = timeBasedLine[s] as TimeSlots
		// If there is more than one thing happening at the same time,
		// and one of those things is a rest, then:
		// If the rest is in the first element, check to see if the bottom bumps into the top of any of the rest of the elements
		// If the rest is in the last element, check to see if the top bumps into the bottom of any of the rest of the elements.
		// Note: if there are more than two voices the staff will get sloppy, so there is a limit to how much that can be improved, but this should be fine when there are two voices.
		// If there is a collision, move the rest up or down to fix that.
		const keys = Object.keys(timeSlot)
		for (let z = 0; z < keys.length; z++) {
			const slot = timeSlot[keys[z] as string] as AbsoluteElement[] // slot is an array of all the things happening at a particular time
			const lastIndex = slot.length - 1
			if (slot.length > 1) {
				const first = slot[0] as AbsoluteElement
				const last = slot[lastIndex] as AbsoluteElement
				const isRealRest = first.abcelem.rest && first.abcelem.rest.type === 'rest' // weed out invisible rests
				const isRealRest2 = last.abcelem.rest && last.abcelem.rest.type === 'rest' // weed out invisible rests
				if (isRealRest && !last.abcelem.rest) {
					// the first voice has a rest and the second doesn't
					// A child without a name fails here, as it always has.
					const restTop = first.children.find(function (ch) { return (ch as RelativeElement & { name: string }).name.includes('rest') }) as PositionedChild | undefined
					const otherTop = closeTop(last)
					if (restTop) {
						let distance1 = restTop.bottom - otherTop
						distance1 -= 2 // give some room between the rest and the note
						if (distance1 < 0 && first.children.length > 0) {
							const child = first.children[0] as PositionedChild
							first.bottom = (first.bottom as number) - distance1
							first.top = (first.top as number) - distance1
							child.bottom -= distance1
							child.top -= distance1
							child.pitch -= distance1
						}
					}
				} else if (isRealRest2 && !first.abcelem.rest) {
					// the last voice has a rest and the first doesn't
					const restBottom = last.children.find(function (ch) { return (ch as RelativeElement & { name: string }).name.includes('rest') }) as PositionedChild | undefined
					if (restBottom) {
						let distance2 = restBottom.top - closeBottom(first)
						distance2 += 2 // give some room between the rest and the note
						if (distance2 > 0 && last.children.length > 0) {
							const child = last.children[0] as PositionedChild
							last.bottom = (last.bottom as number) - distance2
							last.top = (last.top as number) - distance2
							child.bottom -= distance2
							child.top -= distance2
							child.pitch -= distance2
						}
					}
				}
			}
		}
	}
}

function closeTop(absElem: AbsoluteElement): number {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream
	if (absElem.children) {
		let max = -90 // This is clearly way lower than the max calculated below
		for (let i = 0; i < absElem.children.length; i++) {
			const child = absElem.children[i] as RelativeElement
			if (child.type !== 'chord')
				max = Math.max(max, child.top as number)
		}
		if (max > -90)
			return max
	}
	return absElem.top as number
}

function closeBottom(absElem: AbsoluteElement): number {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream
	if (absElem.children) {
		let min = 90 // This is clearly way higher than the min calculated below
		for (let i = 0; i < absElem.children.length; i++) {
			const child = absElem.children[i] as RelativeElement
			if (child.type !== 'lyric')
				min = Math.min(min, child.bottom as number)
		}
		if (min < 90)
			return min
	}
	return absElem.bottom as number
}

export default layout;
