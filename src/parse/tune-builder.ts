import parseKeyVoice from './abc_parse_key_voice.ts';
import type { Tune } from '../data/abc_tune.ts';
import type { CharRange, Font, FontName, HeaderFooter, Meter, MetaText, MetaTextValue, NewPageLine, NoteRest, RichText, SeparatorLine, SlurProperties, Staff, SubtitleLine, TextLine, TuneLine, VoiceItem, VoiceItemClef, VoiceItemKey, VoiceItemNote, VoiceItemStem } from '../data/model.ts';
import type { AppendedItems, MetaTextField, NewLineParams, OpenSlurs, ParseClef, ParsedGraceNote, ParsedNote, ParsedPitch, ParseTuneBuilder, StandardKey, StartingItems } from './parse-state.ts';

// ---- The tune while the builder makes it ----
//
// The builder puts the items into the tune's lines in the forms the parsers
// give them, and cleanUp() finishes them: it turns the slur counts into
// slurs, fixes the clefs and titles, and drops empty lines and staffs.
// Until then the lines hold these types, not the model's.

/** The slurs that start at a note: a count until cleanUp numbers them. */
type SlurStarts = number | SlurProperties[];
/** The slurs that end at a note: a count until cleanUp gives their numbers. */
type SlurEnds = number | number[];

interface BuildPitch extends Omit<ParsedPitch, 'startSlur' | 'endSlur'> {
	/** Added when the note is appended, from the working clef. */
	verticalPos?: number;
	startSlur?: SlurStarts;
	endSlur?: SlurEnds;
}

interface BuildGraceNote extends Omit<ParsedGraceNote, 'startSlur' | 'endSlur'> {
	verticalPos?: number;
	startSlur?: SlurStarts;
	endSlur?: SlurEnds;
}

/** A note, chord or rest in a voice. */
interface BuildNote extends Omit<ParsedNote, 'pitches' | 'gracenotes' | 'startSlur' | 'endSlur'>, CharRange {
	el_type: 'note';
	pitches?: BuildPitch[];
	gracenotes?: BuildGraceNote[];
	startSlur?: SlurStarts;
	endSlur?: SlurEnds;
}

/** A clef change, with the clef as written until cleanUp fixes it. */
interface BuildClef extends ParseClef, CharRange {
	el_type: 'clef';
}

/** A key change. */
interface BuildKey extends StandardKey, CharRange {
	el_type: 'key';
}

export type BuildVoiceItem = BuildNote | BuildClef | BuildKey | Exclude<VoiceItem, VoiceItemNote | VoiceItemClef | VoiceItemKey>;

export type BuildVoice = BuildVoiceItem[];

/** The voice names, until fixTitles picks the name or the short name for the line. */
interface VoiceTitle {
	name: string | undefined;
	subname: string | undefined;
}

interface BuildStaff extends Omit<Staff, 'clef' | 'key' | 'meter' | 'voices' | 'title'> {
	clef: ParseClef;
	key: StandardKey;
	/** Null when the music parser had already drawn the meter. */
	meter?: Meter | null;
	/** Holes are filled with empty voices by cleanUp. */
	voices: BuildVoice[];
	title?: Array<VoiceTitle | string | undefined>;
	/** The clef for the positions of the notes; cleanUp deletes it. */
	workingClef?: ParseClef;
	staffscale?: number;
}

interface BuildMusicLine {
	/** Can have holes, which cleanUp removes. */
	staff: BuildStaff[];
	vskip?: number;
	// As in the model's TuneLine, so that `line.subtitle` and the like narrow.
	staffGroup?: never;
	subtitle?: never;
	text?: never;
	separator?: never;
	newpage?: never;
}

type BuildLine = BuildMusicLine | SubtitleLine | TextLine | SeparatorLine | NewPageLine;

/** The items that the builder appends itself, besides those of the parsers. */
interface BuilderItems extends AppendedItems {
	scale: { size: number };
	color: { color: string };
	style: { head: NonNullable<NewLineParams['style']> };
	stem: { direction: 'up' | 'down' };
}

/** The fields that appendElement reads and sets on every item it appends. */
interface AppendingItem {
	el_type?: keyof BuilderItems;
	startChar?: number;
	endChar?: number;
	end_beam?: boolean;
	force_end_beam_last?: boolean;
	rest?: NoteRest;
	decoration?: string[];
}

/** What createVoice reads of the parameters of a new line. */
type VoiceParams = Pick<NewLineParams, 'name' | 'subname' | 'style' | 'stem' | 'scale' | 'color'>;

/** The fonts that can change from line to line. */
type LineFontName = 'annotationfont' | 'gchordfont' | 'tripletfont' | 'vocalfont';

class TuneBuilder implements ParseTuneBuilder {
	tune: Tune;
	/** The parameters of the last new line of each voice, by V: id. */
	voiceDefs: Record<string, VoiceParams> = {}
	currentVoiceName = ''
	// The note that a beam would start on, and the last note of it so far.
	potentialStartBeam: ParsedNote | undefined = undefined;
	potentialEndBeam: ParsedNote | undefined = undefined;
	// Space for the next line, from %%vskip.
	vskipPending: number | undefined = undefined;
	// Where the next item goes.
	staffNum = 0;
	voiceNum = 0;
	lineNum = 0;
	// The fonts in use, to know which font changes to record on a staff.
	runningFonts: Partial<Record<FontName, Font>> = {};

	constructor(tune: Tune) {
		this.tune = tune;
		this.reset();
	}

	/** The tune's lines while they are built: see BuildLine. */
	get lines(): BuildLine[] {
		return this.tune.lines as BuildLine[];
	}

	set lines(lines: BuildLine[]) {
		// cleanUp has finished them when the tune is read.
		this.tune.lines = lines as TuneLine[];
	}

	// Starts a new tune. The voice definitions, a pending %%vskip and an
	// unfinished beam of a tune that stopped early (header_only,
	// stop_on_warning) carry over, as they did when this state was on the tune.
	reset(): void {
		this.tune.reset();
		this.staffNum = 0;
		this.voiceNum = 0;
		this.lineNum = 0;
		this.runningFonts = {};
	}

	setVisualTranspose(visualTranspose: number | undefined): void {
		const tune = this.tune;
		if (visualTranspose!==undefined)
			tune.visualTranspose = visualTranspose;
	}

