// layoutVoice: lays out the beams, the triplets and the chords of a voice.

import layoutBeam from './beam.ts';
import getBarYAt from './get-bar-y-at.ts';
import layoutTriplet from './triplet.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type BeamElem from '../creation/elements/beam-element.ts';
import type { BeamSegment } from '../creation/elements/beam-element.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';

function layoutVoice(voice: VoiceElement): void {
	for (const beam of voice.beams) {
		if (beam !== 'bar') {
			layoutBeam(beam);
			moveDecorations(beam);
			// The above will change the top and bottom of the abselem children, so see if we need to expand our range.
			for (const elem of beam.elems) {
				voice.adjustRange(elem);
			}
		}
	}
	voice.staff.specialY.chordLines = setLaneForChord(voice.children);

	// Now we can layout the triplets
	for (const child of voice.otherchildren) {
		if (child !== 'bar' && child.type === 'TripletElem') {
			layoutTriplet(child);
			voice.adjustRange(child);
		}
	}
	voice.staff.top = Math.max(voice.staff.top, voice.top);
	voice.staff.bottom = Math.min(voice.staff.bottom, voice.bottom);
}

function moveDecorations(beam: BeamElem): void {
	const padding = 1.5; // This is the vertical padding between elements, in pitches.
	for (const child of beam.elems) {
		if (child.top) {
			// We now know where the ornaments should have been placed, so move them if they would overlap.
			let top = yAtNote(child, beam);
			for (const el of child.children) {
				if (el.type !== 'TempoElement' && el.klass === 'ornament' && el.position !== 'below') {
					// An ornament has its position set.
					const ornament = el as RelativeElement & { top: number; bottom: number; pitch: number };
					if (ornament.bottom - padding < top) {
						const distance = top - ornament.bottom + padding; // Find the distance that it needs to move and add a little margin so the element doesn't touch the beam.
						ornament.bottom += distance;
						ornament.top += distance;
						ornament.pitch += distance;
						top = child.top = ornament.top;
					}
				}
			}
		}
	}
}

function placeInLane(rightMost: number[], relElem: RelativeElement): void {
	// These items are centered so figure the coordinates accordingly.
	// The font reports some extra space so the margin is built in.
	const xCoords = relElem.getChordDim();
	if (xCoords) {
		for (const [i, right] of rightMost.entries()) {
			const fits = right < xCoords.left;
			if (fits) {
				if (i > 0)
					relElem.putChordInLane(i);
				rightMost[i] = xCoords.right;
				return;
			}
		}
		// If we didn't return early, then we need a new row
		rightMost.push(xCoords.right);
		relElem.putChordInLane(rightMost.length - 1);
	}
}

function setLaneForChord(absElems: AbsoluteElement[]): { above: number; below: number } {
	// Criteria:
	// 1) lane numbers start from the bottom so that as many items as possible are in lane 0, closest to the music.
	// 2) a chord can have more than one line (for instance "C\nD") each line is a lane.
	// 3) if two adjoining items would touch then push the second one to the next lane.
	// 4) use as many lanes as is necessary to get everything to not touch.
	// 5) leave a margin between items, so use another lane if the chords would have less than a character's width.
	// 6) if the chord only has one character, allow it to be closer than if the chord has more than one character.
	const rightMostAbove = [0];
	const rightMostBelow = [0];
	for (const absElem of absElems) {
		for (const relElem of absElem.children) {
			if (relElem.type !== 'TempoElement' && relElem.chordHeightAbove) {
				placeInLane(rightMostAbove, relElem);
			}
		}
		for (const relElem of absElem.children.slice().reverse()) {
			if (relElem.type !== 'TempoElement' && relElem.chordHeightBelow) {
				placeInLane(rightMostBelow, relElem);
			}
		}
	}
	// If we used a second line, then we need to go back and set the first lines.
	// Also we need to flip the indexes of the names so that we can count from the top line.
	if (rightMostAbove.length > 1 || rightMostBelow.length > 1)
		setLane(absElems, rightMostAbove.length, rightMostBelow.length);
	return { above: rightMostAbove.length, below: rightMostBelow.length };
}

function setLane(absElems: AbsoluteElement[], numLanesAbove: number, numLanesBelow: number): void {
	for (const absElem of absElems) {
		for (const relElem of absElem.children) {
			if (relElem.type !== 'TempoElement' && relElem.chordHeightAbove) {
				relElem.invertLane(numLanesAbove);
			}
		}
	}
}

function yAtNote(element: AbsoluteElement, beam: BeamElem): number {
	const mainBeam = beam.beams[0] as BeamSegment; // layoutBeam has added the main beam
	return getBarYAt(mainBeam.startX, mainBeam.startY, mainBeam.endX, mainBeam.endY, element.x);
}


export default layoutVoice;
