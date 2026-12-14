import type { ChordSymbol, FontName, NotePositioning, Placement } from '../../data/model.ts';
import type GetTextSize from '../helpers/get-text-size.ts';
import type { FontAndAttr } from '../helpers/get-font-and-attr.ts';
import type AbsoluteElement from './elements/absolute-element.ts';
import type { EngravedItem } from './elements/absolute-element.ts';
import RelativeElement from './elements/relative-element.ts';
import spacing from '../helpers/spacing.ts';
import translateChord from './translate-chord.ts';

/**
 * Adds the chord symbols and annotations of a note to its absolute element,
 * and returns how much room they took to the left and right of the note.
 */
/** A note or bar that has chord symbols or annotations. */
export type ChordItem = EngravedItem & { chord?: ChordSymbol[]; positioning?: NotePositioning };

/** How much room the chords took to the left and to the right of the note. */
export interface RoomTaken {
	roomTaken: number;
	roomTakenRight: number;
}

function addChord(getTextSize: GetTextSize, abselem: AbsoluteElement, elem: ChordItem & { chord: ChordSymbol[] }, roomTaken: number, roomTakenRight: number, noteheadWidth: number, jazzchords: boolean, germanAlphabet: boolean): RoomTaken {
	for (const chordSymbol of elem.chord) {
		const pos = chordSymbol.position;
		const rel_position = chordSymbol.rel_position;
		const isAnnotation = pos === "left" || pos === "right" || pos === "below" || pos === "above" || !!rel_position
		let font: FontName;
		let klass: string;
		if (isAnnotation) {
			font = 'annotationfont';
			klass = "abcjs-annotation";
		} else {
			font = 'gchordfont';
			klass = "abcjs-chord";
		}
		const attr = getTextSize.attr(font, klass);

		// The engraver also accepts a list of fragments, which are drawn one after the other.
		const name = chordSymbol.name as string | Array<{ text: string }>;
		let ret: RoomTaken;
		//console.log("chord",name)
		if (typeof name === "string") {
			ret = chordString(name, pos, rel_position, isAnnotation, font, klass, attr, getTextSize, abselem, elem, roomTaken, roomTakenRight, noteheadWidth, jazzchords, germanAlphabet)
			roomTaken = ret.roomTaken
			roomTakenRight = ret.roomTakenRight
		} else {
			for (let j = 0; j < name.length; j++) {
				ret = chordString((name[j] as { text: string }).text, pos, rel_position, isAnnotation, font, klass, attr, getTextSize, abselem, elem, roomTaken, roomTakenRight, noteheadWidth, jazzchords, germanAlphabet)
				roomTaken = ret.roomTaken
				roomTakenRight = ret.roomTakenRight
			}
		}
	}
	return { roomTaken: roomTaken, roomTakenRight: roomTakenRight };
}

function chordString(chordString: string, pos: ChordSymbol['position'], rel_position: ChordSymbol['rel_position'], isAnnotation: boolean, font: FontName, klass: string, attr: FontAndAttr, getTextSize: GetTextSize, abselem: AbsoluteElement, elem: ChordItem, roomTaken: number, roomTakenRight: number, noteheadWidth: number, jazzchords: boolean, germanAlphabet: boolean): RoomTaken {
	const chords = chordString.split("\n");
	for (let j = chords.length - 1; j >= 0; j--) { // parse these in opposite order because we place them from bottom to top.
		let chord = chords[j] as string;
		let x = 0;
		let y: number | undefined;
		if (!isAnnotation)
			chord = translateChord(chord, jazzchords, germanAlphabet);
		const dim = getTextSize.calc(chord, font, klass);
		const chordWidth = dim.width;
		const chordHeight = dim.height / spacing.STEP;
		switch (pos) {
			case "left":
				roomTaken += chordWidth + 7;
				x = -roomTaken;        // TODO-PER: This is just a guess from trial and error
				y = elem.averagepitch;
				abselem.addExtra(new RelativeElement(chord, x, chordWidth + 4, y, {
					type: "text",
					height: chordHeight,
					dim: attr,
					position: "left"
				}));
				break;
			case "right":
				roomTakenRight += 4;
				x = roomTakenRight;// TODO-PER: This is just a guess from trial and error
				y = elem.averagepitch;
				abselem.addRight(new RelativeElement(chord, x, chordWidth + 4, y, {
					type: "text",
					height: chordHeight,
					dim: attr,
					position: "right"
				}));
				break;
			case "below":
				// setting the y-coordinate to undefined for now: it will be overwritten later on, after we figure out what the highest element on the line is.
				abselem.addRight(new RelativeElement(chord, 0, 0, undefined, {
					type: "text",
					position: "below",
					height: chordHeight,
					dim: attr,
					realWidth: chordWidth
				}));
				break;
			case "above":
				// setting the y-coordinate to undefined for now: it will be overwritten later on, after we figure out what the highest element on the line is.
				abselem.addRight(new RelativeElement(chord, 0, 0, undefined, {
					type: "text",
					position: "above",
					height: chordHeight,
					dim: attr,
					realWidth: chordWidth
				}));
				break;
			default:
				if (rel_position) {
					const relPositionY = rel_position.y + 3 * spacing.STEP; // TODO-PER: this is a fudge factor to make it line up with abcm2ps
					abselem.addRight(new RelativeElement(chord, x + rel_position.x, 0, (elem.minpitch as number) + relPositionY / spacing.STEP, {
						position: "relative",
						type: "text",
						height: chordHeight,
						dim: attr
					}));
				} else {
					// setting the y-coordinate to undefined for now: it will be overwritten later on, after we figure out what the highest element on the line is.
					let pos2: Placement | 'hidden' = 'above';
					if (elem.positioning && elem.positioning.chordPosition)
						pos2 = elem.positioning.chordPosition;

					if (pos2 !== 'hidden') {
						abselem.addCentered(new RelativeElement(chord, noteheadWidth / 2, chordWidth, undefined, {
							type: "chord",
							position: pos2,
							height: chordHeight,
							dim: attr,
							realWidth: chordWidth
						}));
					}
				}
		}
	}
	return { roomTaken: roomTaken, roomTakenRight: roomTakenRight };
}
export default addChord;
