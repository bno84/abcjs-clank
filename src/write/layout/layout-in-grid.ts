// layoutInGrid: the x-axis layout of a line when the music is placed on a grid by time, as the time-based layout option does. Returns the width.

import getLeftEdgeOfStaff from './get-left-edge-of-staff.ts';
import type Renderer from '../renderer.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';

/** The `timeBasedLayout` option: lay the music out on a grid by time. */
export interface TimeBasedLayout {
	minPadding?: number;
	minWidth?: number;
	align?: string;
}

function layoutInGrid(renderer: Renderer, staffGroup: StaffGroupElement, timeBasedLayout: TimeBasedLayout): number {
	const leftEdge = getLeftEdgeOfStaff(renderer, staffGroup.getTextSize, staffGroup.voices, staffGroup.brace, staffGroup.bracket);
	// With no minPadding the widths below are NaN, as upstream has always done; keep that.
	const ret = getTotalDuration(staffGroup, timeBasedLayout.minPadding as number)
	const totalDuration = ret.totalDuration
	const minSpacing = ret.minSpacing
	let totalWidth = minSpacing * totalDuration
	if (timeBasedLayout.minWidth)
		totalWidth = Math.max(totalWidth, timeBasedLayout.minWidth)
	const leftAlignPadding = timeBasedLayout.minPadding ? timeBasedLayout.minPadding/2 : 2 // If the padding isn't specified still give it some

	staffGroup.startx = leftEdge
	staffGroup.w = totalWidth + leftEdge
	for (const voice of staffGroup.voices) {
		voice.startx = leftEdge
		voice.w = totalWidth + leftEdge

		let x = leftEdge
		let afterFixedLeft = false
		let durationUnit = 0
		for (const child of voice.children) {
			if (!afterFixedLeft) {
				if (child.duration !== 0) {
					// We got to the first music element on the line
					afterFixedLeft = true
					durationUnit = (totalWidth + leftEdge - x) / totalDuration
					staffGroup.gridStart = x
				} else {
					// We are still doing the preliminary stuff - clef, time sig, etc.
					child.x = x
					x += child.w + child.minspacing
				}
			}
			if (afterFixedLeft) {
				if (timeBasedLayout.align === 'center')
					child.x = x + (child.duration * durationUnit) / 2 - child.w / 2
				else {
					// left align with padding - but no padding for barlines, they should be right aligned.
					// TODO-PER: it looks better to move bar lines one pixel to right. Not sure why.
					if (child.duration === 0) {
						child.x = x + 1 - child.w
					} else {
						// child.extraw has the width of the accidentals - push the note to the right to take that into consideration. It will be 0 if there is nothing to the left.
						child.x = x + leftAlignPadding - child.extraw
					}
				}
				x += child.duration * durationUnit
			}
			for (const grandchild of child.children) {
				// some elements don't have a dx - Tempo, for instance
				const dx = 'dx' in grandchild && grandchild.dx ? grandchild.dx : 0
				grandchild.x = child.x + dx
			}
		}
		staffGroup.gridEnd = x
	}
	return totalWidth
}

function getTotalDuration(staffGroup: StaffGroupElement, timeBasedLayout: number): { totalDuration: number; minSpacing: number } {
	let maxSpacing = 0
	let maxCount = 0
	for (const voice of staffGroup.voices) {
		let count = 0
		for (const element of voice.children) {
			count += element.duration
			if (element.duration) {
				const width = (element.w+timeBasedLayout) / element.duration
				maxSpacing = Math.max(maxSpacing, width)
			}
		}
		maxCount = Math.max(maxCount, count)
	}
	return { totalDuration: maxCount, minSpacing: maxSpacing}
}

export default layoutInGrid;