	/**
	 * Finishes the tune: see BuildLine. Returns the slurs still open at the
	 * end, by staff and voice.
	 */
	cleanUp(barsperstaff: number | null | undefined, staffnonote: boolean | undefined, currSlur: OpenSlurs): OpenSlurs {
		const tune = this.tune;
		closeLine(this);	// Close the last line.

		simplifyMetaText(tune)
		//addRichTextToAnnotationsAndLyrics(tune)

		// If the tempo was created with a string like "Allegro", then the duration of a beat needs to be set at the last moment, when it is most likely known.
		if (tune.metaText.tempo && tune.metaText.tempo.bpm && !tune.metaText.tempo.duration)
			tune.metaText.tempo.duration = [tune.getBeatLength()];

		noWarnBeforeTitle(this.lines)

		// Remove any blank lines
		let anyDeleted = false;
		// The lines and staffs to remove are set to null, then filtered out.
		const lines: Array<BuildLine | null> = this.lines;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i] as BuildLine; // no line is null yet at i
			if (line.staff !== undefined) {
				const staffs: Array<BuildStaff | null | undefined> = line.staff;
				let hasAny = false;
				for (let s = 0; s < staffs.length; s++) {
					const staff = staffs[s];
					if (staff === undefined) {
						anyDeleted = true;
						staffs[s] = null;
						//tune.lines[i].staff[s] = { voices: []};	// TODO-PER: There was a part missing in the abc music. How should we recover?
					} else {
						const voices: Array<BuildVoice | undefined> = (staff as BuildStaff).voices; // not null before s
						for (let v = 0; v < voices.length; v++) {
							const voice = voices[v];
							if (voice === undefined)
								voices[v] = [];	// TODO-PER: There was a part missing in the abc music. How should we recover?
							else
								if (containsNotes(voice)) hasAny = true;
						}
					}
				}
				if (!hasAny) {
					lines[i] = null;
					anyDeleted = true;
				}
			}
		}
		if (anyDeleted) {
			this.lines = lines.filter(function (line) { return !!line });
			this.lines.forEach(function (line) {
				if (line.staff)
					line.staff = line.staff.filter(function (line: BuildStaff | null) { return !!line });
			});
		}

		for (const line of this.lines) {
			if (line.staff) splitMultiMeasureRests(line.staff);
		}

		// if we exceeded the number of bars allowed on a line, then force a new line
		if (barsperstaff) {
			while (wrapMusicLines(this.lines, barsperstaff)) {
				// This will keep wrapping until the end of the piece.
			}
		}

		// If we were passed staffnonote, then we want to get rid of all staffs that contain only rests.
		if (staffnonote) {
			anyDeleted = false;
			for (const line of this.lines) {
				if (line.staff !== undefined) {
					const staffs: Array<BuildStaff | null> = line.staff;
					for (let s = 0; s < staffs.length; s++) {
						let keepThis = false;
						const staff = staffs[s] as BuildStaff; // the staffs were filtered above
						for (const voice of staff.voices) {
							if (containsNotesStrict(voice)) {
								keepThis = true;
							}
						}
						if (!keepThis) {
							anyDeleted = true;
							staffs[s] = null;
						}
					}
				}
			}
			if (anyDeleted) {
				this.lines.forEach(function (line) {
					if (line.staff)
						line.staff = line.staff.filter(function (staff: BuildStaff | null) { return !!staff });
				});
			}
		}

		fixTitles(this.lines);

		// Remove the temporary working variables
		for (const line of this.lines) {
			if (line.staff) {
				for (const staff of line.staff)
					delete staff.workingClef;
			}
		}

		// If there are overlays, create new voices for them.
		let hadOverlays = false
		while (resolveOverlays(this.lines)) {
			hadOverlays = true
			// keep resolving overlays as long as any are found.
		}
		if (hadOverlays) {
			// remove any blank lines that got inserted - not sure how that happened.
			let voiceNum = 0
			let isUseful = voiceUseful(this.lines, voiceNum)
			while(isUseful !== 'not-found') {
				isUseful = voiceUseful(this.lines, voiceNum)
				if (!isUseful)
					deleteVoice(this.lines, voiceNum)
				else
					voiceNum++
			}
		}

		for (let i = 0; i < this.lines.length; i++) {
			const staff = this.lines[i]?.staff;
			if (staff) {
				for (let staffNum = 0; staffNum < staff.length; staffNum++) {
					const thisStaff = staff[staffNum] as BuildStaff;
					parseKeyVoice.fixClef(thisStaff.clef);
					for (let voiceNum = 0; voiceNum < thisStaff.voices.length; voiceNum++) {
						const voice = thisStaff.voices[voiceNum] as BuildVoice;
						cleanUpSlursInLine(voice, staffNum, voiceNum, currSlur);
						for (const el of voice) {
							if (el.el_type === 'clef')
								parseKeyVoice.fixClef(el);
						}
						const last = voice[voice.length - 1];
						if (last?.el_type === 'bar' && last.barNumber) {
							// Don't hang a bar number on the last bar line: it should go on the next line.
							const nextLine = getNextMusicLine(this.lines, i);
							if (nextLine)
								(nextLine.staff[0] as BuildStaff).barNumber = last.barNumber;
							delete last.barNumber;
						}
					}
				}
			}
		}

		// Clear the state that would carry over to the next tune.
		this.potentialStartBeam = undefined;
		this.potentialEndBeam = undefined;
		this.vskipPending = undefined;

		return currSlur;
	}

	addTieToLastNote(dottedTie: boolean | undefined): boolean {
		// TODO-PER: if this is a chord, which note?
		const el = getLastNote(this);
		const pitch = el?.pitches?.[0];
		if (pitch) {
			pitch.startTie = {};
			if (dottedTie)
				pitch.startTie.style = 'dotted';
			return true;
		}
		return false;
	}

	appendElement(type: keyof BuilderItems, startChar: number | null, endChar: number | null, params: BuilderItems[keyof BuilderItems]): boolean {
		const lines = this.lines;
		// The parameters become the item.
		const hashParams = params as AppendingItem;
		hashParams.el_type = type;
		if (startChar !== null)
			hashParams.startChar = startChar;
		if (endChar !== null)
			hashParams.endChar = endChar;
		if (type === 'note') { // && (hashParams.rest !== undefined || hashParams.end_beam === undefined)) {
			// Now, add the startBeam and endBeam where it is needed.
			// end_beam is already set on the places where there is a forced end_beam. We'll remove that here after using that info.
			// this.potentialStartBeam either points to null or the start beam.
			// this.potentialEndBeam either points to null or the start beam.
			// If we have a beam break (note is longer than a quarter, or an end_beam is on this element), then set the beam if we have one.
			// reset the variables for the next notes.
			const note = params as ParsedNote; // the parameters of a note
			const dur = getDuration(note);
			if (dur >= 0.25) {	// The beam ends on the note before this.
				endBeamLast(this);
			} else if (hashParams.force_end_beam_last && this.potentialStartBeam !== undefined) {
				endBeamLast(this);
			} else if (hashParams.end_beam && this.potentialStartBeam !== undefined) {	// the beam is forced to end on this note, probably because of a space in the ABC
				if (hashParams.rest === undefined)
					endBeamHere(note, this);
				else
					endBeamLast(this);
			} else if (hashParams.rest === undefined) {	// this a short note and we aren't about to end the beam
				if (this.potentialStartBeam === undefined) {	// We aren't collecting notes for a beam, so start here.
					if (!hashParams.end_beam) {
						this.potentialStartBeam = note;
						this.potentialEndBeam = undefined;
					}
				} else {
					this.potentialEndBeam = note;	// Continue the beaming, look for the end next note.
				}
			}

			//  end_beam goes on rests and notes which precede rests _except_ when a rest (or set of adjacent rests) has normal notes on both sides (no spaces)
			//			if (hashParams.rest !== undefined)
			//			{
			//				hashParams.end_beam = true;
			//				let el2 = getLastNote(this);
			//				if (el2) el2.end_beam = true;
			//				// TODO-PER: implement exception mentioned in the comment.
			//			}
		} else {	// It's not a note, so there definitely isn't beaming after it.
			endBeamLast(this);
		}
		delete hashParams.end_beam;	// We don't want this temporary variable hanging around.
		delete hashParams.force_end_beam_last;	// We don't want this temporary variable hanging around.
		if (hashParams.rest && hashParams.rest.type === 'invisible') {
			delete hashParams.decoration // the decorations on invisible rests should be invisible, too.
		}
		// As upstream, a current line without music throws a TypeError here.
		if (lines.length <= this.lineNum || (lines[this.lineNum] as BuildMusicLine).staff.length <= this.staffNum) {
			//console.log("pushNote IGNORED", tune.lines[this.lineNum])
			// TODO-PER: This prevents a crash, but it drops the element. Need to figure out how to start a new line, or delay adding this.
			return false;
		}

		pushNote(this, hashParams as BuildVoiceItem); // with its el_type, it is an item
		return true
	}

	appendStartingElement(type: keyof StartingItems, startChar: number, endChar: number, hashParams2: StartingItems[keyof StartingItems]): void {
		//console.log('appendStartingElement', hashParams2)
		// If we're in the middle of beaming, then end the beam.
		closeLine(this);

		// We only ever want implied naturals the first time.
		let impliedNaturals;
		if (type === 'key') {
			const key = hashParams2 as StandardKey;
			impliedNaturals = key.impliedNaturals;
			delete key.impliedNaturals;
			delete key.explicitAccidentals;
		}

		// Clone the object because it will be sticking around for the next line and we don't want the extra fields in it.
		const hashParams = Object.assign({}, hashParams2);

		// be sure that we are on a music type line before doing the following.
		const line = this.lines[this.lineNum];
		if (!line) return
		const staff = line.staff
		if (!staff) return

		// If tune is the first item in tune staff, then we might have to initialize the staff, first.
		if (staff.length <= this.staffNum) {
			// As upstream, this throws a TypeError when there is no first staff.
			const first = staff[0] as BuildStaff;
			staff[this.staffNum] = {
				clef: Object.assign({}, first.clef),
				key: Object.assign({}, first.key),
				...(first.meter ? { meter: Object.assign({}, first.meter) } : {}),
				workingClef: Object.assign({}, first.workingClef),
				voices: [[]],
			};
		}
		const thisStaff = staff[this.staffNum] as BuildStaff; // a hole throws below, as upstream
		// If tune is a clef type, then we replace the working clef on the line. This is kept separate from
		// the clef in case there is an inline clef field. We need to know what the current position for
		// the note is.
		if (type === 'clef') {
			thisStaff.workingClef = hashParams as ParseClef;
		}

		// These elements should not be added twice, so if the element exists on tune line without a note or bar before it, just replace the staff version.
		// The clone becomes the item.
		const item = hashParams as { el_type?: keyof StartingItems; startChar?: number; endChar?: number };
		// As upstream, a missing voice throws a TypeError here.
		const voice = thisStaff.voices[this.voiceNum] as BuildVoice;
		for (let i = 0; i < voice.length; i++) {
			const el = voice[i] as BuildVoiceItem;
			if (el.el_type === 'note' || el.el_type === 'bar') {
				item.el_type = type;
				item.startChar = startChar;
				item.endChar = endChar;
				if (impliedNaturals)
					(item as BuildKey).accidentals = impliedNaturals.concat((item as BuildKey).accidentals);
				voice.push(item as BuildVoiceItem);
				return;
			}
			if (el.el_type === type) {
				item.el_type = type;
				item.startChar = startChar;
				item.endChar = endChar;
				if (impliedNaturals)
					(item as BuildKey).accidentals = impliedNaturals.concat((item as BuildKey).accidentals);
				voice[i] = item as BuildVoiceItem;
				return;
			}
		}
		// We didn't see either that type or a note, so replace the element to the staff.
		if (type === 'clef')
			thisStaff.clef = hashParams2 as ParseClef;
		else if (type === 'key')
			thisStaff.key = hashParams2 as StandardKey;
		else
			thisStaff.meter = hashParams2 as Meter;
	}

	addSubtitle(str: RichText, info: CharRange): void {
		pushLine(this, { subtitle: { text: str, startChar: info.startChar, endChar: info.endChar } });
	}

	addSpacing(num: number): void {
		this.vskipPending = num;
	}

	addNewPage(num: number): void {
		pushLine(this, { newpage: num });
	}

	addSeparator(spaceAbove: number, spaceBelow: number, lineLength: number, info: CharRange): void {
		pushLine(this, { separator: { spaceAbove: Math.round(spaceAbove), spaceBelow: Math.round(spaceBelow), lineLength: Math.round(lineLength), startChar: info.startChar, endChar: info.endChar } });
	}

	addText(str: RichText, info: CharRange): void {
		pushLine(this, { text: { text: str, startChar: info.startChar, endChar: info.endChar } });
	}

	addCentered(str: RichText): void {
		pushLine(this, { text: [{ text: str, center: true }] });
	}

	//	anyVoiceContainsNotes: function(line) {
	//		for (let i = 0; i < line.staff.voices.length; i++) {
	//			if (containsNotes(line.staff.voices[i]))
	//				return true;
	//		}
	//		return false;
	//	},
	changeVoiceScale(scale: number): void {
		this.appendElement('scale', null, null, { size: scale });
	}
	changeVoiceColor(color: string): void {
		this.appendElement('color', null, null, { color: color });
	}

	startNewLine(params: NewLineParams): void {
		const lines = this.lines;
		//console.log("startNewLine", this.lineNum, params, this.voiceDefs)
		// If the pointed to line doesn't exist, just create that. If the line does exist, but doesn't have any music on it, just use it.
		// If it does exist and has music, then increment the line number. If the new element doesn't exist, create it.
		closeLine(this);	// Close the previous line.
		if (params.currentVoiceName) {
			this.currentVoiceName = params.currentVoiceName
			this.voiceDefs[params.currentVoiceName] = params
		}

		const line = lines[this.lineNum];
		const staff = line?.staff?.[this.staffNum];
		const voice = staff?.voices[this.voiceNum];
		if (line === undefined) createLine(this, params);
		else if (line.staff === undefined) {
			this.lineNum++;
			this.startNewLine(params);
		} else if (staff === undefined) createStaff(this, params);
		else if (voice === undefined) createVoice(this, params);
		else if (!containsNotes(voice)) {
			// We don't need a new line but we might need to update parts of it.
			if (params.part)
				this.appendElement('part', params.part.startChar, params.part.endChar, { title: params.part.title });
		} else {
			this.lineNum++;
			this.startNewLine(params);
		}
	}

	setRunningFont(type: LineFontName, font: Font): void {
		// This is called at tune start to set the current default fonts so we know whether to record a change.
		this.runningFonts[type] = font;
	}

	setBarNumberImmediate(barNumber: number): number {
		// If tune is called right at the beginning of a line, then correct the measure number that is already written.
		// If tune is called at the beginning of a measure, then correct the measure number that was just created.
		// If tune is called in the middle of a measure, then subtract one from it, because it will be incremented before applied.
		const currentVoice = this.getCurrentVoice();
		if (currentVoice && currentVoice.length > 0) {
			const lastElement = currentVoice[currentVoice.length - 1] as BuildVoiceItem;
			if (lastElement.el_type === 'bar') {
				if (lastElement.barNumber !== undefined) // the measure number might not be written for tune bar, don't override that.
					lastElement.barNumber = barNumber;
			} else
				return barNumber - 1;
		}
		return barNumber;
	}

	isPastLastLine(): boolean {
		// The current line is not created yet.
		return this.lines.length <= this.lineNum;
	}

	hasBeginMusic(): boolean {
		// return true if there exists at least one line that contains "staff"
		for (const line of this.lines) {
			if (line.staff)
				return true;
		}
		return false;
	}

	/** The voice that items go into, or null before it has a line. */
	getCurrentVoice(): BuildVoice | null {
		//console.log("getCurrentVoice", this.lineNum)
		const currLine = getPrevMusicLine(this.lines, this.lineNum)
		if (!currLine)
			return null;
		const currStaff = currLine.staff[this.staffNum];
		if (!currStaff)
			return null;
		const voice = currStaff.voices[this.voiceNum];
		if (voice !== undefined)
			return voice;
		else return null;
	}

	setCurrentVoice(staffNum: number, voiceNum: number, name: string): boolean {
		const lines = this.lines;
		//console.log("setCurrentVoice", this.lineNum, staffNum, voiceNum, name, this.voiceDefs)
		this.staffNum = staffNum;
		this.voiceNum = voiceNum;
		this.currentVoiceName = name
		let i;
		for (i = 0; i < lines.length; i++) {
			const staffs = (lines[i] as BuildLine).staff;
			if (staffs) {
				const staff = staffs[staffNum];
				const voice = staff?.voices[voiceNum];
				if (staff === undefined || voice === undefined ||
					!containsNotes(voice)) {
					//console.log("cv2", i, tune.lines[i].staff[staffNum])
					this.lineNum = i;
					if (!staff || !!voice) return true
					return false;
				}
			}
		}
		//console.log("cv3", i, this.lineNum, tune.lines[this.lineNum])
		this.lineNum = i;
		return false
	}

	addMetaText(key: MetaTextField, value: RichText, info: CharRange): void {
		const tune = this.tune;
		let current: MetaTextValue | undefined = tune.metaText[key];
		if (current === undefined) {
			tune.metaText[key] = value;
			tune.metaTextInfo[key] = info;
		} else {
			if (typeof current === 'string' && typeof value === 'string')
				tune.metaText[key] = current + "\n" + value;
			else {
				// Upstream compares the text with 'string', not its type, so a
				// text followed by runs is joined as strings (see UPSTREAM-BUGS.md).
				if (current === 'string')
					current = [{ text: current }]
				if (typeof value === 'string')
					value = [{ text: value }]
				// eslint-disable-next-line @typescript-eslint/no-base-to-string -- the runs become "[object Object]", as upstream
				tune.metaText[key] = typeof current === 'string' ? current.concat(String(value)) : current.concat(value)
			}
			// As upstream, this throws when the field has no position.
			(tune.metaTextInfo[key] as CharRange).endChar = info.endChar;
		}
	}

	addMetaTextArray(key: 'unalignedWords' | 'notes' | 'history', value: RichText, info: CharRange): void {
		const tune = this.tune;
		const current = tune.metaText[key];
		if (current === undefined) {
			tune.metaText[key] = [value];
			tune.metaTextInfo[key] = info;
		} else {
			// As upstream, this throws when addMetaText made the field a string.
			(current as RichText[]).push(value);
			(tune.metaTextInfo[key] as CharRange).endChar = info.endChar;
		}
	}
	addMetaTextObj(key: 'header' | 'footer', value: HeaderFooter, info: CharRange): void {
		const tune = this.tune;
		tune.metaText[key] = value;
		tune.metaTextInfo[key] = info;
	}
}

