// abc_abstract_engraver.js: Creates a data structure suitable for printing a line of abc

import type { TieAnchor } from './elements/tie-element.ts';
import type { AccidentalSlots } from './create-note-head.ts';
import type { PlacedRelativeElement } from './elements/relative-element.ts';
import type { ChordItem } from './add-chord.ts';
import type { ChordSymbol, GraceNote, LyricSyllable, MeterValue, NoteHeadType, NotePitch, NoteRest, PercMapEntry, Staff, Voice, VoiceItem, VoiceItemBar, VoiceItemNote } from '../../data/model.ts';
import type GetTextSize from '../helpers/get-text-size.ts';
import AbsoluteElement from './elements/absolute-element.ts';
import type { EngravedItem } from './elements/absolute-element.ts';
import BeamElem from './elements/beam-element.ts';
import BraceElem from './elements/brace-element.ts';
import createClef from './create-clef.ts';
import createKeySignature from './create-key-signature.ts';
import createNoteHead from './create-note-head.ts';
import createTimeSignature from './create-time-signature.ts';
import Decoration from './decoration.ts';
import EndingElem from './elements/ending-element.ts';
import glyphs from './glyphs.ts';
import RelativeElement from './elements/relative-element.ts';
import type { StemDirection } from './elements/relative-element.ts';
import spacing from '../helpers/spacing.ts';
import StaffGroupElement from './elements/staff-group-element.ts';
import TempoElement from './elements/tempo-element.ts';
import type { EngravedTempo } from './elements/tempo-element.ts';
import TieElem from './elements/tie-element.ts';
import TripletElem from './elements/triplet-element.ts';
import VoiceElement from './elements/voice-element.ts';
import addChord from './add-chord.ts';
import pitchesToPerc from '../../synth/pitches-to-perc.js';

import parseCommon from '../../parse/abc_common.ts';

/** The last of a list that is known not to be empty. */
function lastOf<T>(list: T[]): T {
	return list[list.length - 1] as T;
}

function getDuration(elem: { duration?: number }): number {
	let d = 0;
	if (elem.duration) {
		d = elem.duration;
	}
	return d;
}

let hint = false;

/** The glyph for each duration, as `-durlog`, or "nostem", "multi". */
type GlyphTable = Record<string, string>;

/** What addNoteToAbcElement made. */
interface AddedNote {
	noteHead: RelativeElement | undefined;
	roomTaken: number;
	roomTakenRight: number;
	min: number | undefined;
	additionalLedgers: number[];
	dir: StemDirection;
	symbolWidth: number;
}

/** What addRestToAbsElement made. */
interface AddedRest {
	noteHead: RelativeElement | undefined;
	roomTaken: number | undefined;
	roomTakenRight: number | undefined;
}

const chartable: {
	rest: GlyphTable;
	note: GlyphTable;
	rhythm: GlyphTable;
	x: GlyphTable;
	harmonic: GlyphTable;
	triangle: GlyphTable;
	uflags: GlyphTable;
	dflags: GlyphTable;
	/** The head styles that a note can ask for by name. */
	[style: string]: GlyphTable | undefined;
} = {
	rest: { 0: "rests.whole", 1: "rests.half", 2: "rests.quarter", 3: "rests.8th", 4: "rests.16th", 5: "rests.32nd", 6: "rests.64th", 7: "rests.128th", "multi": "rests.multimeasure" },
	note: { "-1": "noteheads.dbl", 0: "noteheads.whole", 1: "noteheads.half", 2: "noteheads.quarter", 3: "noteheads.quarter", 4: "noteheads.quarter", 5: "noteheads.quarter", 6: "noteheads.quarter", 7: "noteheads.quarter", 'nostem': "noteheads.quarter" },
	rhythm: { "-1": "noteheads.slash.whole", 0: "noteheads.slash.whole", 1: "noteheads.slash.whole", 2: "noteheads.slash.quarter", 3: "noteheads.slash.quarter", 4: "noteheads.slash.quarter", 5: "noteheads.slash.quarter", 6: "noteheads.slash.quarter", 7: "noteheads.slash.quarter", nostem: "noteheads.slash.nostem" },
	x: { "-1": "noteheads.indeterminate", 0: "noteheads.indeterminate", 1: "noteheads.indeterminate", 2: "noteheads.indeterminate", 3: "noteheads.indeterminate", 4: "noteheads.indeterminate", 5: "noteheads.indeterminate", 6: "noteheads.indeterminate", 7: "noteheads.indeterminate", nostem: "noteheads.indeterminate" },
	harmonic: { "-1": "noteheads.harmonic.quarter", 0: "noteheads.harmonic.quarter", 1: "noteheads.harmonic.quarter", 2: "noteheads.harmonic.quarter", 3: "noteheads.harmonic.quarter", 4: "noteheads.harmonic.quarter", 5: "noteheads.harmonic.quarter", 6: "noteheads.harmonic.quarter", 7: "noteheads.harmonic.quarter", nostem: "noteheads.harmonic.quarter" },
	triangle: { "-1": "noteheads.triangle.quarter", 0: "noteheads.triangle.quarter", 1: "noteheads.triangle.quarter", 2: "noteheads.triangle.quarter", 3: "noteheads.triangle.quarter", 4: "noteheads.triangle.quarter", 5: "noteheads.triangle.quarter", 6: "noteheads.triangle.quarter", 7: "noteheads.triangle.quarter", nostem: "noteheads.triangle.quarter" },
	uflags: { 3: "flags.u8th", 4: "flags.u16th", 5: "flags.u32nd", 6: "flags.u64th" },
	dflags: { 3: "flags.d8th", 4: "flags.d16th", 5: "flags.d32nd", 6: "flags.d64th" }
};

/** What the engraver reads from the tune's formatting and the controller. */
export interface EngraverOptions {
	bagpipes?: boolean | undefined;
	flatbeams?: boolean | undefined;
	graceSlurs?: boolean | undefined;
	percmap?: Record<string, PercMapEntry> | undefined;
	initialClef?: boolean | undefined;
	jazzchords?: boolean | undefined;
	accentAbove?: boolean | undefined;
	germanAlphabet?: boolean | undefined;
	/** The controller passes it, but the engraver does not use it. */
	timeBasedLayout?: unknown;
}

/** The stem direction the engraver is using; "none" comes from `!stem=none!`. */
type EngraverStemDir = StemDirection | null | undefined;

/** A group of notes that are beamed together; `el_type` tells it from a voice item. */
type BeamGroup = VoiceItemNote[] & { el_type?: undefined };

/** What a voice item that is drawn needs: the item, or an array of beamed notes. */
type VoiceElem = VoiceItem | BeamGroup;

