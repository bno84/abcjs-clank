// abc_decoration.js: Creates a data structure suitable for printing a line of abc

import type { NotePositioning, Placement } from '../../data/model.ts';
import type { TieAnchor } from './elements/tie-element.ts';
import type { StemDirection } from './elements/relative-element.ts';
import type AbsoluteElement from './elements/absolute-element.ts';
import type VoiceElement from './elements/voice-element.ts';
import DynamicDecoration from './elements/dynamic-decoration.ts';
import CrescendoElem from './elements/crescendo-element.ts';
import GlissandoElem from './elements/glissando-element.ts';
import glyphs from './glyphs.ts';
import RelativeElement from './elements/relative-element.ts';
import TieElem from './elements/tie-element.ts';

/** Where the next decoration goes, above and below the note. */
interface DecorationY {
	above: number;
	below: number;
}

/** Which side of the staff each kind of decoration goes; `hidden` leaves it out. */
type DecorationPlacement = Placement | 'hidden';

/**
 * The decorations of a voice that span notes (crescendos and the like) are
 * started by one note and ended by another, so the decoration keeps what
 * was started between notes, and between lines.
 */
class Decoration {
	declare startDiminuendoX: AbsoluteElement | null | undefined;
	declare startCrescendoX: AbsoluteElement | null | undefined;
	declare startGlissandoX: AbsoluteElement | undefined;
	declare dynamicPositioning: string | undefined;
	declare minTop: number;
	declare minBottom: number;

	constructor() {
		this.startDiminuendoX = undefined;
		this.startCrescendoX = undefined;
		this.minTop = 12;	// TODO-PER: this is assuming a 5-line staff. Pass that info in.
		this.minBottom = 0;
	}

	endLine(voice: VoiceElement): void {
		if (this.startDiminuendoX) {
			voice.addOther(new CrescendoElem(this.startDiminuendoX, lastNote(voice.children), ">", this.dynamicPositioning));
			this.startDiminuendoX = undefined
		}
		if (this.startCrescendoX) {
			voice.addOther(new CrescendoElem(this.startCrescendoX, lastNote(voice.children), "<", this.dynamicPositioning));
			this.startCrescendoX = undefined
		}
	}

	dynamicDecoration(voice: VoiceElement, decoration: string[], abselem: AbsoluteElement, positioning: string | undefined): void {
		let diminuendo: { start: AbsoluteElement | null | undefined; stop: AbsoluteElement } | undefined;
		let crescendo: { start: AbsoluteElement | null | undefined; stop: AbsoluteElement } | undefined;
		let glissando: { start: AbsoluteElement | undefined; stop: AbsoluteElement } | undefined;
		for (const dec of decoration) {
			switch (dec) {
				case "diminuendo(":
					this.startDiminuendoX = abselem;
					this.dynamicPositioning = positioning
					diminuendo = undefined;
					break;
				case "diminuendo)":
					if (!this.startDiminuendoX)
						this.startDiminuendoX = firstNote(voice.children)
					diminuendo = { start: this.startDiminuendoX, stop: abselem };
					this.startDiminuendoX = undefined;
					break;
				case "crescendo(":
					this.startCrescendoX = abselem;
					this.dynamicPositioning = positioning
					crescendo = undefined;
					break;
				case "crescendo)":
					if (!this.startCrescendoX)
						this.startCrescendoX = firstNote(voice.children)
					crescendo = { start: this.startCrescendoX, stop: abselem };
					this.startCrescendoX = undefined;
					break;
				case '~(':
				case "glissando(":
					this.startGlissandoX = abselem;
					glissando = undefined;
					break;
				case '~)':
				case "glissando)":
					glissando = { start: this.startGlissandoX, stop: abselem };
					this.startGlissandoX = undefined;
					break;
			}
		}
		if (diminuendo) {
			voice.addOther(new CrescendoElem(diminuendo.start, diminuendo.stop, ">", positioning));
		}
		if (crescendo) {
			voice.addOther(new CrescendoElem(crescendo.start, crescendo.stop, "<", positioning));
		}
		if (glissando) {
			voice.addOther(new GlissandoElem(glissando.start, glissando.stop));
		}
	}