function isArrayOfStrings(arr: MetaTextValue | undefined): arr is string[] {
	if (!arr) return false
	if (typeof arr === "string") return false
	//let str = ''
	for (let i = 0; i < arr.length; i++) {
		if (typeof arr[i] !== 'string')
			return false
	}
	return true
}

function simplifyMetaText(tune: { metaText: MetaText }): void {
	if (isArrayOfStrings(tune.metaText.notes))
		tune.metaText.notes = tune.metaText.notes.join("\n")
	if (isArrayOfStrings(tune.metaText.history))
		tune.metaText.history = tune.metaText.history.join("\n")
}

// function addRichTextToAnnotationsAndLyrics(tune) {
// 	let lines = tune.lines
// 	for (let i = 0; i < lines.length; i++) {
// 		if (lines[i].staff !== undefined) {
// 			for (let s = 0; s < lines[i].staff.length; s++) {
// 				for (let v = 0; v < lines[i].staff[s].voices.length; v++) {
// 					let voice = lines[i].staff[s].voices[v];
// 					for (let n = 0; n < voice.length; n++) {
// 						let element = voice[n]
// 						if (element.chord) {
// 							for (let c = 0; c < element.chord.length; c++) {
// 								element.chord[c].name = parseDirective.parseFontChangeLine(element.chord[c].name)
// 								console.log(element.chord[c].name)
// 							}
// 						}
// 						if (element.lyric) {
// 							for (let l = 0; l < element.lyric.length; l++) {
// 								element.lyric[l].syllable = parseDirective.parseFontChangeLine(element.lyric[l].syllable)
// 								console.log(element.lyric[l].syllable)
// 							}
// 						}
// 					}
// 				}
// 			}
// 		}
// 	}