class AbstractEngraver {
	declare decoration: Decoration;
	declare getTextSize: GetTextSize;
	declare tuneNumber: number;
	declare isBagpipes: boolean | undefined;
	declare flatBeams: boolean | undefined;
	declare graceSlurs: boolean | undefined;
	declare percmap: Record<string, PercMapEntry> | undefined;
	declare initialClef: boolean | undefined;
	declare jazzchords: boolean;
	declare accentAbove: boolean;
	declare germanAlphabet: boolean;
	declare slurs: Record<string, TieElem>;
	declare ties: TieElem[];
	declare voiceScale: number;
	declare voiceColor: string | undefined;
	declare slursbyvoice: Record<string, Record<string, TieElem>>;
	declare tiesbyvoice: Record<string, TieElem[]>;
	declare endingsbyvoice: Record<string, EndingElem | null | undefined>;
	declare scaleByVoice: Record<string, number>;
	declare colorByVoice: Record<string, string>;
	declare tripletmultiplier: number;
	declare abcline: VoiceItem[] | undefined;
	declare accidentalSlot: undefined;
	declare accidentalshiftx: undefined;
	declare dotshiftx: undefined;
	declare hasVocals: boolean;
	declare minY: number | undefined;
	declare partstartelem: EndingElem | null | undefined;
	declare startlimitelem: AbsoluteElement | undefined;
	declare stemdir: EngraverStemDir;
	declare stemHeight: number;
	declare tempoSet: boolean;
	/** Set by the controller, and from the meter of a staff. */
	declare measureLength: number;
	declare triplet: TripletElem | null | undefined;
	/** The head style of `!style=!`; deleted when it is normal. */
	declare style?: NoteHeadType;
	declare tiesSave: TieElem[];
	declare slursSave: Record<string, TieElem>;
	declare slursbyvoiceSave: Record<string, Record<string, TieElem>>;
	declare tiesbyvoiceSave: Record<string, TieElem[]>;

	constructor(getTextSize: GetTextSize, tuneNumber: number, options: EngraverOptions) {
		this.decoration = new Decoration();
		this.getTextSize = getTextSize;
		this.tuneNumber = tuneNumber;
		this.isBagpipes = options.bagpipes;
		this.flatBeams = options.flatbeams;
		this.graceSlurs = options.graceSlurs;
		this.percmap = options.percmap;
		this.initialClef = options.initialClef
		this.jazzchords = !!options.jazzchords
		this.accentAbove = !!options.accentAbove
		this.germanAlphabet = !!options.germanAlphabet
		this.reset();
	}

	reset(): void {
		this.slurs = {};
		this.ties = [];
		this.voiceScale = 1;
		this.voiceColor = undefined;
		this.slursbyvoice = {};
		this.tiesbyvoice = {};
		this.endingsbyvoice = {};
		this.scaleByVoice = {};
		this.colorByVoice = {};
		this.tripletmultiplier = 1;

		this.abcline = undefined;
		this.accidentalSlot = undefined;
		this.accidentalshiftx = undefined;
		this.dotshiftx = undefined;
		this.hasVocals = false;
		this.minY = undefined;
		this.partstartelem = undefined;
		this.startlimitelem = undefined;
		this.stemdir = undefined;
	}

	setStemHeight(heightInPixels: number): void {
		this.stemHeight = Math.round(heightInPixels * 10 / spacing.STEP) / 10;
	}

	getCurrentVoiceId(s: number, v: number): string {
		return "s" + s + "v" + v;
	}

	pushCrossLineElems(s: number, v: number): void {
		this.slursbyvoice[this.getCurrentVoiceId(s, v)] = this.slurs;
		this.tiesbyvoice[this.getCurrentVoiceId(s, v)] = this.ties;
		this.endingsbyvoice[this.getCurrentVoiceId(s, v)] = this.partstartelem;
		this.scaleByVoice[this.getCurrentVoiceId(s, v)] = this.voiceScale;
		if (this.voiceColor)
			this.colorByVoice[this.getCurrentVoiceId(s, v)] = this.voiceColor;
	}

	popCrossLineElems(s: number, v: number): void {
		this.slurs = this.slursbyvoice[this.getCurrentVoiceId(s, v)] || {};
		this.ties = this.tiesbyvoice[this.getCurrentVoiceId(s, v)] || [];
		this.partstartelem = this.endingsbyvoice[this.getCurrentVoiceId(s, v)];
		const scale = this.scaleByVoice[this.getCurrentVoiceId(s, v)];
		this.voiceScale = scale === undefined ? 1 : scale;
		this.voiceColor = this.colorByVoice[this.getCurrentVoiceId(s, v)];
	}

	containsLyrics(staves: Staff[]): void {
		for (const staff of staves) {
			for (const staffVoice of staff.voices) {
				for (const el of staffVoice) {
					if (el.el_type === 'note' && el.lyric) {
						// We just want to see if there are vocals below the music to know where to put the dynamics.
						if (!el.positioning || el.positioning.vocalPosition === 'below')
							this.hasVocals = true;
						return;
					}
				}
			}
		}
	}

	createABCLine(staffs: Staff[], tempo: EngravedTempo | undefined, l: number): StaffGroupElement {
		this.minY = 2; // PER: This will be the lowest that any note reaches. It will be used to set the dynamics row.
		// See if there are any lyrics on this line.
		this.containsLyrics(staffs);
		const staffgroup = new StaffGroupElement(this.getTextSize);
		this.tempoSet = false;
		for (const [s, staff] of staffs.entries()) {
			if (hint)
				this.restoreState();
			hint = false;
			this.createABCStaff(staffgroup, staff, tempo, s, l);
		}
		return staffgroup;
	}

