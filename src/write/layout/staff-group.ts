// layoutStaffGroup: lays out the elements of the voices of one line from left to right, so that elements that happen at the same time line up.

import layoutVoiceElements from './voice-elements.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';

function checkLastBarX(voices: VoiceElement[]): void {
	let maxX = 0;
	for (const curVoice of voices) {
		const maxChild = curVoice.children[curVoice.children.length - 1];
		if (maxChild && maxChild.abcelem.el_type === 'bar') {
			const bar = maxChild.children[0];
			if (!bar || bar.type === 'TempoElement') continue; // a bar always has its line as the first child
			const barX = bar.x;
			if (barX > maxX) {
				maxX = barX;
			} else {
				bar.x = maxX;
			}
		}
	}
}

/** What the layout of a line says about how it can be stretched. */
export interface StaffGroupLayout {
	/** The number of times that the spacing distance is used, as opposed to fixed widths. */
	spacingUnits: number;
	/** The smallest space between two elements, in spacing units. */
	minSpace: number;
}

function layoutStaffGroup(spacing: number, minPadding: number, debug: boolean, staffGroup: StaffGroupElement, leftEdge: number): StaffGroupLayout {
	const epsilon = 0.0000001; // Fudging for inexactness of floating point math.
	let spacingunits = 0; // number of times we will have ended up using the spacing distance (as opposed to fixed width distances)
	let minspace = 1000; // a big number to start off with - used to find out what the smallest space between two notes is -- GD 2014.1.7

	let x = leftEdge;
	staffGroup.startx = x;
	let currentduration: number | null;
	if (debug) console.log("init layout", spacing);
	for (const groupVoice of staffGroup.voices) {
		layoutVoiceElements.beginLayout(x, groupVoice);
	}

	let spacingunit = 0; // number of spacingunits coming from the previously laid out element to this one
	while (!finished(staffGroup.voices)) {
		// find first duration level to be laid out among candidates across voices
		currentduration = null; // candidate smallest duration level
		for (const groupVoice of staffGroup.voices) {
			if (!layoutVoiceElements.layoutEnded(groupVoice) && (!currentduration || getDurationIndex(groupVoice) < currentduration))
				currentduration = getDurationIndex(groupVoice);
		}


		// isolate voices at current duration level
		const currentvoices: VoiceElement[] = [];
		const othervoices: VoiceElement[] = [];
		for (const groupVoice of staffGroup.voices) {
			const durationIndex = getDurationIndex(groupVoice);
			// PER: Because of the inexactness of JS floating point math, we just get close.
			if (durationIndex - (currentduration ?? 0) > epsilon) {
				othervoices.push(groupVoice);
				//console.log("out: voice ",i);
			} else {
				currentvoices.push(groupVoice);
				//if (debug) console.log("in: voice ",i);
			}
		}

		// among the current duration level find the one which needs starting furthest right
		spacingunit = 0; // number of spacingunits coming from the previously laid out element to this one
		let spacingduration = 0;
		for (const current of currentvoices) {
			//console.log("greatest spacing unit", x, layoutVoiceElements.getNextX(current), layoutVoiceElements.getSpacingUnits(current), current.spacingduration);
			if (layoutVoiceElements.getNextX(current) > x) {
				x = layoutVoiceElements.getNextX(current);
				spacingunit = layoutVoiceElements.getSpacingUnits(current);
				spacingduration = current.spacingduration;
			}
		}
		spacingunits += spacingunit;
		minspace = Math.min(minspace, spacingunit);
		if (debug) console.log("currentduration: ", currentduration, spacingunits, minspace);

		let lastTopVoice: VoiceElement | undefined = undefined;
		for (const [i, v] of currentvoices.entries()) {
			if (v.voicenumber === 0)
				lastTopVoice = v;
			let topVoice = (lastTopVoice !== undefined && lastTopVoice.voicenumber !== v.voicenumber) ? lastTopVoice : undefined;
			if (!isSameStaff(v, topVoice))
				topVoice = undefined;
			const voicechildx = layoutVoiceElements.layoutOneItem(x, spacing, v, minPadding, topVoice);
			const dx = voicechildx - x;
			if (dx > 0) {
				x = voicechildx; //update x
				for (const earlier of currentvoices.slice(0, i)) { // shift over all previously laid out elements
					layoutVoiceElements.shiftRight(dx, earlier);
				}
			}
		}

		// remove the value of already counted spacing units in other voices (e.g. if a voice had planned to use up 5 spacing units but is not in line to be laid out at this duration level - where we've used 2 spacing units - then we must use up 3 spacing units, not 5)
		for (const other of othervoices) {
			other.spacingduration -= spacingduration;
			layoutVoiceElements.updateNextX(x, spacing, other); // adjust other voices expectations
		}

		// update indexes of currently laid out elems
		for (const voice of currentvoices) {
			layoutVoiceElements.updateIndices(voice);
		}
	} // finished laying out


	// find the greatest remaining x as a base for the width
	for (const groupVoice of staffGroup.voices) {
		if (layoutVoiceElements.getNextX(groupVoice) > x) {
			x = layoutVoiceElements.getNextX(groupVoice);
			spacingunit = layoutVoiceElements.getSpacingUnits(groupVoice);
		}
	}

	// adjust lastBar when needed (multi staves)
	checkLastBarX(staffGroup.voices);
	//console.log("greatest remaining",spacingunit,x);
	spacingunits += spacingunit;
	staffGroup.setWidth(x);

	return { spacingUnits: spacingunits, minSpace: minspace };
}


function finished(voices: VoiceElement[]): boolean {
	for (const voice of voices) {
		if (!layoutVoiceElements.layoutEnded(voice)) return false;
	}
	return true;
}

function getDurationIndex(element: VoiceElement): number {
	return element.durationindex - ((element.children[element.i]?.duration ?? 0) > 0 ? 0 : 0.0000005); // if the ith element doesn't have a duration (is not a note), its duration index is fractionally before. This enables CLEF KEYSIG TIMESIG PART, etc. to be laid out before we get to the first note of other voices
}

function isSameStaff(voice1: VoiceElement | undefined, voice2: VoiceElement | undefined): boolean {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (!voice1 || !voice1.staff || !voice1.staff.voices || voice1.staff.voices.length === 0)
		return false;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (!voice2 || !voice2.staff || !voice2.staff.voices || voice2.staff.voices.length === 0)
		return false;
	return (voice1.staff.voices[0] === voice2.staff.voices[0]);
}

export default layoutStaffGroup;