// }

/** What resolveOverlays collects for the overlay of a voice. */
interface OverlayVoice {
	hasOverlay: boolean;
	voice: BuildVoice;
	/** The parts of the voice that move to the overlay. */
	snip: Array<{ start: number; len: number }>;
}

function resolveOverlays(lines: BuildLine[]): boolean {
	// TODO-PER: maybe a better algorithm than the following:
	// do a pass to find all the overlays - return a count
	// (this first pass also removes the overlays and returns them)
	// do a pass of creating voices with all the measures with invisible rests for all lines
	// do a pass of inserting the overlays

	let madeChanges = false;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] as BuildLine;
		if (line.staff) {
			for (let j = 0; j < line.staff.length; j++) {
				const staff = line.staff[j] as BuildStaff;
				const overlayVoice: OverlayVoice[] = [];
				for (let k = 0; k < staff.voices.length; k++) {
					const voice = staff.voices[k] as BuildVoice;
					const ov: OverlayVoice = { hasOverlay: false, voice: [], snip: [] };
					overlayVoice.push(ov);
					let durationThisBar = 0;
					let inOverlay = false;
					let snipStart = -1;
					for (let kk = 0; kk < voice.length; kk++) {
						const event = voice[kk] as BuildVoiceItem;
						if (event.el_type === "overlay" && !inOverlay) {
							madeChanges = true;
							inOverlay = true;
							snipStart = kk;
							ov.hasOverlay = true;

							// TODO-PER: This looks like it can create a completely blank voice but I'm not sure how. That doesn't seem to hurt anything, though, because I filter that out immediately afterward.
							for (let ii = 0; ii < i; ii++) {
								const earlierStaffs = (lines[ii] as BuildLine).staff;
								if (earlierStaffs) {
									earlierStaffs.forEach(s => {
										if (staff.voices.length >= s.voices.length) {
											s.voices.forEach(v => {
												const nv: BuildVoice = [];
												v.forEach(ev => {
													if (ev.el_type === "bar") {
														nv.push(ev);
													} else if (ev.el_type === "note") {
														nv.push({
															el_type: "note",
															duration: ev.duration,
															rest: {type: "invisible"},
															startChar: ev.startChar,
															endChar: ev.endChar
														});
													}
												});
												s.voices.push(nv);
											});
										}
									});
								}
							}
						} else if (event.el_type === "bar") {
							if (inOverlay) {
								// delete the overlay events from this array without messing up this loop.
								inOverlay = false;
								ov.snip.push({ start: snipStart, len: kk - snipStart });
								ov.voice.push(event); // Also end the overlay with the barline.
							} else {
								// This keeps the voices lined up: if the overlay isn't in the first measure then we need a bunch of invisible rests.
								if (durationThisBar > 0)
									ov.voice.push({ el_type: "note", duration: durationThisBar, rest: { type: "invisible" }, startChar: event.startChar, endChar: event.endChar });
								ov.voice.push(event);
							}
							durationThisBar = 0;
						} else if (event.el_type === "note") {
							if (inOverlay) {
								ov.voice.push(event);
							} else if (!event.rest || event.rest.type !== 'spacer') {
								durationThisBar += event.duration;
							}
						} else if (event.el_type === "scale" || event.el_type === "stem" || event.el_type === "overlay" || event.el_type === "style" || event.el_type === "color") {
							// These types of events are duplicated on the overlay layer.
							// (Upstream also lists "transpose", which the parser does not make.)
							ov.voice.push(event);
						}
					}
					if (ov.hasOverlay && ov.snip.length === 0) {
						// there was no closing bar, so we didn't set the snip amount.
						ov.snip.push({ start: snipStart, len: voice.length - snipStart });
					}
				}
				for (let k = 0; k < overlayVoice.length; k++) {
					const ov = overlayVoice[k] as OverlayVoice;
					if (ov.hasOverlay) {
						ov.voice.splice(0, 0, { el_type: "stem", direction: "down" })
						staff.voices.push(ov.voice);
						// The voice that has the overlay.
						const voice = staff.voices[k] as BuildVoice;
						for (let kkk = ov.snip.length - 1; kkk >= 0; kkk--) {
							const snip = ov.snip[kkk] as { start: number; len: number };
							voice.splice(snip.start, snip.len);
							voice.splice(snip.start + 1, 0, { el_type: "stem", direction: "auto" });
							const indexOfLastBar = findLastBar(voice, snip.start);
							voice.splice(indexOfLastBar, 0, { el_type: "stem", direction: "up" });
						}
						// remove ending marks from the overlay voice so they are not repeated
						const overlay = staff.voices[staff.voices.length - 1] as BuildVoice;
						for (let kkk = 0; kkk < overlay.length; kkk++) {
							overlay[kkk] = Object.assign({}, overlay[kkk] as BuildVoiceItem);
							const el = overlay[kkk] as BuildVoiceItem;
							if (el.el_type === 'bar' && el.startEnding) {
								delete el.startEnding;
							}
							if (el.el_type === 'bar' && el.endEnding)
								delete el.endEnding;
						}
					}
				}
			}
		}
	}
	return madeChanges;
}