	createABCStaff(staffgroup: StaffGroupElement, abcstaff: Staff, tempo: EngravedTempo | undefined, s: number, l: number): void {
		// If the tempo is passed in, then the first element should get the tempo attached to it.
		staffgroup.getTextSize.updateFonts(abcstaff);
		for (let v = 0; v < abcstaff.voices.length; v++) {
			const voice = new VoiceElement(v, abcstaff.voices.length);
			if (v === 0) {
				voice.barfrom = (abcstaff.connectBarLines === "start" || abcstaff.connectBarLines === "continue");
				voice.barto = (abcstaff.connectBarLines === "continue" || abcstaff.connectBarLines === "end");
			} else {
				voice.duplicate = true; // bar lines and other duplicate info need not be created
			}
			const title = abcstaff.title?.[v];
			if (title) {
				voice.header = title.replace(/\\n/g, "\n");
				voice.headerPosition = 6 + staffgroup.getTextSize.baselineToCenter(voice.header, "voicefont", 'staff-extra voice-name', v, abcstaff.voices.length) / spacing.STEP;
			}
			if (abcstaff.clef.type === "perc")
				voice.isPercussion = true;
			const clef = (!this.initialClef || l === 0) && createClef(abcstaff.clef, this.tuneNumber);
			if (clef) {
				if (v === 0 && abcstaff.barNumber) {
					this.addMeasureNumber(abcstaff.barNumber, clef);
				}
				voice.addChild(clef);
				this.startlimitelem = clef; // limit ties here
			}
			const keySig = createKeySignature(abcstaff.key, this.tuneNumber);
			if (keySig) {
				voice.addChild(keySig);
				this.startlimitelem = keySig; // limit ties here
			}
			if (abcstaff.meter) {
				if (abcstaff.meter.type === 'specified') {
					// A specified meter has at least one fraction; the denominator may be missing, as in M:3.
					const first = (abcstaff.meter.value as MeterValue[])[0] as MeterValue;
					this.measureLength = Number(first.num) / Number(first.den);
				} else
					this.measureLength = 1;
				const ts = createTimeSignature(abcstaff.meter, this.tuneNumber);
				voice.addChild(ts);
				this.startlimitelem = ts; // limit ties here
			}
			if (voice.duplicate)
				voice.children = []; // we shouldn't reprint the above if we're reusing the same staff. We just created them to get the right spacing.
			// Every voice of the staff has its items; the loop is over them.
			const voiceItems = abcstaff.voices[v] as Voice;
			const staffLines = abcstaff.clef.stafflines || abcstaff.clef.stafflines === 0 ? abcstaff.clef.stafflines : 5;
			staffgroup.addVoice(voice, s, staffLines);
			const isSingleLineStaff = staffLines === 1;
			this.createABCVoice(voiceItems, tempo, s, v, isSingleLineStaff, voice);
			staffgroup.setStaffLimits(voice);
			if (v === 0) {
				// only do brace and bracket processing on the first voice, otherwise it would be done twice.
				if (abcstaff.brace === "start" || (!staffgroup.brace && abcstaff.brace)) {
					if (!staffgroup.brace)
						staffgroup.brace = [];
					staffgroup.brace.push(new BraceElem(voice, "brace"));
				} else if (abcstaff.brace === "end" && staffgroup.brace) {
					lastOf(staffgroup.brace).setBottomStaff(voice);
				} else if (abcstaff.brace === "continue" && staffgroup.brace) {
					lastOf(staffgroup.brace).continuing(voice);
				}
				if (abcstaff.bracket === "start" || (!staffgroup.bracket && abcstaff.bracket)) {
					if (!staffgroup.bracket)
						staffgroup.bracket = [];
					staffgroup.bracket.push(new BraceElem(voice, "bracket"));
				} else if (abcstaff.bracket === "end" && staffgroup.bracket) {
					lastOf(staffgroup.bracket).setBottomStaff(voice);
				} else if (abcstaff.bracket === "continue" && staffgroup.bracket) {
					lastOf(staffgroup.bracket).continuing(voice);
				}
			}
		}
	}

	createABCVoice(abcline: Voice, tempo: EngravedTempo | undefined, s: number, v: number, isSingleLineStaff: boolean, voice: VoiceElement): void {
		this.popCrossLineElems(s, v);
		this.stemdir = (this.isBagpipes) ? "down" : null;
		this.abcline = abcline;
		if (this.partstartelem) {
			this.partstartelem = new EndingElem("", null, null);
			voice.addOther(this.partstartelem);
		}
		const voiceNumber = voice.voicetotal < 2 ? -1 : voice.voicenumber;
		for (const slur in this.slurs) {
			if (Object.hasOwn(this.slurs, slur)) {
				// this is already a slur element, but it was created for the last line, so recreate it.
				const old = this.slurs[slur] as TieElem;
				const recreated = new TieElem({ voiceNumber: voiceNumber, stemDir: old.stemDir, style: old.dotted });
				this.slurs[slur] = recreated;
				if (hint) recreated.setHint();
				voice.addOther(recreated);
			}
		}
		for (const [i, old] of this.ties.entries()) {
			// this is already a tie element, but it was created for the last line, so recreate it.
			const recreated = new TieElem({ stemDir: old.stemDir, voiceNumber: voiceNumber, style: old.dotted });
			this.ties[i] = recreated;
			if (hint) recreated.setHint();
			voice.addOther(recreated);
		}

		for (const item of this.abcline as EngravedItem[]) {
			setAveragePitch(item);
			// Only notes have a pitch, so this is NaN once the line has anything else; nothing reads it.
			this.minY = Math.min(item.minpitch as number, this.minY as number);
		}

		const isFirstStaff = (s === 0);
		let pos = 0;
		while (pos < this.abcline.length) {
			const ret = getBeamGroup(this.abcline, pos);
			const abselems = this.createABCElement(isFirstStaff, isSingleLineStaff, voice, ret.elem);
			if (abselems) {
				for (const abselem of abselems) {
					if (!this.tempoSet && tempo && !tempo.suppress) {
						this.tempoSet = true;
						const tempoElement = new AbsoluteElement(tempo, 0, 0, "tempo", this.tuneNumber, {});
						tempoElement.addFixedX(new TempoElement(tempo, this.tuneNumber, createNoteHead));
						voice.addChild(tempoElement);
					}
					voice.addChild(abselem);
				}
			}
			pos += ret.count;
		}
		this.decoration.endLine(voice)
		this.pushCrossLineElems(s, v);
	}

	saveState(): void {
		this.tiesSave = parseCommon.cloneArray(this.ties);
		this.slursSave = parseCommon.cloneHashOfHash(this.slurs);
		this.slursbyvoiceSave = parseCommon.cloneHashOfHash(this.slursbyvoice);
		this.tiesbyvoiceSave = parseCommon.cloneHashOfArrayOfHash(this.tiesbyvoice);
	}

	restoreState(): void {
		this.ties = parseCommon.cloneArray(this.tiesSave);
		this.slurs = parseCommon.cloneHashOfHash(this.slursSave);
		this.slursbyvoice = parseCommon.cloneHashOfHash(this.slursbyvoiceSave);
		this.tiesbyvoice = parseCommon.cloneHashOfArrayOfHash(this.tiesbyvoiceSave);
	}

	// return an array of AbsoluteElement
	createABCElement(isFirstStaff: boolean, isSingleLineStaff: boolean, voice: VoiceElement, elem: VoiceElem): AbsoluteElement[] | null {
		let elemset: AbsoluteElement[] = [];
		switch (elem.el_type) {
			case undefined:
				// it is undefined if we were passed an array in - an array means a set of notes that should be beamed together.
				elemset = this.createBeam(isSingleLineStaff, voice, elem);
				break;
			case "note":
				elemset[0] = this.createNote(elem, false, isSingleLineStaff, voice);
				if (this.triplet && this.triplet.isClosed()) {
					voice.addOther(this.triplet);
					this.triplet = null;
					this.tripletmultiplier = 1;
				}
				break;
			case "bar":
				elemset[0] = this.createBarLine(voice, elem, isFirstStaff);
				if (voice.duplicate) elemset[0].invisible = true;
				//	  elemset[0].addChild(writeMeasureWidth(voice));
				break;
			case "meter":
				elemset[0] = createTimeSignature(elem, this.tuneNumber);
				this.startlimitelem = elemset[0]; // limit ties here
				if (voice.duplicate) elemset[0].invisible = true;
				break;
			case "clef":
				{
					const abselem = createClef(elem, this.tuneNumber);
					if (!abselem) return null;
					elemset[0] = abselem;
					if (voice.duplicate) abselem.invisible = true;
				}
				break;
			case "key": {
				const absKey = createKeySignature(elem, this.tuneNumber);
				if (absKey) {
					elemset[0] = absKey;
					this.startlimitelem = absKey; // limit ties here
					if (voice.duplicate) absKey.invisible = true;
				}
				break;
			}
			case "stem":
				this.stemdir = elem.direction === "auto" ? undefined : elem.direction;
				break;
			case "part": {
				const abselem = new AbsoluteElement(elem, 0, 0, 'part', this.tuneNumber);
				const dim = this.getTextSize.calc(elem.title as string, 'partsfont', "part");
				abselem.addFixedX(new RelativeElement(elem.title, 0, 0, undefined, { type: "part", height: dim.height / spacing.STEP }));
				elemset[0] = abselem;
				break;
			}
			case "tempo": {
				// MAE 20 Nov 2025 For %%printtempo after initial header
				const abselem3 = new AbsoluteElement(elem, 0, 0, 'tempo', this.tuneNumber);
				if (!elem.suppress){
					abselem3.addFixedX(new TempoElement(elem, this.tuneNumber, createNoteHead));
				}
				elemset[0] = abselem3;
				break;
			}
			case "style":
				if (elem.head === "normal")
					delete this.style;
				else
					this.style = elem.head;
				break;
			case "hint":
				hint = true;
				this.saveState();
				break;
			case "midi":
				// This has no effect on the visible music, so just skip it.
				break;
			case "scale":
				this.voiceScale = elem.size;
				break;
			case "color":
				this.voiceColor = elem.color;
				voice.color = this.voiceColor;
				break;

			default: {
				const abselem2 = new AbsoluteElement(elem, 0, 0, 'unsupported', this.tuneNumber);
				abselem2.addFixed(new RelativeElement("element type " + elem.el_type, 0, 0, undefined, { type: "debug" }));
				elemset[0] = abselem2;
			}
		}

		return elemset;
	}