	createDecoration(voice: VoiceElement, decoration: string[], pitch: number, width: number, abselem: AbsoluteElement, roomtaken: number, dir: StemDirection | undefined, minPitch: number, positioning: NotePositioning | undefined, hasVocals: boolean, accentAbove: boolean): void {
		if (!positioning)
			positioning = { ornamentPosition: 'above', volumePosition: hasVocals ? 'above' : 'below', dynamicPosition: hasVocals ? 'above' : 'below' };
		// These decorations don't affect the placement of other decorations
		volumeDecoration(voice, decoration, abselem, positioning.volumePosition);
		this.dynamicDecoration(voice, decoration, abselem, positioning.dynamicPosition);
		compoundDecoration(decoration, width, abselem, dir);

		// treat staccato, accent, and tenuto first (may need to shift other markers)
		const yPos = closeDecoration(voice, decoration, pitch, width, abselem, roomtaken, dir, minPitch, accentAbove);
		// yPos is an object containing 'above' and 'below'. That is the placement of the next symbol on either side.

		yPos.above = Math.max(yPos.above, this.minTop);
		yPos.below = Math.min(yPos.below, minPitch);
		stackedDecoration(decoration, width, abselem, yPos, positioning.ornamentPosition, this.minTop, minPitch, accentAbove);
		//if (hasOne) {
			//			abselem.top = Math.max(yPos.above + 3, abselem.top); // TODO-PER: Not sure why we need this fudge factor.
		//}
		leftDecoration(decoration, abselem, roomtaken);
	}
}

function closeDecoration(voice: VoiceElement, decoration: string[], pitch: number, width: number, abselem: AbsoluteElement, roomtaken: number, dir: StemDirection | undefined, minPitch: number, accentAbove: boolean): DecorationY {
	let yPos: number | undefined;
	for (const dec of decoration) {
		if (dec === "staccato" || dec === "tenuto" || (dec === "accent" && !accentAbove)) {
			let symbol = "scripts." + dec;
			if (dec === "accent") symbol = "scripts.sforzato";
			if (yPos === undefined)
				yPos = (dir === "down") ? pitch + 2 : minPitch - 2;
			else
				yPos = (dir === "down") ? yPos + 2 : yPos - 2;
			if (dec === "accent") {
				// Always place the accent three pitches away, no matter whether that is a line or space.
				if (dir === "up") yPos--;
				else yPos++;
			} else {
				// don't place on a stave line. The stave lines are 2,4,6,8,10
				switch (yPos) {
					case 2:
					case 4:
					case 6:
					case 8:
					case 10:
						if (dir === "up") yPos--;
						else yPos++;
						break;
				}
			}
			if (pitch > 9) yPos++; // take up some room of those that are above
			let deltaX = width / 2;
			if (glyphs.getSymbolAlign(symbol) !== "center") {
				deltaX -= (glyphs.getSymbolWidth(symbol) / 2);
			}
			abselem.addFixedX(new RelativeElement(symbol, deltaX, glyphs.getSymbolWidth(symbol), yPos));
		}
		if (dec === "slide" && abselem.heads[0]) {
			let yPos2 = abselem.heads[0].pitch as number;
			yPos2 -= 2; // TODO-PER: not sure what this fudge factor is.
			const blank1 = new RelativeElement("", -roomtaken - 15, 0, yPos2 - 1);
			const blank2 = new RelativeElement("", -roomtaken - 5, 0, yPos2 + 1);
			abselem.addFixedX(blank1);
			abselem.addFixedX(blank2);
			// Adding them to the element gave them their parent.
			voice.addOther(new TieElem({ anchor1: blank1 as TieAnchor, anchor2: blank2 as TieAnchor, fixedY: true }));
		}
	}
	if (yPos === undefined)
		yPos = pitch;

	// The element has its extent by now; for a rest-like element without one the result is NaN, as it always was.
	return { above: yPos, below: abselem.bottom as number };
}

function volumeDecoration(voice: VoiceElement, decoration: string[], abselem: AbsoluteElement, positioning: string | undefined): void {
	for (const dec of decoration) {
		switch (dec) {
			case "p":
			case "mp":
			case "pp":
			case "ppp":
			case "pppp":
			case "f":
			case "ff":
			case "fff":
			case "ffff":
			case "sfz":
			case "mf": {
				const elem = new DynamicDecoration(abselem, dec, positioning);
				voice.addOther(elem);
			}
		}
	}
}