function findLastBar(voice: BuildVoice, start: number): number {
	let i = start - 1;
	// As upstream, an index past the end throws a TypeError.
	while (i > 0 && (voice[i] as BuildVoiceItem).el_type !== "bar")
		i--;
	return i;
}

function fixTitles(lines: BuildLine[]): void {
	// We might have name and subname defined. We now know what line everything is on, so we can determine which to use.
	let firstMusicLine = true;
	for (const line of lines) {
		if (line.staff) {
			for (const staff of line.staff) {
				if (staff.title) {
					let hasATitle = false;
					for (let k = 0; k < staff.title.length; k++) {
						const title = staff.title[k];
						if (title) {
							// Not fixed yet: each staff is fixed once.
							staff.title[k] = (firstMusicLine) ? (title as VoiceTitle).name : (title as VoiceTitle).subname;
							if (staff.title[k])
								hasATitle = true;
							else
								staff.title[k] = '';
						} else
							staff.title[k] = '';
					}
					if (!hasATitle)
						delete staff.title;
				}
			}
			firstMusicLine = false;
		}
	}
}

function cleanUpSlursInLine(line: BuildVoice, staffNum: number, voiceNum: number, currSlur: OpenSlurs): void {
	const staffSlurs = currSlur[staffNum] ?? [];
	currSlur[staffNum] = staffSlurs;
	// The open slurs of the voice, by the position in the chord: the labels, from the last one opened.
	const slurs = staffSlurs[voiceNum] ?? [];
	staffSlurs[voiceNum] = slurs;
	let x;
	//			let lyr = null;	// TODO-PER: debugging.

	// Ends num slurs: adds their labels to endSlur, and returns the last.
	const addEndSlur = function (endSlur: number[], num: number, chordPos: number): number {
		if (slurs[chordPos] === undefined) {
			// There isn't an exact match for note position, but we'll take any other open slur.
			for (x = 0; x < slurs.length; x++) {
				if (slurs[x] !== undefined) {
					chordPos = x;
					break;
				}
			}
			if (slurs[chordPos] === undefined) {
				let offNum = chordPos * 100 + 1;
				endSlur.forEach(function (x) { if (offNum === x) --offNum; });
				slurs[chordPos] = [offNum];
			}
		}
		const open = slurs[chordPos] as number[]; // set above
		let slurNum;
		for (let i = 0; i < num; i++) {
			// Undefined when more slurs end than are open, which upstream adds too.
			slurNum = open.pop() as number;
			endSlur.push(slurNum);
			//					lyr.syllable += '<' + slurNum;	// TODO-PER: debugging
		}
		if (open.length === 0)
			// eslint-disable-next-line @typescript-eslint/no-array-delete, @typescript-eslint/no-dynamic-delete -- leaves a hole, which addEndSlur looks for
			delete slurs[chordPos];
		return slurNum as number; // num is at least 1
	};

	const addStartSlur = function (obj: { startSlur?: SlurStarts; dottedSlur?: boolean }, num: number, chordPos: number, usedNums?: number[]): void {
		const startSlur: SlurProperties[] = [];
		obj.startSlur = startSlur;
		let open = slurs[chordPos];
		if (open === undefined) {
			open = [];
			slurs[chordPos] = open;
		}
		let nextNum = chordPos * 100 + 1;
		for (let i = 0; i < num; i++) {
			if (usedNums) {
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
			}
			open.forEach(function (x) { if (nextNum === x) ++nextNum; });
			open.forEach(function (x) { if (nextNum === x) ++nextNum; });

			open.push(nextNum);
			const slur: SlurProperties = { label: nextNum };
			startSlur.push(slur);
			if (obj.dottedSlur) {
				slur.style = 'dotted';
				delete obj.dottedSlur;
			}
			//					lyr.syllable += ' ' + nextNum + '>';	// TODO-PER:debugging
			nextNum++;
		}
	};

	// The counts of the parse become numbered slurs here.
	for (const el of line) {
		//				if (el.lyric === undefined)	// TODO-PER: debugging
		//					el.lyric = [{ divider: '-' }];	// TODO-PER: debugging
		//				lyr = el.lyric[0];	// TODO-PER: debugging
		//				lyr.syllable = '';	// TODO-PER: debugging
		if (el.el_type === 'note') {
			if (el.gracenotes) {
				for (const grace of el.gracenotes) {
					if (grace.endSlur) {
						const gg = grace.endSlur as number;
						const endSlur: number[] = [];
						grace.endSlur = endSlur;
						for (let ggg = 0; ggg < gg; ggg++)
							addEndSlur(endSlur, 1, 20);
					}
					if (grace.startSlur) {
						x = grace.startSlur as number;
						addStartSlur(grace, x, 20);
					}
				}
			}
			if (el.endSlur) {
				x = el.endSlur as number;
				const endSlur: number[] = [];
				el.endSlur = endSlur;
				addEndSlur(endSlur, x, 0);
			}
			if (el.startSlur) {
				x = el.startSlur as number;
				addStartSlur(el, x, 0);
			}
			if (el.pitches) {
				const usedNums: number[] = [];
				for (let p = 0; p < el.pitches.length; p++) {
					const pitch = el.pitches[p] as BuildPitch;
					if (pitch.endSlur) {
						const k = pitch.endSlur as number;
						const endSlur: number[] = [];
						pitch.endSlur = endSlur;
						for (let j = 0; j < k; j++) {
							const slurNum = addEndSlur(endSlur, 1, p + 1);
							usedNums.push(slurNum);
						}
					}
				}
				for (let p = 0; p < el.pitches.length; p++) {
					const pitch = el.pitches[p] as BuildPitch;
					if (pitch.startSlur) {
						x = pitch.startSlur as number;
						addStartSlur(pitch, x, p + 1, usedNums);
					}
				}
				// Correct for the weird gracenote case where ({g}a) should match.
				// The end slur was already assigned to the note, and needs to be moved to the first note of the graces.
				// The slurs are numbered by now.
				const first = el.pitches[0] as BuildPitch & { startSlur?: SlurProperties[]; endSlur?: number[] };
				const firstGrace = el.gracenotes?.[0] as (BuildGraceNote & { endSlur?: number[] }) | undefined;
				if (el.gracenotes && first.endSlur && first.endSlur[0] === 100 && first.startSlur) {
					const label = (first.startSlur[0] as SlurProperties).label;
					// As upstream, an empty list of grace notes throws a TypeError here.
					if ((firstGrace as BuildGraceNote & { endSlur?: number[] }).endSlur)
						(firstGrace as BuildGraceNote & { endSlur: number[] }).endSlur.push(label);
					else
						(firstGrace as BuildGraceNote).endSlur = [label];
					if (first.endSlur.length === 1)
						delete first.endSlur;
					else // the first is 100, checked above (upstream also checks the last, which is never reached)
						first.endSlur.shift();
					// As upstream, this throws a TypeError when no slur is open on the first chord note.
					const open = slurs[1] as number[];
					if (open.length === 1)
						// eslint-disable-next-line @typescript-eslint/no-array-delete -- leaves a hole, as addEndSlur expects
						delete slurs[1];
					else
						open.pop();
				}
			}
		}
	}
}