	createBeam(isSingleLineStaff: boolean, voice: VoiceElement, elems: VoiceItemNote[]): AbsoluteElement[] {
		const abselemset: AbsoluteElement[] = [];

		const beamelem = new BeamElem(this.stemHeight * this.voiceScale, this.stemdir, this.flatBeams, elems[0]);
		if (hint) beamelem.setHint();
		for (const elem of elems) {
			// Do a first pass to figure out the stem direction before creating the notes, so that staccatos and other decorations can be placed correctly.
			beamelem.runningDirection(elem)
		}
		beamelem.setStemDirection()
		const tempStemDir = this.stemdir
		this.stemdir = beamelem.stemsUp ? 'up' : 'down'
		for (const elem of elems) {
			const abselem = this.createNote(elem, true, isSingleLineStaff, voice);
			abselemset.push(abselem);
			beamelem.add(abselem);
			if (this.triplet && this.triplet.isClosed()) {
				voice.addOther(this.triplet);
				this.triplet = null;
				this.tripletmultiplier = 1;
			}
		}
		beamelem.calcDir();
		voice.addBeam(beamelem);
		this.stemdir = tempStemDir
		return abselemset;
	}

	addGraceNotes(elem: VoiceItemNote & { gracenotes: GraceNote[] }, voice: VoiceElement, abselem: AbsoluteElement, notehead: RelativeElement | undefined, stemHeight: number, isBagpipes: boolean | undefined, roomtaken: number): number {
		const gracescale = 3 / 5;
		const graceScaleStem = 3.5 / 5; // TODO-PER: empirically found constant.
		stemHeight = Math.round(stemHeight * graceScaleStem);
		let gracebeam: BeamElem | null = null;
		let flag: string | null | undefined;

		if (elem.gracenotes.length > 1) {
			gracebeam = new BeamElem(stemHeight, "grace", isBagpipes);
			if (hint) gracebeam.setHint();
			gracebeam.mainNote = abselem;	// this gives us a reference back to the note this is attached to so that the stems can be attached somewhere.
		}

		let i;
		const graceoffsets: number[] = [];
		for (i = elem.gracenotes.length - 1; i >= 0; i--) { // figure out where to place each gracenote
			roomtaken += 10;
			graceoffsets[i] = roomtaken;
			if ((elem.gracenotes[i] as GraceNote).accidental) {
				roomtaken += 7;
			}
		}

		for (i = 0; i < elem.gracenotes.length; i++) {
			const gracenote = elem.gracenotes[i] as GraceNote;
			const graceoffset = graceoffsets[i] as number;
			const gracepitch = gracenote.verticalPos;

			flag = (gracebeam) ? null : (chartable['uflags'])[(isBagpipes) ? 5 : 3];
			const accidentalSlot: AccidentalSlots = [];
			const ret = createNoteHead(abselem, "noteheads.quarter", gracenote,
				{ dir: "up", headx: -graceoffset, extrax: -graceoffset, flag: flag, scale: gracescale * this.voiceScale, accidentalSlot: accidentalSlot });
			// A glyph is given, so there is a head.
			const grace = ret.notehead as RelativeElement;
			grace.highestVert = (grace.pitch as number) + stemHeight;
			this.addSlursAndTies(abselem, gracenote, grace, voice, true);

			abselem.addExtra(grace);
			// PER: added acciaccatura slash
			if (gracenote.acciaccatura) {
				const pos = gracenote.verticalPos + 7 * gracescale;        // the same formula that determines the flag position.
				const dAcciaccatura = gracebeam ? 5 : 6;        // just an offset to make it line up correctly.
				abselem.addRight(new RelativeElement("flags.ugrace", -graceoffset + dAcciaccatura, 0, pos, { scalex: gracescale, scaley: gracescale }));
			}
			if (gracebeam) { // give the beam the necessary info
				let graceDuration = gracenote.duration / 2;
				if (isBagpipes) graceDuration /= 2;
				const pseudoabselem = {
					heads: [grace],
					abcelem: { averagepitch: gracepitch, minpitch: gracepitch, maxpitch: gracepitch, duration: graceDuration }
				};
				// The beam reads only the heads and the item from the elements it holds.
				gracebeam.add(pseudoabselem as unknown as AbsoluteElement);
			} else { // draw the stem
				const p1 = gracepitch + 1 / 3 * gracescale;
				const p2 = gracepitch + 7 * gracescale;
				const dx = grace.dx + grace.w;
				const width = -0.6;
				abselem.addExtra(new RelativeElement(null, dx, 0, p1, { "type": "stem", "pitch2": p2, linewidth: width }));
			}
			ledgerLines(abselem, gracepitch, gracepitch, false, glyphs.getSymbolWidth("noteheads.quarter"), [], 'up', grace.dx - 1, 0.6);

			// if this is the first grace note, we might want to start a slur.
			// there is a slur if graceSlurs is specifically set.
			// there is no slur if it is bagpipes.
			// there is not a slur if the element is a spacer or invisible rest.
			const isInvisibleRest = elem.rest && (elem.rest.type === "spacer" || elem.rest.type === "invisible");
			if (i === 0 && !isBagpipes && this.graceSlurs && !isInvisibleRest) {
				// This is the overall slur that is under the grace notes.
				voice.addOther(new TieElem({ anchor1: grace as TieAnchor, anchor2: notehead as TieAnchor | undefined, isGrace: true }));
			}
		}

		if (gracebeam) {
			gracebeam.calcDir();
			voice.addBeam(gracebeam);
		}
		return roomtaken;
	}

