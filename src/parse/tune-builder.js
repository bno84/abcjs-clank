import parseKeyVoice from './abc_parse_key_voice.ts';

class TuneBuilder {
	tune;
	/** The parameters of the last new line of each voice, by V: id. */
	voiceDefs = {}
	currentVoiceName = ''
	// The note that a beam would start on, and the last note of it so far.
	potentialStartBeam = undefined;
	potentialEndBeam = undefined;
	// Space for the next line, from %%vskip.
	vskipPending = undefined;
	// Where the next item goes.
	staffNum = 0;
	voiceNum = 0;
	lineNum = 0;
	// The fonts in use, to know which font changes to record on a staff.
	runningFonts = {};

	constructor(tune) {
		this.tune = tune;
		this.reset();
	}

	/** The tune's lines while they are built: see BuildLine. */
	get lines() {
		return this.tune.lines;
	}

	set lines(lines) {
		// cleanUp has finished them when the tune is read.
		this.tune.lines = lines;
	}

	// Starts a new tune. The voice definitions, a pending %%vskip and an
	// unfinished beam of a tune that stopped early (header_only,
	// stop_on_warning) carry over, as they did when this state was on the tune.
	reset() {
		this.tune.reset();
		this.staffNum = 0;
		this.voiceNum = 0;
		this.lineNum = 0;
		this.runningFonts = {};
	}

	setVisualTranspose(visualTranspose) {
		const tune = this.tune;
		if (visualTranspose!==undefined)
			tune.visualTranspose = visualTranspose;
	}