// Wrapping counts written bars. Split a compressed rest only at boundaries
// written in another voice, leaving shared stretches of silence compressed.
function splitMultiMeasureRests(staves: BuildStaff[]): void {
	const voices = staves.flatMap(staff => staff.voices);
	type MultiRest = BuildNote & { rest: NoteRest & { text: number } };
	const isMultiRest = (el: BuildVoiceItem): el is MultiRest => el.el_type === 'note' && el.rest?.type === 'multimeasure' && (el.rest.text as number) > 1;
	if (voices.length < 2 || !voices.some(voice => voice.some(isMultiRest)))
		return;

	const breaks = new Set([0]);
	const rests: Array<{ voice: BuildVoice; index: number; measure: number }> = [];
	for (const voice of voices) {
		let measure = 0;
		for (const [index, el] of voice.entries()) {
			if (el.el_type === 'bar') {
				breaks.add(++measure);
			} else if (isMultiRest(el)) {
				rests.push({ voice, index, measure });
				measure += el.rest.text - 1;
			}
		}
	}

	// Follow only written boundaries, even for very large rest counts.
	const boundaries = Array.from(breaks).sort((a, b) => a - b);
	const nextBar = new Map<number, number>();
	for (let i = 1; i < boundaries.length; i++)
		nextBar.set(boundaries[i - 1] as number, boundaries[i] as number);

	// Work backwards so inserting bars doesn't invalidate later indices.
	for (const { voice, index, measure } of rests.reverse()) {
		const el = voice[index] as MultiRest; // found above
		const duration = el.duration / el.rest.text;
		const end = measure + el.rest.text;
		const next = nextBar.get(measure);
		if (next === undefined || next >= end) continue;
		let start = measure;
		const parts: BuildVoice = [];
		const addRest = (count: number): void => {
			const rest: NoteRest = count === 1 ? { type: 'whole' } : { type: 'multimeasure', text: count };
			// Keep annotations on the first rest and the source range on all parts.
			// The duration is set below.
			const note = parts.length ? { el_type: 'note', startChar: el.startChar, endChar: el.endChar } as BuildNote : el;
			parts.push({ ...note, rest, duration: count * duration });
		};
		// The next bar is undefined after the last one, which ends the loop.
		let bar: number | undefined;
		while ((bar = nextBar.get(start)) !== undefined && bar < end) {
			addRest(bar - start);
			parts.push({ el_type: 'bar', type: 'bar_thin', startChar: el.endChar, endChar: el.endChar });
			start = bar;
		}
		addRest(end - start);
		voice.splice(index, 1, ...parts);
	}
}

