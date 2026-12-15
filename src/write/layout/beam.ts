// layoutBeam: works out where the beams of a beamed group go, including the extra beams of 16th notes and shorter, and adds the stems to the notes.

import RelativeElement from '../creation/elements/relative-element.ts';
import spacing from '../helpers/spacing.ts';
import getBarYAt from './get-bar-y-at.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type BeamElem from '../creation/elements/beam-element.ts';
import type { BeamSegment } from '../creation/elements/beam-element.ts';

/** A secondary beam that is being built, by the number of beams (index 0 is the 16th beam). */
interface AuxBeam {
	x: number;
	y: number;
	durlog: number;
	single: boolean;
	split?: number[];
}

function layoutBeam(beam: BeamElem): void {
	if (beam.elems.length === 0 || beam.allrests) return;

	const stemsUp = !!beam.stemsUp;
	const dy = calcDy(stemsUp, beam.isgrace); // This is the width of the beam line.

	// create the main beam
	const firstElement = beam.elems[0] as AbsoluteElement;
	const lastElement = beam.elems[beam.elems.length - 1] as AbsoluteElement;
	let minStemHeight = 0; // The following is to leave space for "!///!" marks.
	const referencePitch = stemsUp ? firstElement.abcelem.maxpitch : firstElement.abcelem.minpitch;
	minStemHeight = minStem(firstElement, stemsUp, referencePitch, minStemHeight);
	minStemHeight = minStem(lastElement, stemsUp, referencePitch, minStemHeight);
	minStemHeight = Math.max(beam.stemHeight, minStemHeight + 3); // TODO-PER: The 3 is the width of a 16th beam. The actual height of the beam should be used instead.
	const yPos = calcYPos(beam.average, beam.elems.length, minStemHeight, stemsUp, firstElement.abcelem.averagepitch, lastElement.abcelem.averagepitch, beam.isflat, beam.min, beam.max, beam.isgrace);
	const xPos = calcXPos(stemsUp, firstElement, lastElement);
	beam.addBeam({ startX: xPos[0], endX: xPos[1], startY: yPos[0], endY: yPos[1], dy: dy });

	// create the rest of the beams (in the case of 1/16th notes, etc.
	const beams = createAdditionalBeams(beam.elems, stemsUp, beam.beams[0] as BeamSegment, beam.isgrace, dy);
	for (let i = 0; i < beams.length; i++)
		beam.addBeam(beams[i] as BeamSegment);

	// Now that the main beam is defined, we know how tall the stems should be, so create them and attach them to the original notes.
	createStems(beam.elems, stemsUp, beam.beams[0] as BeamSegment, dy, beam.mainNote);
}

function getDurlog(duration: number | undefined): number {
	// TODO-PER: This is a hack to prevent a Chrome lockup. Duration should have been defined already,
	// but there's definitely a case where it isn't. [Probably something to do with triplets.]
	if (duration === undefined) {
		return 0;
	}
	//        console.log("getDurlog: " + duration);
	return Math.floor(Math.log(duration) / Math.log(2));
}

//
// private functions
//
function minStem(element: AbsoluteElement, stemsUp: boolean, referencePitch: number | undefined, minStemHeight: number): number {
	// A grace beam's elements are plain objects that may lack children.
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream
	if (!element.children)
		return minStemHeight;
	for (let i = 0; i < element.children.length; i++) {
		const elem = element.children[i] as AbsoluteElement['children'][number];
		// A tempo child has neither c nor top and bottom.
		if (!('c' in elem))
			continue;
		if (stemsUp && elem.top !== undefined && elem.c === "flags.ugrace")
			minStemHeight = Math.max(minStemHeight, elem.top - (referencePitch as number));
		else if (!stemsUp && elem.bottom !== undefined && elem.c === "flags.ugrace")
			minStemHeight = Math.max(minStemHeight, (referencePitch as number) - elem.bottom + 7); // The extra 7 is because we are measuring the slash from the top.
	}
	return minStemHeight;
}

function calcSlant(leftAveragePitch: number | undefined, rightAveragePitch: number | undefined, numStems: number, isFlat: boolean): number {
	if (isFlat)
		return 0;
	let slant = (leftAveragePitch as number) - (rightAveragePitch as number);
	const maxSlant = numStems / 2;

	if (slant > maxSlant) slant = maxSlant;
	if (slant < -maxSlant) slant = -maxSlant;
	return slant;
}

function calcDy(asc: boolean, isGrace: boolean): number {
	let dy = (asc) ? spacing.STEP : -spacing.STEP;
	if (isGrace) dy = dy * 0.4;
	return dy;
}

