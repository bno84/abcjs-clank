// The layout functions that work on one voice while a line is laid out.

import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';

function beginLayout(startx: number, voice: VoiceElement): void {
	voice.i = 0;
	voice.durationindex = 0;
	//this.ii=this.children.length;
	voice.startx = startx;
	voice.minx = startx; // furthest left to where negatively positioned elements are allowed to go
	voice.nextx = startx; // x position where the next element of this voice should be placed assuming no other voices and no fixed width constraints
	voice.spacingduration = 0; // duration left to be laid out in current iteration (omitting additional spacing due to other aspects, such as bars, dots, sharps and flats)
}

function layoutEnded(voice: VoiceElement): boolean {
	return (voice.i >= voice.children.length);
}

function getNextX(voice: VoiceElement): number {
	return Math.max(voice.minx, voice.nextx);
}

// number of spacing units expected for next positioning
function getSpacingUnits(voice: VoiceElement): number {
	return Math.sqrt(voice.spacingduration * 8);
}

// Try to layout the element at index voice.i
// x - position to try to layout the element at
// spacing - base spacing
// can't call this function more than once per iteration
function layoutOneItem(x: number, spacing: number, voice: VoiceElement, minPadding: number, firstVoice: VoiceElement | undefined): number {
	const child = voice.children[voice.i];
	if (!child) return 0;
	const er = x - voice.minx; // available extrawidth to the left
	const pad = voice.durationindex + child.duration > 0 ? minPadding : 0; // only add padding to the items that aren't fixed to the left edge.
	// See if this item overlaps the item in the first voice. If firstVoice is undefined then there's nothing to compare.
	if (child.abcelem.el_type === "note" && !child.abcelem.rest && voice.voicenumber !== 0 && firstVoice) {
		const firstChild = firstVoice.children[firstVoice.i];
		if (firstChild) {
			// It overlaps if the either the child's top or bottom is inside the firstChild's or at least within 1
			// A special case is if the element is on the same line then it can share a note head, if the notehead is the same
			const range = pitchRange(child);
			const firstRange = pitchRange(firstChild);
			let overlaps =
				((range.max <= firstRange.max + 1 && range.max >= firstRange.min - 1) ||
					(range.min <= firstRange.max + 1 && range.min >= firstRange.min - 1))
			// See if they can share a note head
			if (overlaps && range.min === firstRange.min && range.max === firstRange.max &&
				firstChild.heads.length > 0 && child.heads.length > 0 &&
				firstChild.heads[0]?.c === child.heads[0]?.c)
				overlaps = false;
			// If this note overlaps the note in the first voice and we haven't moved the note yet (this can be called multiple times)
			if (overlaps) {
				// I think that firstChild should always have at least one note head, but defensively make sure.
				// There was a problem with this being called more than once so if a value is adjusted then it is saved so it is only adjusted once.
				const firstChildNoteWidth = firstChild.heads[0]?.realWidth ?? firstChild.fixed.w;
				if (!child.adjustedWidth)
					child.adjustedWidth = firstChildNoteWidth + child.w;
				child.w = child.adjustedWidth
				for (const relativeChild of child.children) {
					if (relativeChild.type === 'TempoElement')
						continue;
					const isAccidental = typeof relativeChild.name === 'string' && relativeChild.name.indexOf("accidental") >= 0;
					if (!isAccidental) {
						if (!relativeChild.adjustedWidth)
							relativeChild.adjustedWidth = relativeChild.dx + firstChildNoteWidth;
						relativeChild.dx = relativeChild.adjustedWidth
					}
				}
			}
		}
	}
	const extraWidth = getExtraWidth(child, pad);
	if (er < extraWidth) { // shift right by needed amount
		// There's an exception if a bar element is after a Part element, there is no shift.
		const previous = voice.children[voice.i - 1];
		if (voice.i === 0 || child.type !== 'bar' || (previous?.type !== 'part' && previous?.type !== 'tempo'))
			x += extraWidth - er;
	}
	child.setX(x);

	voice.spacingduration = child.duration;
	//update minx
	voice.minx = x + getMinWidth(child); // add necessary layout space
	if (voice.i !== voice.children.length - 1) voice.minx += child.minspacing; // add minimumspacing except on last elem

	updateNextX(x, spacing, voice);

	// contribute to staff y position
	//this.staff.top = Math.max(child.top,this.staff.top);
	//this.staff.bottom = Math.min(child.bottom,this.staff.bottom);

	return x; // where we end up having placed the child
}

function shiftRight(dx: number, voice: VoiceElement): void {
	const child = voice.children[voice.i];
	if (!child) return;
	child.setX(child.x + dx);
	voice.minx += dx;
	voice.nextx += dx;
}

// call when spacingduration has been updated
function updateNextX(x: number, spacing: number, voice: VoiceElement): void {
	voice.nextx = x + (spacing * getSpacingUnits(voice));
}

function updateIndices(voice: VoiceElement): void {
	const child = voice.children[voice.i];
	if (child) { // the layout has not ended
		voice.durationindex += child.duration;
		if (child.type === 'bar') voice.durationindex = Math.round(voice.durationindex * 64) / 64; // everytime we meet a barline, do rounding to nearest 64th
		voice.i++;
	}
}

// A note always has the range of its pitches set; the type says it is optional because other elements do not have it.
function pitchRange(child: AbsoluteElement): { min: number; max: number } {
	return { min: child.abcelem.minpitch as number, max: child.abcelem.maxpitch as number };
}

function getExtraWidth(child: AbsoluteElement, minPadding: number): number { // space needed to the left of the note
	let padding = 0;
	if (child.type === 'note' || child.type === 'bar')
		padding = minPadding;
	return -child.extraw + padding;
}

function getMinWidth(child: AbsoluteElement): number { // absolute space taken to the right of the note
	return child.w;
}

const voiceElements = {
	beginLayout,
	layoutEnded,
	getNextX,
	getSpacingUnits,
	layoutOneItem,
	shiftRight,
	updateNextX,
	updateIndices
};

export default voiceElements;