function wrapMusicLines(lines: BuildLine[], barsperstaff: number): boolean {
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] as BuildLine;
		if (line.staff !== undefined) {
			for (let s = 0; s < line.staff.length; s++) {
				const permanentItems: BuildVoice = [];
				const staff = line.staff[s] as BuildStaff;
				for (let v = 0; v < staff.voices.length; v++) {
					const voice = staff.voices[v] as BuildVoice;
					let barNumThisLine = 0;
					for (let n = 0; n < voice.length; n++) {
						const el = voice[n] as BuildVoiceItem;
						if (el.el_type === 'bar') {
							barNumThisLine++;
							if (barNumThisLine >= barsperstaff) {
								// push everything else to the next line, if there is anything else,
								// and there is a next line. If there isn't a next line, create one.
								if (n < voice.length - 1) {
									let nextLine = getNextMusicLine(lines, i);
									if (!nextLine) {
										const cp = JSON.parse(JSON.stringify(line)) as BuildMusicLine;
										nextLine = Object.assign({}, cp);
										lines.push(nextLine);
										for (const nextStaff of nextLine.staff) {
											for (let vv = 0; vv < nextStaff.voices.length; vv++)
												nextStaff.voices[vv] = [];
										}
									}
									const startElement = n + 1;
									const section = voice.slice(startElement);
									staff.voices[v] = voice.slice(0, startElement);
									// As upstream, a next line with fewer staffs throws a TypeError here.
									const nextStaff = nextLine.staff[s] as BuildStaff;
									nextStaff.voices[v] = permanentItems.concat(section.concat(nextStaff.voices[v] as BuildVoice));
									return true;
								}
							}
						} else if (!(el as { duration?: unknown }).duration) {
							// Items without a duration; a tempo's duration is a list, so it is not one of them.
							permanentItems.push(el);
						}
					}
				}
			}
		}
	}
	return false;
}

function getPrevMusicLine(lines: BuildLine[], currentLine: number): BuildMusicLine | null {
	if (lines.length <= currentLine)
		return null
	// If the current line doesn't have music, search backwards until one is found.
	while (currentLine >= 0) {
		const line = lines[currentLine] as BuildLine;
		if (line.staff)
			return line;
		currentLine--;
	}
	return null;
}

function getNextMusicLine(lines: BuildLine[], currentLine: number): BuildMusicLine | null {
	currentLine++;
	while (lines.length > currentLine) {
		const line = lines[currentLine] as BuildLine;
		if (line.staff)
			return line;
		currentLine++;
	}
	return null;
}

function getLastNote(builder: TuneBuilder): BuildNote | null {
	const line = builder.lines[builder.lineNum];
	if (!line) return null
	if (!line.staff) return null
	const staff = line.staff[builder.staffNum];
	if (!staff) return null
	const voice = staff.voices[builder.voiceNum]
	if (!voice) return null
	for (let i = voice.length - 1; i >= 0; i--) {
		const el = voice[i] as BuildVoiceItem;
		if (el.el_type === 'note') {
			return el;
		}
	}
	return null;
}

function getDuration(el: ParsedNote): number {
	if (el.duration) return el.duration;
	return 0;
}