	addNoteToAbcElement(abselem: AbsoluteElement, elem: VoiceItemNote & { pitches: NotePitch[] }, dot: number, stemdir: EngraverStemDir, style: string | undefined, zeroDuration: boolean, durlog: number, nostem: boolean, voice: VoiceElement): AddedNote {
		let dotshiftx = 0; // room taken by chords with displaced noteheads which cause dots to shift
		let noteHead: RelativeElement | undefined;
		let roomTaken = 0;
		let roomTakenRight = 0;
		let min: number | undefined;
		let i;
		const additionalLedgers: number[] = [];
		// The accidentalSlot will hold a list of all the accidentals on this chord. Each element is a vertical place,
		// and contains a pitch, which is the last pitch that contains an accidental in that slot. The slots are numbered
		// from closest to the note to farther left. We only need to know the last accidental we placed because
		// we know that the pitches are sorted by now.
		const accidentalSlot: AccidentalSlots = [];
		let symbolWidth = 0;

		let dir: StemDirection = ((elem.averagepitch as number) >= 6) ? "down" : "up";
		if (stemdir) dir = stemdir;

		style = elem.style ? elem.style : style; // get the style of note head.
		if (!style || style === "normal") style = "note";
		let noteSymbol: string | undefined;
		if (zeroDuration)
			noteSymbol = (chartable[style] as GlyphTable).nostem;
		else
			noteSymbol = (chartable[style] as GlyphTable)[-durlog];
		if (!noteSymbol)
			console.log("noteSymbol:", style, durlog, zeroDuration);

		// determine elements of chords which should be shifted
		let p;
		for (p = (dir === "down") ? elem.pitches.length - 2 : 1; (dir === "down") ? p >= 0 : p < elem.pitches.length; p = (dir === "down") ? p - 1 : p + 1) {
			const prev = elem.pitches[(dir === "down") ? p + 1 : p - 1] as NotePitch;
			const curr = elem.pitches[p] as NotePitch;
			const delta = (dir === "down") ? prev.pitch - curr.pitch : curr.pitch - prev.pitch;
			if (delta <= 1 && !prev.printer_shift) {
				curr.printer_shift = (delta) ? "different" : "same";
				if (curr.verticalPos > 11 || curr.verticalPos < 1) {        // PER: add extra ledger line
					additionalLedgers.push(curr.verticalPos - (curr.verticalPos % 2));
				}
				if (dir === "down") {
					roomTaken = glyphs.getSymbolWidth(noteSymbol as string) + 2;
				} else {
					dotshiftx = glyphs.getSymbolWidth(noteSymbol as string) + 2;
				}
			}
		}

		const pp = elem.pitches.length;
		const lastPitch = elem.pitches[pp - 1] as NotePitch;
		let flag: string | null | undefined;
		let hasStem: boolean | undefined;
		for (p = 0; p < elem.pitches.length; p++) {
			const pitch = elem.pitches[p] as NotePitch;

			if (!nostem) {
				if ((dir === "down" && p !== 0) || (dir === "up" && p !== pp - 1)) { // not the stemmed elem of the chord
					flag = null;
				} else {
					flag = (chartable[(dir === "down") ? "dflags" : "uflags"])[-durlog];
				}
			}
			let c: string | undefined;
			if (pitch.style) { // There is a style for the whole group of pitches, but there could also be an override for a particular pitch.
				c = (chartable[pitch.style] as GlyphTable)[-durlog];
			} else if (voice.isPercussion && this.percmap) {
				c = noteSymbol;
				const percHead = this.percmap[pitchesToPerc(pitch) as string];
				if (percHead && percHead.noteHead) {
					const percTable = chartable[percHead.noteHead];
					if (percTable)
						c = percTable[-durlog];
				}
			} else
				c = noteSymbol;
			// The highest position for the sake of placing slurs is itself if the slur is internal. It is the highest position possible if the slur is for the whole chord.
			// If the note is the only one in the chord, then any slur it has counts as if it were on the whole chord.
			pitch.highestVert = pitch.verticalPos;
			const isTopWhenStemIsDown = (stemdir === "up" || dir === "up") && p === 0;
			const isBottomWhenStemIsUp = (stemdir === "down" || dir === "down") && p === pp - 1;
			if (isTopWhenStemIsDown || isBottomWhenStemIsUp) { // place to put slurs if not already on pitches

				if (elem.startSlur || pp === 1) {
					pitch.highestVert = lastPitch.verticalPos;
					if (getDuration(elem) < 1 && (stemdir === "up" || dir === "up"))
						pitch.highestVert += 6;        // If the stem is up, then compensate for the length of the stem
				}
				if (elem.startSlur) {
					if (!pitch.startSlur) pitch.startSlur = []; //TODO possibly redundant, provided array is not optional
					for (i = 0; i < elem.startSlur.length; i++) {
						addIfNotExist(pitch.startSlur, elem.startSlur[i]);
					}
				}

				if (elem.endSlur) {
					pitch.highestVert = lastPitch.verticalPos;
					if (getDuration(elem) < 1 && (stemdir === "up" || dir === "up"))
						pitch.highestVert += 6;        // If the stem is up, then compensate for the length of the stem
					if (!pitch.endSlur) pitch.endSlur = []; //TODO possibly redundant, provided array is not optional
					for (i = 0; i < elem.endSlur.length; i++) {
						addIfNotExist(pitch.endSlur, elem.endSlur[i]);
					}
				}
			}

			hasStem = !nostem && durlog <= -1;
			const chordPos = pp > 1 ? p+1 : null
			const ret = createNoteHead(abselem, c, pitch,
				{ dir: dir, extrax: -roomTaken, flag: flag, dot: dot, dotshiftx: dotshiftx, scale: this.voiceScale, accidentalSlot: accidentalSlot, shouldExtendStem: !stemdir, printAccidentals: !voice.isPercussion, chordPos: chordPos });
			symbolWidth = Math.max(glyphs.getSymbolWidth(c as string), symbolWidth);
			abselem.extraw -= ret.extraLeft;
			noteHead = ret.notehead;
			if (noteHead) {
				this.addSlursAndTies(abselem, pitch, noteHead, voice, false);

				if (elem.gracenotes && elem.gracenotes.length > 0)
					noteHead.bottom = (noteHead.bottom as number) - 1;	 // If there is a tie to the grace notes, leave a little more room for the note to avoid collisions.
				abselem.addHead(noteHead);
			}
			roomTaken += ret.accidentalshiftx;
			roomTakenRight = Math.max(roomTakenRight, ret.dotshiftx);
		}

		// draw stem from the furthest note to a pitch above/below the stemmed note
		if (hasStem) {
			const stemHeight = Math.round(70 * this.voiceScale) / 10;
			let p1 = (dir === "down") ? (elem.minpitch as number) - stemHeight : (elem.minpitch as number) + 1 / 3;
			// PER added stemdir test to make the line meet the note.
			if (p1 > 6 && !stemdir) p1 = 6;
			let p2 = (dir === "down") ? (elem.maxpitch as number) - 1 / 3 : (elem.maxpitch as number) + stemHeight;
			// PER added stemdir test to make the line meet the note.
			if (p2 < 6 && !stemdir) p2 = 6;
			const dx = (dir === "down" || abselem.heads.length === 0) ? 0 : (abselem.heads[0] as RelativeElement).w;
			const width = (dir === "down") ? 1 : -1;
			// TODO-PER-HACK: One type of note head has a different placement of the stem. This should be more generically calculated:
			if (noteHead && noteHead.c === 'noteheads.slash.quarter') {
				if (dir === 'down')
					p2 -= 1;
				else
					p1 += 1;
			}
			if (noteHead && noteHead.c === 'noteheads.triangle.quarter') {
				if (dir === 'down')
					p2 -= 0.7;
				else
					p1 -= 1.2;
			}
			abselem.addRight(new RelativeElement(null, dx, 0, p1, { "type": "stem", "pitch2": p2, linewidth: width, bottom: p1 - 1 }));
			//let RelativeElement = function RelativeElement(c, dx, w, pitch, opt) {
			min = Math.min(p1, p2);
		}
		return { noteHead: noteHead, roomTaken: roomTaken, roomTakenRight: roomTakenRight, min: min, additionalLedgers: additionalLedgers, dir: dir, symbolWidth: symbolWidth };
	}

