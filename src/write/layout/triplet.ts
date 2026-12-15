// layoutTriplet: places the number and the bracket of a triplet.

import getBarYAt from './get-bar-y-at.ts';
import type BeamElem from '../creation/elements/beam-element.ts';
import type TripletElem from '../creation/elements/triplet-element.ts';

function layoutTriplet(element: TripletElem): void {
	// TODO end and beginning of line (PER: P.S. I'm not sure this can happen: I think the parser will always specify both the start and end points.)
	if (element.anchor2) {
		element.hasBeam = !!element.anchor1.parent.beam && element.anchor1.parent.beam === element.anchor2.parent.beam;
		const beam = element.anchor1.parent.beam;
		// if hasBeam is true, then the first and last element in the triplet have the same beam.
		// We also need to check if the beam doesn't contain other notes so that `(3 dcdcc` will do a bracket.
		if (beam && element.hasBeam && (beam.elems[0] !== element.anchor1.parent || beam.elems[beam.elems.length - 1] !== element.anchor2.parent))
			element.hasBeam = false;

		if (beam && element.hasBeam) {
			// If there is a beam then we don't need to draw anything except the text. The beam could either be above or below.
			const left = isAbove(beam) ? element.anchor1.x + element.anchor1.w : element.anchor1.x;
			element.yTextPos = heightAtMidpoint(left, element.anchor2.x, beam);
			element.yTextPos += isAbove(beam) ? 3 : -2; // This creates some space between the beam and the number.
			element.xTextPos = xAtMidpoint(left, element.anchor2.x);
			element.top = element.yTextPos + 1;
			element.bottom = element.yTextPos - 2;
			if (isAbove(beam))
				element.endingHeightAbove = 4;
		} else {
			// If there isn't a beam, then we need to draw the bracket and the text. The bracket is either above or below depending on the stem direction of the notes.
			// Above:
			// The bracket is never lower than the 'a' line, but is 4 pitches above the first and last notes. If there is
			// a tall note in the middle, the bracket is horizontal and above the highest note.
			// Below: The bracket is never higher than the 'C' line, and is 4 pitches below.

			// To decide if the bracket goes above or below, go in the direction of the most stems. If there are the same number it will put the bracket above.
			const up = stemDirectionUp(element)
			element.up = up
			// A note that the triplet is anchored to always has its top and bottom set.
			const parent1 = element.anchor1.parent as { top: number; bottom: number };
			const parent2 = element.anchor2.parent as { top: number; bottom: number };
			element.startNote = up ? Math.max(parent1.top, 9) + 4 : Math.min(parent1.bottom, 0) - 2
			element.endNote = up ? Math.max(parent2.top, 9) + 4 : Math.min(parent2.bottom, 0) - 2

			// If it starts or ends on a rest, make the beam horizontal
			if (element.anchor1.parent.type === "rest" && element.anchor2.parent.type !== "rest")
				element.startNote = element.endNote;
			else if (element.anchor2.parent.type === "rest" && element.anchor1.parent.type !== "rest")
				element.endNote = element.startNote;
			if (up) {
				// See if the middle note is really high.
				let max = 0;
				for (const middle of element.middleElems ?? []) {
					max = Math.max(max, middle.top as number); // a note always has its top
				}
				max += 4;
				if (max > element.startNote || max > element.endNote) {
					element.startNote = max + 3;
					element.endNote = max + 3;
				}
			} else {
				// See if the middle note is really low.
				let min = 0;
				for (const middle of element.middleElems ?? []) {
					min = Math.min(min, (middle.bottom as number) - middle.height); // a note always has its bottom
				}
				min -= 3;
				if (min < element.startNote && min < element.endNote) {
					element.startNote = Math.min(min, element.startNote) - 2;
					element.endNote = Math.min(min, element.endNote) - 2;
				}
			}
			if (element.flatBeams) {
				if (up) {
					element.startNote = Math.max(element.startNote, element.endNote);
					element.endNote = Math.max(element.startNote, element.endNote);
				} else {
					element.startNote = Math.min(element.startNote, element.endNote);
					element.endNote = Math.min(element.startNote, element.endNote);
				}
			}

			element.yTextPos = element.startNote + (element.endNote - element.startNote) / 2;
			element.xTextPos = element.anchor1.x + (element.anchor2.x + element.anchor2.w - element.anchor1.x) / 2;
			element.top = element.yTextPos + 1;
			element.bottom = element.yTextPos - 2;
		}
	}
	delete element.middleElems;
	delete element.flatBeams;
}

function isAbove(beam: BeamElem): boolean | undefined {
	return beam.stemsUp;
}

function stemDirectionUp(element: TripletElem): boolean {
	let up = 0
	let down = 0
	if (element.anchor1.stemDir === 'up') up++
	if (element.anchor1.stemDir === 'down') down++
	if (element.anchor2) {
		if (element.anchor2.stemDir === 'up') up++
		if (element.anchor2.stemDir === 'down') down++
	}
	if (element.middleElems) {
		for (const elem of element.middleElems) {
			if (elem.stemDir === 'up') up++
			if (elem.stemDir === 'down') down++
		}
	}
	return up >= down
}

// We can't just use the entire beam for the calculation. The range has to be passed in, because the beam might extend into some unrelated notes. for instance, (3_a'f'e'f'2 when L:16
function heightAtMidpoint(startX: number, endX: number, beam: BeamElem): number {
	if (beam.beams.length === 0)
		return 0;
	const mainBeam = beam.beams[0];
	if (!mainBeam) return 0;
	const midPoint = startX + (endX - startX) / 2;
	return getBarYAt(mainBeam.startX, mainBeam.startY, mainBeam.endX, mainBeam.endY, midPoint);
}

function xAtMidpoint(startX: number, endX: number): number {
	return startX + (endX - startX) / 2;
}

export default layoutTriplet;