function closeLine(builder: TuneBuilder): void {
	if (builder.potentialStartBeam && builder.potentialEndBeam) {
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}

function containsNotes(voice: BuildVoice): boolean {
	for (const el of voice) {
		if (el.el_type === 'note' || el.el_type === 'bar')
			return true;
	}
	return false;
}

function containsNotesStrict(voice: BuildVoice): boolean {
	for (const el of voice) {
		if (el.el_type === 'note' && (el.rest === undefined || el.chord !== undefined))
			return true;
	}
	return false;
}

function pushLine(builder: TuneBuilder, hash: SubtitleLine | TextLine | SeparatorLine | NewPageLine): void {
	if (builder.vskipPending) {
		hash.vskip = builder.vskipPending;
		builder.vskipPending = undefined;
	}
	builder.lines.push(hash);
}

function pushNote(builder: TuneBuilder, hp: BuildVoiceItem): void {
	const voiceDefs = builder.voiceDefs;
	const currentVoiceName = builder.currentVoiceName;
	//console.log("pushNote", builder.lineNum, builder.staffNum, hp.pitches ? JSON.stringify(hp.pitches) : hp.pitches)
	// appendElement checked that the line has the staff.
	const currStaff = (builder.lines[builder.lineNum] as BuildMusicLine).staff[builder.staffNum] as BuildStaff;

	if (hp.el_type === 'note') {
		// The working clef is set while the staff is built.
		const workingClef = currStaff.workingClef as ParseClef;
		if (hp.pitches !== undefined) {
			const mid = workingClef.verticalPos;
			hp.pitches.forEach(function (p) { p.verticalPos = p.pitch - mid; });
		}
		if (hp.gracenotes !== undefined) {
			const mid2 = workingClef.verticalPos;
			hp.gracenotes.forEach(function (p) { p.verticalPos = p.pitch - mid2; });
		}
	}
	if (currStaff.voices.length <= builder.voiceNum) {
		//console.log("should create?", currentVoiceName, voiceDefs)
		let voiceDef = voiceDefs[currentVoiceName];
		if (!voiceDef) {
			voiceDef = {};
			voiceDefs[currentVoiceName] = voiceDef;
		}
		createVoice(builder, voiceDef)
	}
	// As upstream, a hole in the voices throws a TypeError here.
	(currStaff.voices[builder.voiceNum] as BuildVoice).push(hp);
}

function endBeamHere(hashParams: ParsedNote, builder: TuneBuilder): void {
	(builder.potentialStartBeam as ParsedNote).startBeam = true; // the caller checked
	hashParams.endBeam = true;
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}
function endBeamLast(builder: TuneBuilder): void {
	if (builder.potentialStartBeam !== undefined && builder.potentialEndBeam !== undefined) {	// Do we have a set of notes to beam?
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}

function setLineFont(builder: TuneBuilder, type: LineFontName, font: Font): void {
	// If we haven't encountered the font type yet then we are using the default font so it doesn't
	// need to be noted. If we have encountered it, then only record it if it is different from the last time.
	const running = builder.runningFonts[type];
	if (running) {
		let isDifferent = false;
		const keys = Object.keys(font) as Array<keyof Font>;
		for (const key of keys) {
			if (running[key] !== font[key])
				isDifferent = true;
		}
		if (isDifferent) {
			// The staff was just made.
			((builder.lines[builder.lineNum] as BuildMusicLine).staff[builder.staffNum] as BuildStaff)[type] = font;
		}
	}
	builder.runningFonts[type] = font;
}

function createVoice(builder: TuneBuilder, params: VoiceParams): void {
	//console.log("createVoice", params)
	// The line and the staff exist when a voice is created.
	const thisStaff = (builder.lines[builder.lineNum] as BuildMusicLine).staff[builder.staffNum] as BuildStaff;
	thisStaff.voices[builder.voiceNum] = [];
	if (!thisStaff.title)
		thisStaff.title = [];
	thisStaff.title[builder.voiceNum] = { name: params.name, subname: params.subname };
	if (params.style)
		builder.appendElement('style', null, null, { head: params.style });
	if (params.stem)
		builder.appendElement('stem', null, null, { direction: params.stem });
	else if (builder.voiceNum > 0) {
		const firstVoice = thisStaff.voices[0];
		if (firstVoice !== undefined) {
			// Upstream looks for a stem with `voices[0].el_type`, which the voice
			// does not have, so it always adds one (see UPSTREAM-BUGS.md).
			const stem: VoiceItemStem = { el_type: 'stem', direction: 'up' };
			firstVoice.splice(0, 0, stem);
		}
		builder.appendElement('stem', null, null, { direction: 'down' });
	}
	if (params.scale)
		builder.appendElement('scale', null, null, { size: params.scale });
	if (params.color)
		builder.appendElement('color', null, null, { color: params.color });
}

function createStaff(builder: TuneBuilder, params: NewLineParams): void {
	if (params.key.impliedNaturals) {
		params.key.accidentals = params.key.accidentals.concat(params.key.impliedNaturals);
		delete params.key.impliedNaturals;
	}

	// The line exists when a staff is created.
	const line = builder.lines[builder.lineNum] as BuildMusicLine;
	const staff: BuildStaff = { voices: [], clef: params.clef, key: params.key, workingClef: params.clef };
	line.staff[builder.staffNum] = staff;
	if (params.stafflines !== undefined) {
		staff.clef.stafflines = params.stafflines;
		(staff.workingClef as ParseClef).stafflines = params.stafflines;
	}
	if (params.staffscale) {
		staff.staffscale = params.staffscale;
	}
	// (Upstream also sets the annotation font, which the music parser does not pass.)
	if (params.gchordfont) setLineFont(builder, "gchordfont", params.gchordfont);
	if (params.tripletfont) setLineFont(builder, "tripletfont", params.tripletfont);
	if (params.vocalfont) setLineFont(builder, "vocalfont", params.vocalfont);
	if (params.bracket) staff.bracket = params.bracket;
	if (params.brace) staff.brace = params.brace;
	if (params.connectBarLines) staff.connectBarLines = params.connectBarLines;
	if (params.barNumber) staff.barNumber = params.barNumber;
	createVoice(builder, params);
	// Some stuff just happens for the first voice
	if (params.part)
		builder.appendElement('part', params.part.startChar, params.part.endChar, { title: params.part.title });
	if (params.meter !== undefined) staff.meter = params.meter;
	if (builder.vskipPending) {
		line.vskip = builder.vskipPending;
		builder.vskipPending = undefined;
	}
}

function createLine(builder: TuneBuilder, params: NewLineParams): void {
	builder.lines[builder.lineNum] = { staff: [] };
	createStaff(builder, params);
}

function voiceUseful(lines: BuildLine[], voiceNum: number): boolean | 'not-found' {
	let isUseful = false
	let voiceExists = false
	for (const line of lines) {
		const staves = line.staff;
		if (staves) {
			for (const staff of staves) {
				const voice = staff.voices[voiceNum];
				if (voiceNum < staff.voices.length) {
					voiceExists = true
					// As upstream, a hole in the voices throws a TypeError here.
					for (const el of voice as BuildVoice) {
						if (el.el_type === 'note' && (!el.rest || el.chord))
							isUseful = true
					}
				}
			}
		}
	}
	if (!voiceExists)
		return 'not-found'
	return isUseful
}

function deleteVoice(lines: BuildLine[], voiceNum: number): void {
	for (const line of lines) {
		const staves = line.staff;
		if (staves) {
			for (const staff of staves) {
				if (voiceNum < staff.voices.length) {
					staff.voices.splice(voiceNum, 1)
				}
			}
		}
	}
}

function noWarnBeforeTitle(lines: BuildLine[]): void {
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i] as BuildLine
		if (line.subtitle) {
			const previousLine = lines[i-1] as BuildLine
			if (previousLine.staff) {
				for (const staff of previousLine.staff) {
					for (const voice of staff.voices) {
						// As upstream, an empty voice throws a TypeError here.
						if ((voice[voice.length-1] as BuildVoiceItem).el_type === "key") {
							// There was a key change after a subtitle.
							// Remove the courtesy key change.
							voice.pop()
							// Also, the new key signature might have some naturals, remove that.
							// (This moves the outer loop on, too.)
							let nextLine = lines[i]
							while (i < lines.length && !(nextLine as BuildLine).staff) {
								i++
								nextLine = lines[i]
							}
							if (nextLine?.staff) {
								for (const nextStaff of nextLine.staff) {
									const accidentals = nextStaff.key.accidentals
									const newAccidentals = []
									for (const accidental of accidentals) {
										if (accidental.acc !== 'natural')
											newAccidentals.push(accidental)
									}
									nextStaff.key.accidentals = newAccidentals
								}
							}
						}
					}
				}
			}
		}
	}
}

export default TuneBuilder;