	addLyric(abselem: AbsoluteElement, elem: VoiceItemNote & { lyric: LyricSyllable[] }, voiceNumber: number): void {
		let lyricStr = "";
		elem.lyric.forEach(function (ly) {
			const div = ly.divider === ' ' ? "" : ly.divider;
			lyricStr += ly.syllable + div + "\n";
		});
		const lyricDim = this.getTextSize.calc(lyricStr, 'vocalfont', "lyric");
		const position = elem.positioning ? elem.positioning.vocalPosition : 'below';
		abselem.addCentered(new RelativeElement(lyricStr, 0, lyricDim.width, undefined, { type: "lyric", position: position, height: lyricDim.height / spacing.STEP, dim: this.getTextSize.attr('vocalfont', "lyric"), voiceNumber: voiceNumber }));
	}

	createNote(elem: VoiceItemNote, nostem: boolean, isSingleLineStaff: boolean, voice: VoiceElement): AbsoluteElement { //stem presence: true for drawing stemless notehead
		let notehead: RelativeElement | undefined;
		// Room needed to the left and to the right of the note. A rest that draws no head leaves them
		// undefined, and the sums below are then NaN, as they always were.
		let roomtaken: number;
		let roomtakenright: number;
		let symbolWidth = 0;
		let additionalLedgers: number[] = []; // PER: handle the case of [bc'], where the b doesn't have a ledger line

		let dir: StemDirection | undefined;

		let duration = getDuration(elem);
		let zeroDuration = false;
		if (duration === 0) { zeroDuration = true; duration = 0.25; nostem = true; }        //PER: zero duration will draw a quarter note head.
		const durlog = Math.floor(Math.log(duration) / Math.log(2)); //TODO use getDurlog
		let dot = 0;

		for (let tot = Math.pow(2, durlog), inc = tot / 2; tot < duration; dot++, tot += inc, inc /= 2);


		if (elem.startTriplet) {
			this.tripletmultiplier = elem.tripletMultiplier as number;
		}

		let durationForSpacing = duration * this.tripletmultiplier;
		if (elem.rest && elem.rest.type === 'multimeasure')
			durationForSpacing = 1;
		if (elem.rest && elem.rest.type === 'invisible-multimeasure')
			durationForSpacing = this.measureLength * (elem.rest.text as number);
		const absType = elem.rest ? "rest" : "note";
		const abselem = new AbsoluteElement(elem, durationForSpacing, 1, absType, this.tuneNumber, { durationClassOveride: elem.duration * this.tripletmultiplier });
		if (hint) abselem.setHint();

		if (elem.rest) {
			if (this.measureLength === duration && elem.rest.type !== 'invisible' && elem.rest.type !== 'spacer' && elem.rest.type.indexOf('multimeasure') < 0)
				elem.rest.type = 'whole'; // If the rest is exactly a measure, always use a whole rest
			const ret1 = addRestToAbsElement(abselem, elem as VoiceItemNote & { rest: NoteRest }, duration, dot, voice.voicetotal > 1, this.stemdir, isSingleLineStaff, durlog, this.voiceScale);
			notehead = ret1.noteHead;
			roomtaken = ret1.roomTaken as number;
			roomtakenright = ret1.roomTakenRight as number;
		} else {
			const ret2 = this.addNoteToAbcElement(abselem, elem as VoiceItemNote & { pitches: NotePitch[] }, dot, this.stemdir, this.style, zeroDuration, durlog, nostem, voice);
			if (ret2.min !== undefined)
				this.minY = Math.min(ret2.min, this.minY as number);
			notehead = ret2.noteHead;
			roomtaken = ret2.roomTaken;
			roomtakenright = ret2.roomTakenRight;
			additionalLedgers = ret2.additionalLedgers;
			dir = ret2.dir;
			symbolWidth = ret2.symbolWidth;
		}

		if (elem.lyric !== undefined) {
			this.addLyric(abselem, elem as VoiceItemNote & { lyric: LyricSyllable[] }, voice.voicenumber);
		}

		if (elem.gracenotes !== undefined) {
			roomtaken += this.addGraceNotes(elem as VoiceItemNote & { gracenotes: GraceNote[] }, voice, abselem, notehead, this.stemHeight * this.voiceScale, this.isBagpipes, roomtaken);
		}

		if (elem.decoration) {
			// TODO-PER: nostem is true if this is beamed. In that case we don't know where to place the decoration yet so just make a guess. This should be refactored to not place decorations until after the beams are determined.
			// This should probably be combined with moveDecorations()
			const bottom = nostem && dir !== 'up' ? Math.min(-3, (abselem.bottom as number) - 6) : (abselem.bottom as number)
			this.decoration.createDecoration(voice, elem.decoration, abselem.top as number, (notehead) ? notehead.w : 0, abselem, roomtaken, dir, bottom, elem.positioning, this.hasVocals, this.accentAbove);
		}

		if (elem.barNumber) {
			abselem.addFixed(new RelativeElement(elem.barNumber, -10, 0, 0, { type: "barNumber" }));
		}

		// ledger lines
		ledgerLines(abselem, elem.minpitch as number, elem.maxpitch as number, !!elem.rest, symbolWidth, additionalLedgers, dir, -2, 1);

		if (elem.chord !== undefined) {
			addChord(this.getTextSize, abselem, elem as ChordItem & { chord: ChordSymbol[] }, roomtaken, roomtakenright, symbolWidth, this.jazzchords, this.germanAlphabet);
		}

		if (elem.startTriplet) {
			this.triplet = new TripletElem(elem.startTriplet, notehead as PlacedRelativeElement, { flatBeams: this.flatBeams }); // above is opposite from case of slurs
		}

		if (elem.endTriplet && this.triplet) {
			this.triplet.setCloseAnchor(notehead as PlacedRelativeElement);
		}

		if (this.triplet && !elem.startTriplet && !elem.endTriplet && !(elem.rest && elem.rest.type === "spacer")) {
			this.triplet.middleNote(notehead as RelativeElement);
		}

		return abselem;
	}