function compoundDecoration(decoration: string[], width: number, abselem: AbsoluteElement, dir: StemDirection | undefined): void {
	// The pitch of a head; a head always has one when it is made for a note.
	function headPitch(head: RelativeElement | undefined): number {
		return (head as RelativeElement).pitch as number;
	}
	function highestPitch(): number {
		if (abselem.heads.length === 0)
			return 10;	// TODO-PER: I don't know if this can happen, but we'll return the top of the staff if so.
		let pitch = headPitch(abselem.heads[0]);
		for (const head of abselem.heads.slice(1))
			pitch = Math.max(pitch, headPitch(head));
		return pitch;
	}
	function lowestPitch(): number {
		if (abselem.heads.length === 0)
			return 2;	// TODO-PER: I don't know if this can happen, but we'll return the bottom of the staff if so.
		let pitch = headPitch(abselem.heads[0]);
		for (const head of abselem.heads.slice(1))
			pitch = Math.min(pitch, headPitch(head));
		return pitch;
	}
	function compoundDecoration(symbol: string, count: number): void {
		let placement = (dir === 'down') ? lowestPitch() + 1 : highestPitch() + 9;
		if (dir !== 'down' && count === 1)
			placement--;
		let deltaX = width / 2;
		deltaX += (dir === 'down') ? -5 : 3;
		for (let i = 0; i < count; i++) {
			placement -= 1;
			abselem.addFixedX(new RelativeElement(symbol, deltaX, glyphs.getSymbolWidth(symbol), placement));
		}
	}

	for (const dec of decoration) {
		switch (dec) {
			case "/": compoundDecoration("flags.ugrace", 1); break;
			case "//": compoundDecoration("flags.ugrace", 2); break;
			case "///": compoundDecoration("flags.ugrace", 3); break;
			case "////": compoundDecoration("flags.ugrace", 4); break;
		}
	}
};