function calcXPos(asc: boolean, firstElement: AbsoluteElement, lastElement: AbsoluteElement): [number, number] {
	const starthead = firstElement.heads[asc ? 0 : firstElement.heads.length - 1] as RelativeElement;
	const endhead = lastElement.heads[asc ? 0 : lastElement.heads.length - 1] as RelativeElement;
	let startX = starthead.x;
	if (asc) startX += starthead.w - 0.6;
	let endX = endhead.x;
	endX += (asc) ? endhead.w : 0.6;
	return [startX, endX];
}

function calcYPos(average: number, numElements: number, stemHeight: number, asc: boolean, firstAveragePitch: number | undefined, lastAveragePitch: number | undefined, isFlat: boolean, minPitch: number | undefined, maxPitch: number | undefined, isGrace: boolean): [number, number] {
	const barpos = stemHeight - 2; // (isGrace)? 5:7;
	const barminpos = stemHeight - 2;
	const pos = Math.round(asc ? Math.max(average + barpos, (maxPitch as number) + barminpos) : Math.min(average - barpos, (minPitch as number) - barminpos));

	const slant = calcSlant(firstAveragePitch, lastAveragePitch, numElements, isFlat);
	let startY = pos + Math.floor(slant / 2);
	let endY = pos + Math.floor(-slant / 2);

	// If the notes are too high or too low, make the beam go down to the middle
	if (!isGrace) {
		if (asc && pos < 6) {
			startY = 6;
			endY = 6;
		} else if (!asc && pos > 6) {
			startY = 6;
			endY = 6;
		}
	}

	return [startY, endY];
}

function createStems(elems: AbsoluteElement[], asc: boolean, beam: BeamSegment, dy: number, mainNote: AbsoluteElement | undefined): void {
	for (let i = 0; i < elems.length; i++) {
		const elem = elems[i] as AbsoluteElement;
		if (elem.abcelem.rest)
			continue;
		// TODO-PER: This is odd. If it is a regular beam then elems is an array of AbsoluteElements, if it is a grace beam then it is an array of objects , so we directly attach the element to the parent. We tell it if is a grace note because they are passed in as a generic object instead of an AbsoluteElement.
		const isGrace = typeof elem.addExtra === 'function' ? false : true;
		const parent = (isGrace ? mainNote : elem) as AbsoluteElement;
		const furthestHead = elem.heads[(asc) ? 0 : elem.heads.length - 1] as RelativeElement;
		const ovalDelta = 1 / 5;//(isGrace)?1/3:1/5;
		let pitch = (furthestHead.pitch as number) + ((asc) ? ovalDelta : -ovalDelta);
		let dx = asc ? furthestHead.w : 0; // down-pointing stems start on the left side of the note, up-pointing stems start on the right side, so we offset by the note width.
		if (!isGrace)
			dx += furthestHead.dx;
		const x = furthestHead.x + dx; // this is now the actual x location in pixels.
		let bary = getBarYAt(beam.startX, beam.startY, beam.endX, beam.endY, x);
		const lineWidth = (asc) ? -0.6 : 0.6;
		if (!asc)
			bary -= (dy / 2) / spacing.STEP;	// TODO-PER: This is just a fudge factor so the down-pointing stems don't overlap.
		if (isGrace)
			dx += (elem.heads[0] as RelativeElement).dx;
		// TODO-PER-HACK: One type of note head has a different placement of the stem. This should be more generically calculated:
		if (furthestHead.c === 'noteheads.slash.quarter') {
			if (asc)
				pitch += 1;
			else
				pitch -= 1;
		}
		const stem = new RelativeElement(null, dx, 0, pitch, {
			"type": "stem",
			"pitch2": bary,
			linewidth: lineWidth
		});
		stem.setX(parent.x); // This is after the x coordinates were set, so we have to set it directly.
		parent.addRight(stem);
	}

}


// Helper function to find the next non-rest element in the array
function findNextNonRest(elems: AbsoluteElement[], startIndex: number): number {
	for (let k = startIndex + 1; k < elems.length; k++) {
		if (!(elems[k] as AbsoluteElement).abcelem.rest) {
			return k;
		}
	}
	return -1; // No non-rest element found
}

// Helper function to find the previous non-rest element in the array
function findPrevNonRest(elems: AbsoluteElement[], startIndex: number): number {
	for (let k = startIndex - 1; k >= 0; k--) {
		if (!(elems[k] as AbsoluteElement).abcelem.rest) {
			return k;
		}
	}
	return -1; // No non-rest element found
}