	/**
	 * Finishes the tune: see BuildLine. Returns the slurs still open at the
	 * end, by staff and voice.
	 */
	cleanUp(barsperstaff, staffnonote, currSlur) {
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
		const lines = this.lines;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]; // no line is null yet at i
			if (line.staff !== undefined) {
				const staffs = line.staff;
				let hasAny = false;
				for (let s = 0; s < staffs.length; s++) {
					const staff = staffs[s];
					if (staff === undefined) {
						anyDeleted = true;
						staffs[s] = null;
						//tune.lines[i].staff[s] = { voices: []};	// TODO-PER: There was a part missing in the abc music. How should we recover?
					} else {
						const voices = staff.voices; // not null before s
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
					line.staff = line.staff.filter(function (line) { return !!line });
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
					const staffs = line.staff;
					for (let s = 0; s < staffs.length; s++) {
						let keepThis = false;
						const staff = staffs[s]; // the staffs were filtered above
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
						line.staff = line.staff.filter(function (staff) { return !!staff });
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
					const thisStaff = staff[staffNum];
					parseKeyVoice.fixClef(thisStaff.clef);
					for (let voiceNum = 0; voiceNum < thisStaff.voices.length; voiceNum++) {
						const voice = thisStaff.voices[voiceNum];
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
								(nextLine.staff[0]).barNumber = last.barNumber;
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

	addTieToLastNote(dottedTie) {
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

	appendElement(type, startChar, endChar, params) {
		const lines = this.lines;
		// The parameters become the item.
		const hashParams = params;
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
			const note = params; // the parameters of a note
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

			// end_beam goes on rests and notes which precede rests _except_ when a rest (or set of adjacent rests) has normal notes on both sides (no spaces)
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
		if (lines.length <= this.lineNum || (lines[this.lineNum]).staff.length <= this.staffNum) {
			//console.log("pushNote IGNORED", tune.lines[this.lineNum])
			// TODO-PER: This prevents a crash, but it drops the element. Need to figure out how to start a new line, or delay adding this.
			return false;
		}

		pushNote(this, hashParams); // with its el_type, it is an item
		return true
	}

	appendStartingElement(type, startChar, endChar, hashParams2) {
		//console.log('appendStartingElement', hashParams2)
		// If we're in the middle of beaming, then end the beam.
		closeLine(this);

		// We only ever want implied naturals the first time.
		let impliedNaturals;
		if (type === 'key') {
			const key = hashParams2;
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
			const first = staff[0];
			staff[this.staffNum] = {
				clef: Object.assign({}, first.clef),
				key: Object.assign({}, first.key),
				...(first.meter ? { meter: Object.assign({}, first.meter) } : {}),
				workingClef: Object.assign({}, first.workingClef),
				voices: [[]],
			};
		}
		const thisStaff = staff[this.staffNum]; // a hole throws below, as upstream
		// If tune is a clef type, then we replace the working clef on the line. This is kept separate from
		// the clef in case there is an inline clef field. We need to know what the current position for
		// the note is.
		if (type === 'clef') {
			thisStaff.workingClef = hashParams;
		}

		// These elements should not be added twice, so if the element exists on tune line without a note or bar before it, just replace the staff version.
		// The clone becomes the item.
		const item = hashParams;
		// As upstream, a missing voice throws a TypeError here.
		const voice = thisStaff.voices[this.voiceNum];
		for (let i = 0; i < voice.length; i++) {
			const el = voice[i];
			if (el.el_type === 'note' || el.el_type === 'bar') {
				item.el_type = type;
				item.startChar = startChar;
				item.endChar = endChar;
				if (impliedNaturals)
					item.accidentals = impliedNaturals.concat(item.accidentals);
				voice.push(item);
				return;
			}
			if (el.el_type === type) {
				item.el_type = type;
				item.startChar = startChar;
				item.endChar = endChar;
				if (impliedNaturals)
					item.accidentals = impliedNaturals.concat(item.accidentals);
				voice[i] = item;
				return;
			}
		}
		// We didn't see either that type or a note, so replace the element to the staff.
		if (type === 'clef')
			thisStaff.clef = hashParams2;
		else if (type === 'key')
			thisStaff.key = hashParams2;
		else
			thisStaff.meter = hashParams2;
	}

	addSubtitle(str, info) {
		pushLine(this, { subtitle: { text: str, startChar: info.startChar, endChar: info.endChar } });
	}

	addSpacing(num) {
		this.vskipPending = num;
	}

	addNewPage(num) {
		pushLine(this, { newpage: num });
	}

	addSeparator(spaceAbove, spaceBelow, lineLength, info) {
		pushLine(this, { separator: { spaceAbove: Math.round(spaceAbove), spaceBelow: Math.round(spaceBelow), lineLength: Math.round(lineLength), startChar: info.startChar, endChar: info.endChar } });
	}

	addText(str, info) {
		pushLine(this, { text: { text: str, startChar: info.startChar, endChar: info.endChar } });
	}

	addCentered(str) {
		pushLine(this, { text: [{ text: str, center: true }] });
	}

	//	anyVoiceContainsNotes: function(line) {
	//		for (let i = 0; i < line.staff.voices.length; i++) {
	//			if (containsNotes(line.staff.voices[i]))
	//				return true;
	//		}
	//		return false;
	//	},
	changeVoiceScale(scale) {
		this.appendElement('scale', null, null, { size: scale });
	}
	changeVoiceColor(color) {
		this.appendElement('color', null, null, { color: color });
	}

	startNewLine(params) {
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

	setRunningFont(type, font) {
		// This is called at tune start to set the current default fonts so we know whether to record a change.
		this.runningFonts[type] = font;
	}

	setBarNumberImmediate(barNumber) {
		// If tune is called right at the beginning of a line, then correct the measure number that is already written.
		// If tune is called at the beginning of a measure, then correct the measure number that was just created.
		// If tune is called in the middle of a measure, then subtract one from it, because it will be incremented before applied.
		const currentVoice = this.getCurrentVoice();
		if (currentVoice && currentVoice.length > 0) {
			const lastElement = currentVoice[currentVoice.length - 1];
			if (lastElement.el_type === 'bar') {
				if (lastElement.barNumber !== undefined) // the measure number might not be written for tune bar, don't override that.
					lastElement.barNumber = barNumber;
			} else
				return barNumber - 1;
		}
		return barNumber;
	}

	isPastLastLine() {
		// The current line is not created yet.
		return this.lines.length <= this.lineNum;
	}

	hasBeginMusic() {
		// return true if there exists at least one line that contains "staff"
		for (const line of this.lines) {
			if (line.staff)
				return true;
		}
		return false;
	}

	/** The voice that items go into, or null before it has a line. */
	getCurrentVoice() {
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

	setCurrentVoice(staffNum, voiceNum, name) {
		const lines = this.lines;
		//console.log("setCurrentVoice", this.lineNum, staffNum, voiceNum, name, this.voiceDefs)
		this.staffNum = staffNum;
		this.voiceNum = voiceNum;
		this.currentVoiceName = name
		let i;
		for (i = 0; i < lines.length; i++) {
			const staffs = (lines[i]).staff;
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

	addMetaText(key, value, info) {
		const tune = this.tune;
		let current = tune.metaText[key];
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
				// the runs become "[object Object]", as upstream
				tune.metaText[key] = typeof current === 'string' ? current.concat(String(value)) : current.concat(value)
			}
			// As upstream, this throws when the field has no position.
			(tune.metaTextInfo[key]).endChar = info.endChar;
		}
	}

	addMetaTextArray(key, value, info) {
		const tune = this.tune;
		const current = tune.metaText[key];
		if (current === undefined) {
			tune.metaText[key] = [value];
			tune.metaTextInfo[key] = info;
		} else {
			// As upstream, this throws when addMetaText made the field a string.
			current.push(value);
			(tune.metaTextInfo[key]).endChar = info.endChar;
		}
	}
	addMetaTextObj(key, value, info) {
		const tune = this.tune;
		tune.metaText[key] = value;
		tune.metaTextInfo[key] = info;
	}
}

function isArrayOfStrings(arr) {
	if (!arr) return false
	if (typeof arr === "string") return false
	//let str = ''
	for (let i = 0; i < arr.length; i++) {
		if (typeof arr[i] !== 'string')
			return false
	}
	return true
}

function simplifyMetaText(tune) {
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


function resolveOverlays(lines) {
	// TODO-PER: maybe a better algorithm than the following:
	// do a pass to find all the overlays - return a count
	// (this first pass also removes the overlays and returns them)
	// do a pass of creating voices with all the measures with invisible rests for all lines
	// do a pass of inserting the overlays

	let madeChanges = false;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.staff) {
			for (let j = 0; j < line.staff.length; j++) {
				const staff = line.staff[j];
				const overlayVoice = [];
				for (let k = 0; k < staff.voices.length; k++) {
					const voice = staff.voices[k];
					const ov = { hasOverlay: false, voice: [], snip: [] };
					overlayVoice.push(ov);
					let durationThisBar = 0;
					let inOverlay = false;
					let snipStart = -1;
					for (let kk = 0; kk < voice.length; kk++) {
						const event = voice[kk];
						if (event.el_type === "overlay" && !inOverlay) {
							madeChanges = true;
							inOverlay = true;
							snipStart = kk;
							ov.hasOverlay = true;

							// TODO-PER: This looks like it can create a completely blank voice but I'm not sure how. That doesn't seem to hurt anything, though, because I filter that out immediately afterward.
							for (let ii = 0; ii < i; ii++) {
								const earlierStaffs = (lines[ii]).staff;
								if (earlierStaffs) {
									earlierStaffs.forEach(s => {
										if (staff.voices.length >= s.voices.length) {
											s.voices.forEach(v => {
												const nv = [];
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
					const ov = overlayVoice[k];
					if (ov.hasOverlay) {
						ov.voice.splice(0, 0, { el_type: "stem", direction: "down" })
						staff.voices.push(ov.voice);
						// The voice that has the overlay.
						const voice = staff.voices[k];
						for (let kkk = ov.snip.length - 1; kkk >= 0; kkk--) {
							const snip = ov.snip[kkk];
							voice.splice(snip.start, snip.len);
							voice.splice(snip.start + 1, 0, { el_type: "stem", direction: "auto" });
							const indexOfLastBar = findLastBar(voice, snip.start);
							voice.splice(indexOfLastBar, 0, { el_type: "stem", direction: "up" });
						}
						// remove ending marks from the overlay voice so they are not repeated
						const overlay = staff.voices[staff.voices.length - 1];
						for (let kkk = 0; kkk < overlay.length; kkk++) {
							overlay[kkk] = Object.assign({}, overlay[kkk]);
							const el = overlay[kkk];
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

function findLastBar(voice, start) {
	let i = start - 1;
	// As upstream, an index past the end throws a TypeError.
	while (i > 0 && (voice[i]).el_type !== "bar")
		i--;
	return i;
}

function fixTitles(lines) {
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
							staff.title[k] = (firstMusicLine) ? title.name : title.subname;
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

function cleanUpSlursInLine(line, staffNum, voiceNum, currSlur) {
	const staffSlurs = currSlur[staffNum] ?? [];
	currSlur[staffNum] = staffSlurs;
	// The open slurs of the voice, by the position in the chord: the labels, from the last one opened.
	const slurs = staffSlurs[voiceNum] ?? [];
	staffSlurs[voiceNum] = slurs;
	let x;
	//			let lyr = null;	// TODO-PER: debugging.

	// Ends num slurs: adds their labels to endSlur, and returns the last.
	const addEndSlur = function (endSlur, num, chordPos) {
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
		const open = slurs[chordPos]; // set above
		let slurNum;
		for (let i = 0; i < num; i++) {
			// Undefined when more slurs end than are open, which upstream adds too.
			slurNum = open.pop();
			endSlur.push(slurNum);
			//					lyr.syllable += '<' + slurNum;	// TODO-PER: debugging
		}
		if (open.length === 0)
			// leaves a hole, which addEndSlur looks for
			delete slurs[chordPos];
		return slurNum; // num is at least 1
	};

	const addStartSlur = function (obj, num, chordPos, usedNums) {
		const startSlur = [];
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
			const slur = { label: nextNum };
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
						const gg = grace.endSlur;
						const endSlur = [];
						grace.endSlur = endSlur;
						for (let ggg = 0; ggg < gg; ggg++)
							addEndSlur(endSlur, 1, 20);
					}
					if (grace.startSlur) {
						x = grace.startSlur;
						addStartSlur(grace, x, 20);
					}
				}
			}
			if (el.endSlur) {
				x = el.endSlur;
				const endSlur = [];
				el.endSlur = endSlur;
				addEndSlur(endSlur, x, 0);
			}
			if (el.startSlur) {
				x = el.startSlur;
				addStartSlur(el, x, 0);
			}
			if (el.pitches) {
				const usedNums = [];
				for (let p = 0; p < el.pitches.length; p++) {
					const pitch = el.pitches[p];
					if (pitch.endSlur) {
						const k = pitch.endSlur;
						const endSlur = [];
						pitch.endSlur = endSlur;
						for (let j = 0; j < k; j++) {
							const slurNum = addEndSlur(endSlur, 1, p + 1);
							usedNums.push(slurNum);
						}
					}
				}
				for (let p = 0; p < el.pitches.length; p++) {
					const pitch = el.pitches[p];
					if (pitch.startSlur) {
						x = pitch.startSlur;
						addStartSlur(pitch, x, p + 1, usedNums);
					}
				}
				// Correct for the weird gracenote case where ({g}a) should match.
				// The end slur was already assigned to the note, and needs to be moved to the first note of the graces.
				// The slurs are numbered by now.
				const first = el.pitches[0];
				const firstGrace = el.gracenotes?.[0];
				if (el.gracenotes && first.endSlur && first.endSlur[0] === 100 && first.startSlur) {
					const label = (first.startSlur[0]).label;
					// As upstream, an empty list of grace notes throws a TypeError here.
					if (firstGrace.endSlur)
						firstGrace.endSlur.push(label);
					else
						firstGrace.endSlur = [label];
					if (first.endSlur.length === 1)
						delete first.endSlur;
					else // the first is 100, checked above (upstream also checks the last, which is never reached)
						first.endSlur.shift();
					// As upstream, this throws a TypeError when no slur is open on the first chord note.
					const open = slurs[1];
					if (open.length === 1)
						// leaves a hole, as addEndSlur expects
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
function splitMultiMeasureRests(staves) {
	const voices = staves.flatMap(staff => staff.voices);

	const isMultiRest = (el) => el.el_type === 'note' && el.rest?.type === 'multimeasure' && (el.rest.text) > 1;
	if (voices.length < 2 || !voices.some(voice => voice.some(isMultiRest)))
		return;

	const breaks = new Set([0]);
	const rests = [];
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
	const nextBar = new Map ();
	for (let i = 1; i < boundaries.length; i++)
		nextBar.set(boundaries[i - 1], boundaries[i]);

	// Work backwards so inserting bars doesn't invalidate later indices.
	for (const { voice, index, measure } of rests.reverse()) {
		const el = voice[index]; // found above
		const duration = el.duration / el.rest.text;
		const end = measure + el.rest.text;
		const next = nextBar.get(measure);
		if (next === undefined || next >= end) continue;
		let start = measure;
		const parts = [];
		const addRest = (count) => {
			const rest = count === 1 ? { type: 'whole' } : { type: 'multimeasure', text: count };
			// Keep annotations on the first rest and the source range on all parts.
			// The duration is set below.
			const note = parts.length ? { el_type: 'note', startChar: el.startChar, endChar: el.endChar } : el;
			parts.push({ ...note, rest, duration: count * duration });
		};
		// The next bar is undefined after the last one, which ends the loop.
		let bar;
		while ((bar = nextBar.get(start)) !== undefined && bar < end) {
			addRest(bar - start);
			parts.push({ el_type: 'bar', type: 'bar_thin', startChar: el.endChar, endChar: el.endChar });
			start = bar;
		}
		addRest(end - start);
		voice.splice(index, 1, ...parts);
	}
}

function wrapMusicLines(lines, barsperstaff) {
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.staff !== undefined) {
			for (let s = 0; s < line.staff.length; s++) {
				const permanentItems = [];
				const staff = line.staff[s];
				for (let v = 0; v < staff.voices.length; v++) {
					const voice = staff.voices[v];
					let barNumThisLine = 0;
					for (let n = 0; n < voice.length; n++) {
						const el = voice[n];
						if (el.el_type === 'bar') {
							barNumThisLine++;
							if (barNumThisLine >= barsperstaff) {
								// push everything else to the next line, if there is anything else,
								// and there is a next line. If there isn't a next line, create one.
								if (n < voice.length - 1) {
									let nextLine = getNextMusicLine(lines, i);
									if (!nextLine) {
										const cp = JSON.parse(JSON.stringify(line));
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
									const nextStaff = nextLine.staff[s];
									nextStaff.voices[v] = permanentItems.concat(section.concat(nextStaff.voices[v]));
									return true;
								}
							}
						} else if (!el.duration) {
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

function getPrevMusicLine(lines, currentLine) {
	if (lines.length <= currentLine)
		return null
	// If the current line doesn't have music, search backwards until one is found.
	while (currentLine >= 0) {
		const line = lines[currentLine];
		if (line.staff)
			return line;
		currentLine--;
	}
	return null;
}

function getNextMusicLine(lines, currentLine) {
	currentLine++;
	while (lines.length > currentLine) {
		const line = lines[currentLine];
		if (line.staff)
			return line;
		currentLine++;
	}
	return null;
}

function getLastNote(builder) {
	const line = builder.lines[builder.lineNum];
	if (!line) return null
	if (!line.staff) return null
	const staff = line.staff[builder.staffNum];
	if (!staff) return null
	const voice = staff.voices[builder.voiceNum]
	if (!voice) return null
	for (let i = voice.length - 1; i >= 0; i--) {
		const el = voice[i];
		if (el.el_type === 'note') {
			return el;
		}
	}
	return null;
}

function getDuration(el) {
	if (el.duration) return el.duration;
	return 0;
}

function closeLine(builder) {
	if (builder.potentialStartBeam && builder.potentialEndBeam) {
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}

function containsNotes(voice) {
	for (const el of voice) {
		if (el.el_type === 'note' || el.el_type === 'bar')
			return true;
	}
	return false;
}

function containsNotesStrict(voice) {
	for (const el of voice) {
		if (el.el_type === 'note' && (el.rest === undefined || el.chord !== undefined))
			return true;
	}
	return false;
}

function pushLine(builder, hash) {
	if (builder.vskipPending) {
		hash.vskip = builder.vskipPending;
		builder.vskipPending = undefined;
	}
	builder.lines.push(hash);
}

function pushNote(builder, hp) {
	const voiceDefs = builder.voiceDefs;
	const currentVoiceName = builder.currentVoiceName;
	//console.log("pushNote", builder.lineNum, builder.staffNum, hp.pitches ? JSON.stringify(hp.pitches) : hp.pitches)
	// appendElement checked that the line has the staff.
	const currStaff = (builder.lines[builder.lineNum]).staff[builder.staffNum];

	if (hp.el_type === 'note') {
		// The working clef is set while the staff is built.
		const workingClef = currStaff.workingClef;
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
	(currStaff.voices[builder.voiceNum]).push(hp);
}

function endBeamHere(hashParams, builder) {
	(builder.potentialStartBeam).startBeam = true; // the caller checked
	hashParams.endBeam = true;
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}
function endBeamLast(builder) {
	if (builder.potentialStartBeam !== undefined && builder.potentialEndBeam !== undefined) {	// Do we have a set of notes to beam?
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	builder.potentialStartBeam = undefined;
	builder.potentialEndBeam = undefined;
}

function setLineFont(builder, type, font) {
	// If we haven't encountered the font type yet then we are using the default font so it doesn't
	// need to be noted. If we have encountered it, then only record it if it is different from the last time.
	const running = builder.runningFonts[type];
	if (running) {
		let isDifferent = false;
		const keys = Object.keys(font);
		for (const key of keys) {
			if (running[key] !== font[key])
				isDifferent = true;
		}
		if (isDifferent) {
			// The staff was just made.
			builder.lines[builder.lineNum].staff[builder.staffNum][type] = font;
		}
	}
	builder.runningFonts[type] = font;
}

function createVoice(builder, params) {
	//console.log("createVoice", params)
	// The line and the staff exist when a voice is created.
	const thisStaff = (builder.lines[builder.lineNum]).staff[builder.staffNum];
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
			const stem = { el_type: 'stem', direction: 'up' };
			firstVoice.splice(0, 0, stem);
		}
		builder.appendElement('stem', null, null, { direction: 'down' });
	}
	if (params.scale)
		builder.appendElement('scale', null, null, { size: params.scale });
	if (params.color)
		builder.appendElement('color', null, null, { color: params.color });
}

function createStaff(builder, params) {
	if (params.key.impliedNaturals) {
		params.key.accidentals = params.key.accidentals.concat(params.key.impliedNaturals);
		delete params.key.impliedNaturals;
	}

	// The line exists when a staff is created.
	const line = builder.lines[builder.lineNum];
	const staff = { voices: [], clef: params.clef, key: params.key, workingClef: params.clef };
	line.staff[builder.staffNum] = staff;
	if (params.stafflines !== undefined) {
		staff.clef.stafflines = params.stafflines;
		(staff.workingClef).stafflines = params.stafflines;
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

function createLine(builder, params) {
	builder.lines[builder.lineNum] = { staff: [] };
	createStaff(builder, params);
}

function voiceUseful(lines, voiceNum) {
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
					for (const el of voice) {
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

function deleteVoice(lines, voiceNum) {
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

function noWarnBeforeTitle(lines) {
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i]
		if (line.subtitle) {
			const previousLine = lines[i-1]
			if (previousLine.staff) {
				for (const staff of previousLine.staff) {
					for (const voice of staff.voices) {
						// As upstream, an empty voice throws a TypeError here.
						if (voice[voice.length-1].el_type === "key") {
							// There was a key change after a subtitle.
							// Remove the courtesy key change.
							voice.pop()
							// Also, the new key signature might have some naturals, remove that.
							// (This moves the outer loop on, too.)
							let nextLine = lines[i]
							while (i < lines.length && !nextLine.staff) {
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