function stackedDecoration(decoration: string[], width: number, abselem: AbsoluteElement, yPos: DecorationY, positioning: DecorationPlacement | undefined, minTop: number, minBottom: number, accentAbove: boolean): boolean {
	function incrementPlacement(placement: DecorationPlacement | undefined, height: number): void {
		if (placement === 'above')
			yPos.above += height;
		else
			yPos.below -= height;
	}
	function getPlacement(placement: DecorationPlacement | undefined): number {
		let y: number;
		if (placement === 'above') {
			y = yPos.above;
			if (y < minTop)
				y = minTop;
		} else {
			y = yPos.below;
			if (y > minBottom)
				y = minBottom;
		}
		return y;
	}
	function textDecoration(text: string, placement: DecorationPlacement | undefined, anchor: string): RelativeElement {
		const y = getPlacement(placement);
		const textFudge = 2;
		const textHeight = 5;
		// TODO-PER: Get the height of the current font and use that for the thickness.
		const elem = new RelativeElement(text, width / 2, 0, y + textFudge, { type: "decoration", klass: 'ornament', thickness: 3, anchor: anchor })
		abselem.addFixedX(elem);

		incrementPlacement(placement, textHeight);
		return elem
	}
	function symbolDecoration(symbol: string, placement: DecorationPlacement | undefined): void {
		let deltaX = width / 2;
		if (glyphs.getSymbolAlign(symbol) !== "center") {
			deltaX -= (glyphs.getSymbolWidth(symbol) / 2);
		}
		const height = glyphs.symbolHeightInPitches(symbol) + 1; // adding a little padding so nothing touches.
		let y = getPlacement(placement);
		y = (placement === 'above') ? y + height / 2 : y - height / 2;// Center the element vertically.
		abselem.addFixedX(new RelativeElement(symbol, deltaX, glyphs.getSymbolWidth(symbol), y, { klass: 'ornament', thickness: glyphs.symbolHeightInPitches(symbol), position: placement }));

		incrementPlacement(placement, height);
	}

	const symbolList = {
		"+": "scripts.stopped",
		"open": "scripts.open",
		"snap": "scripts.snap",
		"wedge": "scripts.wedge",
		"thumb": "scripts.thumb",
		"shortphrase": "scripts.shortphrase",
		"mediumphrase": "scripts.mediumphrase",
		"longphrase": "scripts.longphrase",
		"trill": "scripts.trill",
		"trillh": "scripts.trill",
		"roll": "scripts.roll",
		"irishroll": "scripts.roll",
		"marcato": "scripts.umarcato",
		"dmarcato": "scripts.dmarcato",
		"umarcato": "scripts.umarcato",
		"turn": "scripts.turn",
		"uppermordent": "scripts.prall",
		"pralltriller": "scripts.prall",
		"mordent": "scripts.mordent",
		"lowermordent": "scripts.mordent",
		"downbow": "scripts.downbow",
		"upbow": "scripts.upbow",
		"fermata": "scripts.ufermata",
		"invertedfermata": "scripts.dfermata",
		"breath": ",",
		"coda": "scripts.coda",
		"segno": "scripts.segno"
	};

	let hasOne = false;
	for (const dec of decoration) {
		switch (dec) {
			case "0":
			case "1":
			case "2":
			case "3":
			case "4":
			case "5":
			case "D.C.":
			case "D.S.":
				textDecoration(dec, positioning, 'middle');
				hasOne = true;
				break;
			case "D.C.alcoda":
				textDecoration("D.C. al coda", positioning, 'end');
				hasOne = true;
				break;
			case "D.C.alfine":
				textDecoration("D.C. al fine", positioning, 'end');
				hasOne = true;
				break;
			case "D.S.alcoda":
				textDecoration("D.S. al coda", positioning, 'end');
				hasOne = true;
				break;
			case "D.S.alfine":
				textDecoration("D.S. al fine", positioning, 'end');
				hasOne = true;
				break;
			case "fine":
				textDecoration("FINE", positioning, 'middle');
				hasOne = true;
				break;
			case "dacapo":
				textDecoration("Da Capo", positioning, 'end');
				hasOne = true;
				break;
			case "dacoda": {
				const saveYpos = yPos.above
				const elem = textDecoration("Da", positioning, 'end');
				elem.dx -= 12 // bump it to the left of the coda sign
				// The text element has an extent and a pitch, so the sums are numbers.
				elem.top = (elem.top as number) + 1.2 // center the text with the coda sign
				elem.bottom = (elem.bottom as number) + 1.2
				elem.pitch = (elem.pitch as number) + 1.2
				yPos.above = saveYpos
				symbolDecoration(symbolList['coda'], positioning);
				hasOne = true;
			}
				break;
			case "+":
			case "open":
			case "snap":
			case "wedge":
			case "thumb":
			case "shortphrase":
			case "mediumphrase":
			case "longphrase":
			case "trill":
			case "trillh":
			case "roll":
			case "irishroll":
			case "marcato":
			case "dmarcato":
			case "turn":
			case "uppermordent":
			case "pralltriller":
			case "mordent":
			case "lowermordent":
			case "downbow":
			case "upbow":
			case "fermata":
			case "breath":
			case "umarcato":
			case "coda":
			case "segno":
				symbolDecoration(symbolList[dec], positioning);
				hasOne = true;
				break;
			case "invertedfermata":
				symbolDecoration(symbolList[dec], 'below');
				hasOne = true;
				break;
			case "mark":
				abselem.klass = "mark";
				break;
			case "accent":
				if (accentAbove) {
					symbolDecoration("scripts.sforzato", positioning);
					hasOne = true;
				}
				break;	
		}
	}
	return hasOne;
}

function leftDecoration(decoration: string[], abselem: AbsoluteElement, roomtaken: number): void {
	for (const dec of decoration) {
		switch (dec) {
			case "arpeggio":
				// The arpeggio symbol is the height of a note (that is, two Y units). This stacks as many as we need to go from the
				// top note to the bottom note. The arpeggio should also be a little taller than the stacked notes, so there is an extra
				// one drawn and it is offset by half of a note height (that is, one Y unit).
				for (let j = (abselem.abcelem.minpitch as number) - 1; j <= (abselem.abcelem.maxpitch as number); j += 2) {
					abselem.addExtra(
						new RelativeElement(
							"scripts.arpeggio",
							-glyphs.getSymbolWidth("scripts.arpeggio") * 2 - roomtaken,
							0,
							j + 2,
							{ klass: 'ornament', thickness: glyphs.symbolHeightInPitches("scripts.arpeggio") }
						)
					);
				}
				break;
		}
	}
}

function firstNote(els: AbsoluteElement[]): AbsoluteElement | null {
	for (const el of els) {
		if (el.abcelem.pitches)
			return el
	}
	return null
}

function lastNote(els: AbsoluteElement[]): AbsoluteElement | undefined {
	// The end point doesn't need to be a note - we end at the end of the line
	return els[els.length-1]
}

export default Decoration;