function createAdditionalBeams(elems: AbsoluteElement[], asc: boolean, beam: BeamSegment, isGrace: boolean, dy: number): BeamSegment[] {
	const beams: BeamSegment[] = [];
	let auxBeams: AuxBeam[] = [];  // auxbeam will be {x, y, durlog, single} auxbeam[0] should match with durlog=-4 (16th) (j=-4-durlog)
	for (let i = 0; i < elems.length; i++) {
		const elem = elems[i] as AbsoluteElement;
		if (elem.abcelem.rest)
			continue;
		const furthestHead = elem.heads[(asc) ? 0 : elem.heads.length - 1] as RelativeElement;
		const x = furthestHead.x + ((asc) ? furthestHead.w : 0);
		const bary = getBarYAt(beam.startX, beam.startY, beam.endX, beam.endY, x);

		let sy = (asc) ? -1.5 : 1.5;
		if (isGrace) sy = sy * 2 / 3; // This makes the second beam on grace notes closer to the first one.
		let duration = elem.abcelem.duration as number | undefined; // get the duration via abcelem because of triplets
		if (duration === 0) duration = 0.25; // if this is stemless, then we use quarter note as the duration.
		for (let durlog = getDurlog(duration); durlog < -3; durlog++) {
			const index = -4 - durlog;
			let aux = auxBeams[index];
			if (aux) {
				aux.single = false;
			} else {
				aux = auxBeams[index] = {
					x: x + ((asc) ? -0.6 : 0), y: bary + sy * (index + 1),
					durlog: durlog, single: true
				};
			}
			if (i > 0 && elem.abcelem.beambr && elem.abcelem.beambr <= (index + 1)) {
				const split = aux.split ?? (aux.split = [aux.x]);
				let prevElemIndex = i - 1
				while (prevElemIndex >= 0 && (elems[prevElemIndex] as AbsoluteElement).type === 'rest')
					prevElemIndex--

				const xPos = calcXPos(asc, elems[prevElemIndex] as AbsoluteElement, elem);
				if ((split[split.length - 1] as number) >= xPos[0]) {
					// the reduction in beams leaves a note unattached so create a small flag for it.
					xPos[0] += elem.w;
				}
				split.push(xPos[0]);
				split.push(xPos[1]);
			}
		}

		for (let j = auxBeams.length - 1; j >= 0; j--) {
			// Find the next non-rest element to check if we should end the beam
			const nextNonRestIndex = findNextNonRest(elems, i);
			const shouldEndBeam = (nextNonRestIndex === -1) ||
				(nextNonRestIndex < elems.length && getDurlog((elems[nextNonRestIndex] as AbsoluteElement).abcelem.duration as number | undefined) > (-j - 4));

			if (shouldEndBeam) {
				let auxBeamEndX = x;
				let auxBeamEndY = bary + sy * (j + 1);

				const auxBeam = auxBeams[j] as AuxBeam;

				if (auxBeam.single) {
					const prevNonRestIndex = findPrevNonRest(elems, i);
					const isFirstNote = (prevNonRestIndex === -1);
					const isLastNote = (nextNonRestIndex === -1);

					if (isFirstNote) {
						// This is the first note in the group, always draw the beam to the right
						auxBeamEndX = x + 5;
					} else if (isLastNote) {
						// This is the last note in the group, always draw the beam to the left
						auxBeamEndX = x - 5;
					} else {
						// This is a middle note, check the note durations of the notes to the left and right (skipping rests)
						const prevDuration = (elems[prevNonRestIndex] as AbsoluteElement).abcelem.duration as number;
						const nextDuration = (elems[nextNonRestIndex] as AbsoluteElement).abcelem.duration as number;
						if (prevDuration === nextDuration) {
							// The notes on either side are the same duration, alternate which side the beam goes to
							auxBeamEndX = i%2 === 0 ? x + 5 : x - 5;
						} else {
							// The notes on either side are different durations, draw the beam to the longer note
							auxBeamEndX = prevDuration < nextDuration ? x + 5 : x - 5;
						}
					}
					auxBeamEndY = getBarYAt(beam.startX, beam.startY, beam.endX, beam.endY, auxBeamEndX) + sy * (j + 1);
				}
				const b: BeamSegment = { startX: auxBeam.x, endX: auxBeamEndX, startY: auxBeam.y, endY: auxBeamEndY, dy: dy }
				if (auxBeam.split !== undefined) {
					const split = auxBeam.split;
					if (b.endX <= (split[split.length - 1] as number)) {
						// the reduction in beams leaves the last note by itself, so create a little flag for it
						split[split.length - 1] = (split[split.length - 1] as number) - elem.w;
					}
					split.push(b.endX);
					b.split = auxBeam.split;
				}
				beams.push(b);
				auxBeams = auxBeams.slice(0, j);
			}
		}
	}
	return beams;
}

export default layoutBeam;
