//    abc_brace_element.js: Definition of the BraceElement class.

import type VoiceElement from './voice-element.ts';

/** A brace or bracket at the start of a line, joining staffs. */
class BraceElem {
	declare startVoice: VoiceElement;
	declare type: 'brace' | 'bracket';
	declare endVoice?: VoiceElement;
	/** The name of the staffs, when only the first one has one. */
	declare header?: string;
	declare lastContinuedVoice?: VoiceElement;
	/** The left edge, set by the layout, and the top and bottom, set when drawn. */
	declare x?: number;
	declare startY?: number;
	declare endY?: number;
	/** What was drawn for it; set when drawn. */
	declare elemset?: SVGElement | null | undefined;

	constructor(voice: VoiceElement, type: 'brace' | 'bracket') {
		this.startVoice = voice;
		this.type = type;
	}

	setBottomStaff(voice: VoiceElement): void {
		this.endVoice = voice;
		// If only the start brace has a name then the name belongs to the brace instead of the staff.
		if (this.startVoice.header && !this.endVoice.header) {
			this.header = this.startVoice.header;
			delete this.startVoice.header;
		}
	}

	continuing(voice: VoiceElement): void {
		// If the final staff isn't present, then use the last one we saw.
		this.lastContinuedVoice = voice;
	}

	getWidth(): number {
		return 10; // TODO-PER: right now the drawing function doesn't vary the width at all. If it does in the future then this will change.
	}

	/** Whether the voice with this index in the staff group is the first one of the brace's staff. */
	isStartVoice(voice: number): boolean {
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against a missing voice or staff
		if (this.startVoice && this.startVoice.staff && this.startVoice.staff.voices.length > 0 && this.startVoice.staff.voices[0] === voice)
			return true;
		return false;
	}
}

export default BraceElem;
