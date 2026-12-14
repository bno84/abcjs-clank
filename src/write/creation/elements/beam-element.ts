//    abc_beam_element.js: Definition of the BeamElem class.

// Most elements on the page are related to a particular absolute element -- notes, rests, bars, etc. Beams, however, span multiple elements.
// This means that beams can't be laid out until the absolute elements are placed. There is the further complication that the stems for beamed
// notes can't be laid out until the beams are because we don't know how long they will be until we know the slope of the beam and the horizontal
// spacing of the absolute elements.
//
// So, when a beam is detected, a BeamElem is created, then all notes belonging to that beam are added to it. These notes are not given stems at that time.
// Then, after the horizontal layout is complete, all of the BeamElem are iterated to set the beam position, then all of the notes that are beamed are given
// stems. After that, we are ready for the drawing step.

// There are three phases: the setup phase, when new elements are being discovered, the layout phase, when everything is calculated, and the drawing phase,
// when the object is not changed, but is used to put the elements on the page.

import type { VoiceItemNote } from '../../../data/model.ts';
import type AbsoluteElement from './absolute-element.ts';
import type { EngravedItem } from './absolute-element.ts';
import type { StemDirection } from './relative-element.ts';

/** One beam to draw, from the main beam to the 16th and shorter ones under it. */
export interface BeamSegment {
	startX: number;
	endX: number;
	startY: number;
	endY: number;
	dy: number;
	/** Where a shorter beam breaks, for notes that get a little flag instead. */
	split?: number[];
}

/** How the stems of a beam are forced: "grace" also means up. */
export type BeamType = 'grace' | StemDirection;

//
// Setup phase
//
class BeamElem {
	declare type: 'BeamElem';
	declare isflat: boolean;
	declare isgrace: boolean;
	declare forceup: boolean;
	declare forcedown: boolean;
	declare elems: AbsoluteElement[];
	declare total: number;
	declare average: number;
	declare allrests: boolean;
	declare stemHeight: number;
	declare beams: BeamSegment[];
	declare duration: number;
	declare hint?: boolean;
	/** The number of notes counted by runningDirection, until setStemDirection. */
	declare count?: number;
	declare min?: number | undefined;
	declare max?: number | undefined;
	declare stemsUp?: boolean;
	/** The note that a grace note beam belongs to; set by the engraver. */
	declare mainNote?: AbsoluteElement;

	constructor(stemHeight: number, type: BeamType | null | undefined, flat: boolean | undefined, firstElement?: VoiceItemNote) {
		// type is "grace", "up", "down", or undefined. flat is used to force flat beams, as it commonly found in the grace notes of bagpipe music.
		this.type = "BeamElem";
		this.isflat = !!flat;
		this.isgrace = !!(type && type === "grace");
		this.forceup = !!(this.isgrace || (type && type === "up"));
		this.forcedown = !!(type && type === "down");
		this.elems = []; // all the AbsoluteElements that this beam touches. It may include embedded rests.
		this.total = 0;
		this.average = 6; // use middle line as start for average.
		this.allrests = true;
		this.stemHeight = stemHeight;
		this.beams = []; // During the layout phase, this will become a list of the beams that need to be drawn.
		if (firstElement && firstElement.duration) {
			this.duration = firstElement.duration;
			if (firstElement.startTriplet) {
				// A note that starts a triplet has its multiplier.
				this.duration *= firstElement.tripletMultiplier as number;
			}
			this.duration = Math.round(this.duration * 1000) / 1000;
		} else
			this.duration = 0;
	}

	setHint(): void {
		this.hint = true;
	}

	runningDirection(abcelem: EngravedItem): void {
		const pitch = abcelem.averagepitch;
		if (pitch === undefined) return; // don't include elements like spacers in beams
		this.total = Math.round(this.total + pitch);
		if (!this.count)
			this.count = 0;
		this.count++;
	}

	add(abselem: AbsoluteElement): void {
		const pitch = abselem.abcelem.averagepitch;
		if (pitch === undefined) return; // don't include elements like spacers in beams
		if (!abselem.abcelem.rest)
			this.allrests = false;
		abselem.beam = this;
		this.elems.push(abselem);
		this.total = Math.round(this.total + pitch);
		// The engraver sets minpitch and maxpitch along with averagepitch.
		if (this.min === undefined || (abselem.abcelem.minpitch as number) < this.min) {
			this.min = abselem.abcelem.minpitch;
		}
		if (this.max === undefined || (abselem.abcelem.maxpitch as number) > this.max) {
			this.max = abselem.abcelem.maxpitch;
		}
	}

	addBeam(beam: BeamSegment): void {
		this.beams.push(beam);
	}

	setStemDirection(): void {
		// Have to figure this out before the notes are placed because placing the notes also places the decorations.
		this.average = calcAverage(this.total, this.count);
		if (this.forceup) {
			this.stemsUp = true;
		} else if (this.forcedown) {
			this.stemsUp = false;
		} else {
			const middleLine = 6;	// hardcoded 6 is B
			this.stemsUp = this.average < middleLine; // true is up, false is down;
		}
		delete this.count;
		this.total = 0;
	}

	calcDir(): void {
		this.average = calcAverage(this.total, this.elems.length);
		if (this.forceup) {
			this.stemsUp = true;
		} else if (this.forcedown) {
			this.stemsUp = false;
		} else {
			const middleLine = 6;	// hardcoded 6 is B
			this.stemsUp = this.average < middleLine; // true is up, false is down;
		}
		const dir = this.stemsUp ? 'up' : 'down';
		for (const elem of this.elems) {
			for (const head of elem.heads) {
				head.stemDir = dir;
			}
		}
	}
}

function calcAverage(total: number, numElements: number | undefined): number {
	if (!numElements)
		return 0;
	return total / numElements;
}

export default BeamElem;