	addSlursAndTies(abselem: AbsoluteElement, pitchelem: NotePitch, notehead: RelativeElement, voice: VoiceElement, isGrace: boolean): void {
		// The head gets its parent when the caller adds it to the element, right after this.
		const anchor = notehead as TieAnchor;
		if (pitchelem.endTie) {
			if (this.ties.length > 0) {
				// If there are multiple open ties, find the one that applies by matching the pitch, if possible.
				let found = false;
				for (const [j, openTie] of this.ties.entries()) {
					if (openTie.anchor1 && openTie.anchor1.pitch === notehead.pitch) {
						openTie.setEndAnchor(anchor);
						voice.setRange(openTie)
						this.ties.splice(j, 1);
						found = true;
						break;
					}
				}
				if (!found) {
					const firstTie = this.ties[0] as TieElem;
					firstTie.setEndAnchor(anchor);
					voice.setRange(firstTie)
					this.ties.splice(0, 1);
				}
			}
		}

		const voiceNumber = voice.voicetotal < 2 ? -1 : voice.voicenumber;
		if (pitchelem.startTie) {
			const tie = new TieElem({ anchor1: anchor, force: (this.stemdir === "down" || this.stemdir === "up"), stemDir: this.stemdir, isGrace: isGrace, voiceNumber: voiceNumber, style: pitchelem.startTie.style });
			if (hint) tie.setHint();

			this.ties[this.ties.length] = tie;
			voice.addOther(tie);
			// HACK-PER: For the animation, we need to know if a note is tied to the next one, so here's a flag.
			// Unfortunately, only some of the notes in the current event might be tied, but this will consider it
			// tied if any one of them is. That will work for most cases.
			abselem.startTie = true;
		}

		let slur: TieElem;
		if (pitchelem.endSlur) {
			for (const slurid of pitchelem.endSlur) {
				const open = this.slurs[slurid];
				if (open) {
					slur = open;
					slur.setEndAnchor(anchor);
					voice.setRange(slur)
					Reflect.deleteProperty(this.slurs, slurid);
				} else {
					slur = new TieElem({ anchor2: anchor, stemDir: this.stemdir, voiceNumber: voiceNumber });
					if (hint) slur.setHint();
					voice.addOther(slur);
				}
				if (this.startlimitelem) {
					slur.setStartX(this.startlimitelem);
				}
			}
		} else if (!isGrace) {
			for (const s in this.slurs) {
				if (Object.hasOwn(this.slurs, s)) {
					(this.slurs[s] as TieElem).addInternalNote(notehead);
				}
			}
		}

		if (pitchelem.startSlur) {
			for (const startSlur of pitchelem.startSlur) {
				const slurid = startSlur.label;
				slur = new TieElem({ anchor1: anchor, stemDir: this.stemdir, voiceNumber: voiceNumber, style: startSlur.style });
				if (hint) slur.setHint();
				this.slurs[slurid] = slur;
				voice.addOther(slur);
			}
		}
	}

	addMeasureNumber(number: number, abselem: AbsoluteElement): void {
		const measureNumDim = this.getTextSize.calc(number, "measurefont", 'bar-number');
		let dx = 0;
		if (abselem.isClef) // If this is a clef rather than bar line, then the number shouldn't be centered because it could overlap the left side. This is an easy way to let it be centered but move it over, too.
			dx += measureNumDim.width / 2
		// MAE 1 Oct 2024 - Change 13 to 13.5 since previously bar numbers were very slightly overlapping the top of the clef
		const vert = measureNumDim.width > 10 && abselem.abcelem.type === "treble" ? 13.5 : 11
		abselem.addFixed(new RelativeElement(number, dx, measureNumDim.width, vert + measureNumDim.height / spacing.STEP, { type: "barNumber", dim: this.getTextSize.attr("measurefont", 'bar-number') }));
	}

	createBarLine(voice: VoiceElement, elem: VoiceItemBar, isFirstStaff: boolean): AbsoluteElement {
		// bar_thin, bar_thin_thick, bar_thin_thin, bar_thick_thin, bar_right_repeat, bar_left_repeat, bar_double_repeat

		const abselem = new AbsoluteElement(elem, 0, 10, 'bar', this.tuneNumber);
		let anchor: RelativeElement | null = null; // place to attach part lines
		let dx = 0;

		if (elem.barNumber) {
			this.addMeasureNumber(elem.barNumber, abselem);
		}


		const firstdots = (elem.type === "bar_right_repeat" || elem.type === "bar_dbl_repeat");
		const firstthin = (elem.type !== "bar_left_repeat" && elem.type !== "bar_thick_thin" && elem.type !== "bar_invisible");
		const thick = (elem.type === "bar_right_repeat" || elem.type === "bar_dbl_repeat" || elem.type === "bar_left_repeat" ||
			elem.type === "bar_thin_thick" || elem.type === "bar_thick_thin");
		const secondthin = (elem.type === "bar_left_repeat" || elem.type === "bar_thick_thin" || elem.type === "bar_thin_thin" || elem.type === "bar_dbl_repeat");
		const seconddots = (elem.type === "bar_left_repeat" || elem.type === "bar_dbl_repeat");

		// limit positioning of slurs
		if (firstdots || seconddots) {
			for (const slur in this.slurs) {
				if (Object.hasOwn(this.slurs, slur)) {
					(this.slurs[slur] as TieElem).setEndX(abselem);
				}
			}
			this.startlimitelem = abselem;
		}

		if (firstdots) {
			abselem.addRight(new RelativeElement("dots.dot", dx, 1, 7));
			abselem.addRight(new RelativeElement("dots.dot", dx, 1, 5));
			dx += 6; //2 hardcoded, twice;
		}

		if (firstthin) {
			anchor = new RelativeElement(null, dx, 1, 2, { "type": "bar", "pitch2": 10, linewidth: 0.6 });
			abselem.addRight(anchor);
		}

		if (elem.type === "bar_invisible") {
			anchor = new RelativeElement(null, dx, 1, 2, { "type": "none", "pitch2": 10, linewidth: 0.6 });
			abselem.addRight(anchor);
		}

		if (elem.decoration) {
			this.decoration.createDecoration(voice, elem.decoration, 12, (thick) ? 3 : 1, abselem, 0, "down", 2, elem.positioning, this.hasVocals, this.accentAbove);
		}

		if (thick) {
			dx += 4; //3 hardcoded;
			anchor = new RelativeElement(null, dx, 4, 2, { "type": "bar", "pitch2": 10, linewidth: 4 });
			abselem.addRight(anchor);
			dx += 5;
		}

		// if (this.partstartelem && (thick || (firstthin && secondthin))) { // means end of nth part
		// this.partstartelem.anchor2=anchor;
		// this.partstartelem = null;
		// }

		if (this.partstartelem && elem.endEnding) {
			this.partstartelem.anchor2 = anchor;
			this.partstartelem = null;
		}

		if (secondthin) {
			dx += 3; //3 hardcoded;
			anchor = new RelativeElement(null, dx, 1, 2, { "type": "bar", "pitch2": 10, linewidth: 0.6 });
			abselem.addRight(anchor); // 3 is hardcoded
		}

		if (seconddots) {
			dx += 3; //3 hardcoded;
			abselem.addRight(new RelativeElement("dots.dot", dx, 1, 7));
			abselem.addRight(new RelativeElement("dots.dot", dx, 1, 5));
		} // 2 is hardcoded

		if (elem.startEnding && isFirstStaff) {
			// MAE 17 May 2025 - Fixes drawing issue
			if (voice.voicenumber === 0){
				// only put the first & second ending marks on the first staff
				const textWidth = this.getTextSize.calc(elem.startEnding, "repeatfont", '').width;
				abselem.minspacing += textWidth + 10; // Give plenty of room for the ending number.
				this.partstartelem = new EndingElem(elem.startEnding, anchor, null);
				voice.addOther(this.partstartelem);
			}
		}
		// Add a little space to the left of the bar line so that nothing can crowd it.
		abselem.extraw -= 5;

		if (elem.chord !== undefined) {
			addChord(this.getTextSize, abselem, elem as ChordItem & { chord: ChordSymbol[] }, 0, 0, 0, false, this.germanAlphabet);
		}

		return abselem;

	}
}

