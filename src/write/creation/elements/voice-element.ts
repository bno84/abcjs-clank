//    abc_voice_element.js: Definition of the VoiceElement class.

// VoiceElement holds what is drawn for one voice on one line of music.
//
// The parameters are:
//   voicenumber: the number of the voice on its staff (not in the staff group).
//   voicetotal: the number of voices on that staff.
//
// Members:
// children: the AbsoluteElements of the voice, in order: notes, rests, bar
//    lines, clefs and so on. Added with addChild.
// beams: the BeamElems of the voice. Added with addBeam.
// otherchildren: the elements that span notes and are drawn after them:
//    TieElem (ties and slurs), TripletElem, CrescendoElem, DynamicDecoration,
//    GlissandoElem and EndingElem. Added with addOther.
//    Both beams and otherchildren also get "bar" at each bar line that is not
//    at the start of the line, so that drawing can count the measures.
// top, bottom: the vertical range of the voice, in pitches.
// specialY: the room needed above and below the staff, as in AbsoluteElement.
//    setRange takes it from an absolute element's specialY, or from the
//    same members at the top level of other elements.
// staff: the staff it is on; set when it is added to a StaffGroupElement.
// duplicate: true for the second and later voices of a staff, which share
//    the first voice's clef, key and time signature.
//
// The engraver also sets the voice name (header and headerPosition),
// whether the bar lines connect to the staffs above and below (barfrom,
// barto), isPercussion and color. The layout sets startx and w.

import type AbsoluteElement from './absolute-element.ts';
import type { SpecialY } from './absolute-element.ts';
import type BeamElem from './beam-element.ts';
import type CrescendoElem from './crescendo-element.ts';
import type DynamicDecoration from './dynamic-decoration.ts';
import type EndingElem from './ending-element.ts';
import type GlissandoElem from './glissando-element.ts';
import type { StaffGroupStaff } from './staff-group-element.ts';
import type TieElem from './tie-element.ts';
import type TripletElem from './triplet-element.ts';
import type { TextSize } from '../../svg.ts';

/** The elements of a voice that span notes, drawn after the notes and beams. */
export type VoiceOtherChild = TieElem | TripletElem | CrescendoElem | DynamicDecoration | GlissandoElem | EndingElem;

/**
 * What a voice reads from a child to find its range: an absolute element's
 * extent and specialY, or the same fields at the top level of other children.
 */
export interface VoiceRangeChild extends Partial<SpecialY> {
	type: string;
	top?: number | undefined;
	bottom?: number | undefined;
	specialY?: SpecialY;
}

class VoiceElement {
	declare children: AbsoluteElement[];
	declare beams: Array<BeamElem | 'bar'>;
	declare otherchildren: Array<VoiceOtherChild | 'bar'>;
	declare w: number;
	declare duplicate: boolean;
	declare voicenumber: number;
	declare voicetotal: number;
	declare bottom: number;
	declare top: number;
	declare specialY: SpecialY;
	declare staff: StaffGroupStaff;

	// Set by the engraver.
	declare header?: string;
	declare headerPosition?: number;
	declare barfrom?: boolean;
	declare barto?: boolean;
	declare isPercussion?: boolean;
	declare color?: string;
	/** The name of the tablature, written under the staff; set by the tablature. */
	declare tabNameInfos?: { textSize: TextSize; name: string };
	// Set by the layout.
	declare startx?: number;

	// The layout of the line keeps track of where it is in the voice.
	/** The index of the next child to lay out. */
	declare i: number;
	/** The time of the next child, in whole notes. */
	declare durationindex: number;
	/** The furthest left that elements that are placed to the left of their position may go. */
	declare minx: number;
	/** Where the next child goes, without other voices or fixed widths. */
	declare nextx: number;
	/** The duration left to lay out in this pass. */
	declare spacingduration: number;
	/** The y of the top line of the staff that the bar lines of a tablature staff go up to; set when drawn. */
	declare topLine?: number | undefined;

	constructor(voicenumber: number, voicetotal: number) {
		this.children = [];
		this.beams = [];
		this.otherchildren = []; // ties, slurs, triplets
		this.w = 0;
		this.duplicate = false;
		this.voicenumber = voicenumber; //number of the voice on a given stave (not staffgroup)
		this.voicetotal = voicetotal;
		this.bottom = 7;
		this.top = 7;
		this.specialY = {
			tempoHeightAbove: 0,
			partHeightAbove: 0,
			volumeHeightAbove: 0,
			dynamicHeightAbove: 0,
			endingHeightAbove: 0,
			chordHeightAbove: 0,
			lyricHeightAbove: 0,

			lyricHeightBelow: 0,
			chordHeightBelow: 0,
			volumeHeightBelow: 0,
			dynamicHeightBelow: 0
		};
	}

	addChild(absElem: AbsoluteElement): void {
		// This is always passed an AbsoluteElement
		if (absElem.type === 'bar') {
			let firstItem = true;
			for (const child of this.children) {
				if (child.type.indexOf("staff-extra") < 0 && child.type !== "tempo") {
					firstItem = false;
					break;
				}
			}
			if (!firstItem) {
				this.beams.push("bar");
				this.otherchildren.push("bar");
			}
		}
		this.children[this.children.length] = absElem;
		this.setRange(absElem);
	}

	setLimit(member: keyof SpecialY, child: VoiceRangeChild): void {
		// Sometimes we get an absolute element in here and sometimes we get some type of relative element.
		// If there is a "specialY" element, then assume it is an absolute element. If that doesn't exist, look for the
		// same members at the top level, because that's where they are in relative elements.
		let specialY: Partial<SpecialY> | undefined = child.specialY;
		if (!specialY) specialY = child;
		if (!specialY[member]) return;
		if (!this.specialY[member])
			this.specialY[member] = specialY[member];
		else
			this.specialY[member] = Math.max(this.specialY[member], specialY[member]);
	}

	adjustRange(child: VoiceRangeChild): void {
		if (child.bottom !== undefined)
			this.bottom = Math.min(this.bottom, child.bottom);
		if (child.top !== undefined)
			this.top = Math.max(this.top, child.top);
	}

	setRange(child: VoiceRangeChild): void {
		this.adjustRange(child);
		this.setLimit('tempoHeightAbove', child);
		this.setLimit('partHeightAbove', child);
		this.setLimit('volumeHeightAbove', child);
		this.setLimit('dynamicHeightAbove', child);
		this.setLimit('endingHeightAbove', child);
		this.setLimit('chordHeightAbove', child);
		this.setLimit('lyricHeightAbove', child);
		this.setLimit('lyricHeightBelow', child);
		this.setLimit('chordHeightBelow', child);
		this.setLimit('volumeHeightBelow', child);
		this.setLimit('dynamicHeightBelow', child);
	}

	addOther(child: VoiceOtherChild): void {
		this.otherchildren.push(child);
		this.setRange(child);
	}

	addBeam(child: BeamElem): void {
		this.beams.push(child);
	}

	setWidth(width: number): void {
		this.w = width;
	}
}

export default VoiceElement;
