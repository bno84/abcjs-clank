// getLeftEdgeOfStaff: the x where the staff starts, after the room for the voice names and the braces. It also places the braces.

import type Renderer from '../renderer.ts';
import type BraceElem from '../creation/elements/brace-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';
import type GetTextSize from '../helpers/get-text-size.ts';

function getLeftEdgeOfStaff(renderer: Renderer, getTextSize: GetTextSize, voices: VoiceElement[], brace: BraceElem[] | undefined, bracket: BraceElem[] | undefined): number {
	let x = renderer.padding.left;

	// find out how much space will be taken up by voice headers
	let voiceheaderw = 0;
	for (const voice of voices) {
		if (voice.header) {
			const size = getTextSize.calc(voice.header, 'voicefont', '');
			voiceheaderw = Math.max(voiceheaderw, size.width);
		}
	}
	voiceheaderw = addBraceSize(voiceheaderw, brace, getTextSize);
	voiceheaderw = addBraceSize(voiceheaderw, bracket, getTextSize);

	if (voiceheaderw) {
		// Give enough spacing to the right - we use the width of an A for the amount of spacing.
		const sizeW = getTextSize.calc("A", 'voicefont', '');
		voiceheaderw += sizeW.width;
	}
	x += voiceheaderw;

	let ofs = 0;
	ofs = setBraceLocation(brace, x, ofs);
	ofs = setBraceLocation(bracket, x, ofs);
	return x + ofs;
}

function addBraceSize(voiceheaderw: number, brace: BraceElem[] | undefined, getTextSize: GetTextSize): number {
	if (brace) {
		for (const item of brace) {
			if (item.header) {
				const size = getTextSize.calc(item.header, 'voicefont', '');
				voiceheaderw = Math.max(voiceheaderw, size.width);
			}
		}
	}
	return voiceheaderw;
}

function setBraceLocation(brace: BraceElem[] | undefined, x: number, ofs: number): number {
	if (brace) {
		for (const item of brace) {
			setLocation(x, item);
			ofs = Math.max(ofs, item.getWidth());
		}
	}
	return ofs;
}

function setLocation(x: number, element: BraceElem): void {
	element.x = x;
}

export default getLeftEdgeOfStaff;