function getBeamGroup(abcline: Voice, pos: number): { count: number; elem: VoiceElem } {
	// If there are notes beamed together, they are handled as a group, so find all of them here.
	const elem = abcline[pos] as VoiceItem;
	if (elem.el_type !== 'note' || !elem.startBeam || elem.endBeam)
		return { count: 1, elem: elem };

	const group: VoiceItemNote[] = [];
	while (pos < abcline.length) {
		const item = abcline[pos] as VoiceItem;
		if (item.el_type !== 'note')
			break;
		group.push(item);
		if (item.endBeam)
			break;
		pos++;
	}
	return { count: group.length, elem: group };
}

// function writeMeasureWidth(voice) {
// 	let width = 0;
// 	for (let i = voice.children.length-1; i >= 0; i--) {
// 		let elem = voice.children[i];
// 		if (elem.abcelem.el_type === 'bar')
// 			break;
// 		width += elem.w;
// 	}
// 	return new RelativeElement(width.toFixed(2), -70, 0, undefined, {type:"debug"});
// }

function setAveragePitch(elem: EngravedItem): void {
	const pitches = elem.pitches;
	if (pitches) {
		sortPitch(pitches);
		let sum = 0;
		for (const pitch of pitches) {
			sum += pitch.verticalPos;
		}
		elem.averagepitch = sum / pitches.length;
		elem.minpitch = (pitches[0] as NotePitch).verticalPos;
		elem.maxpitch = (pitches[pitches.length - 1] as NotePitch).verticalPos;
	}
}

function sortPitch(pitches: NotePitch[]): void {
	let sorted;
	do {
		sorted = true;
		for (let p = 0; p < pitches.length - 1; p++) {
			const current = pitches[p] as NotePitch;
			const next = pitches[p + 1] as NotePitch;
			if (current.pitch > next.pitch) {
				sorted = false;
				pitches[p] = next;
				pitches[p + 1] = current;
			}
		}
	} while (!sorted);
}

function ledgerLines(abselem: AbsoluteElement, minPitch: number, maxPitch: number, isRest: boolean, symbolWidth: number, additionalLedgers: number[], dir: EngraverStemDir, dx: number, scale: number): void {
	for (let i = maxPitch; i > 11; i--) {
		if (i % 2 === 0 && !isRest) {
			abselem.addFixed(new RelativeElement(null, dx, (symbolWidth + 4) * scale, i, { type: "ledger" }));
		}
	}

	for (let i = minPitch; i < 1; i++) {
		if (i % 2 === 0 && !isRest) {
			abselem.addFixed(new RelativeElement(null, dx, (symbolWidth + 4) * scale, i, { type: "ledger" }));
		}
	}

	for (const additionalLedger of additionalLedgers) { // PER: draw additional ledgers
		let ofs = symbolWidth;
		if (dir === 'down') ofs = -ofs;
		abselem.addFixed(new RelativeElement(null, ofs + dx, (symbolWidth + 4) * scale, additionalLedger, { type: "ledger" }));
	}
}

function addRestToAbsElement(abselem: AbsoluteElement, elem: VoiceItemNote & { rest: NoteRest }, duration: number, dot: number, isMultiVoice: boolean, stemdir: EngraverStemDir, isSingleLineStaff: boolean, durlog: number, voiceScale: number): AddedRest {
	let c: string | undefined;
	let restpitch = 7;
	let noteHead: RelativeElement | undefined;
	let roomTaken: number | undefined;
	let roomTakenRight: number | undefined;

	if (isMultiVoice) {
		if (stemdir === "down") restpitch = 3;
		if (stemdir === "up") restpitch = 11;
	}
	// There is special placement for the percussion staff. If there is one staff line, then move the rest position.
	if (isSingleLineStaff) {
		// The half and whole rests are attached to different lines normally, so we need to tweak their position to get them to both be attached to the same one.
		if (duration < 0.5)
			restpitch = 7;
		else if (duration < 1)
			restpitch = 7;	// half rest
		else
			restpitch = 5; // whole rest
	}
	switch (elem.rest.type) {
		case "whole":
			c = chartable.rest[0];
			elem.averagepitch = restpitch;
			elem.minpitch = restpitch;
			elem.maxpitch = restpitch;
			dot = 0;
			break;
		case "rest":
			if (elem.style === "rhythm") // special case for rhythm: rests are a handy way to express the rhythm.
				c = chartable.rhythm[-durlog];
			else
				c = chartable.rest[-durlog];
			elem.averagepitch = restpitch;
			elem.minpitch = restpitch;
			elem.maxpitch = restpitch;
			break;
		case "invisible":
		case "invisible-multimeasure":
		case "spacer":
			c = "";
			elem.averagepitch = restpitch;
			elem.minpitch = restpitch;
			elem.maxpitch = restpitch;
			break;
		case "multimeasure": {
			const multi = chartable.rest['multi'] as string;
			c = multi;
			elem.averagepitch = restpitch;
			elem.minpitch = restpitch;
			elem.maxpitch = restpitch;
			dot = 0;
			const mmWidth = glyphs.getSymbolWidth(multi);
			abselem.addHead(new RelativeElement(multi, mmWidth, mmWidth * 2, 7));
			const numMeasures = new RelativeElement("" + elem.rest.text, mmWidth, mmWidth, 16, { type: "multimeasure-text" });
			abselem.addExtra(numMeasures);
		}
	}
	if (elem.rest.type.indexOf("multimeasure") < 0 && elem.rest.type !== "invisible") {
		const ret = createNoteHead(abselem, c, { verticalPos: restpitch },
			{ dot: dot, scale: voiceScale });
		noteHead = ret.notehead;
		if (noteHead) {
			abselem.addHead(noteHead);
			roomTaken = ret.accidentalshiftx;
			roomTakenRight = ret.dotshiftx;
		}
	}
	return { noteHead: noteHead, roomTaken: roomTaken, roomTakenRight: roomTakenRight };
}

function addIfNotExist<T>(arr: T[], item: T): void {
	for (let i = 0; i < arr.length; i++) {
		if (JSON.stringify(arr[i]) === JSON.stringify(item))
			return;
	}
	arr.push(item);
}

export default AbstractEngraver;
