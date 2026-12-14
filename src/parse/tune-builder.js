import parseKeyVoice from './abc_parse_key_voice.ts';

class TuneBuilder {
	constructor(tune) {
		this.tune = tune;
		this.voiceDefs = {}
		this.currentVoiceName = ''
		// The note that a beam would start on, and the last note of it so far.
		this.potentialStartBeam = undefined;
		this.potentialEndBeam = undefined;
		// Space for the next line, from %%vskip.
		this.vskipPending = undefined;
		this.reset();
	}

	// Starts a new tune. The voice definitions, a pending %%vskip and an
	// unfinished beam of a tune that stopped early (header_only,
	// stop_on_warning) carry over, as they did when this state was on the tune.
	reset() {
		this.tune.reset();
		this.staffNum = 0;
		this.voiceNum = 0;
		this.lineNum = 0;
		// The fonts in use, to know which font changes to record on a staff.
		this.runningFonts = {};
	}

	setVisualTranspose(visualTranspose) {
		const tune = this.tune;
		if (visualTranspose!==undefined)
			tune.visualTranspose = visualTranspose;
	}

	cleanUp(barsperstaff, staffnonote, currSlur) {
		const tune = this.tune;
		closeLine(this);	// Close the last line.

		simplifyMetaText(tune)
		//addRichTextToAnnotationsAndLyrics(tune)

		// If the tempo was created with a string like "Allegro", then the duration of a beat needs to be set at the last moment, when it is most likely known.
		if (tune.metaText.tempo && tune.metaText.tempo.bpm && !tune.metaText.tempo.duration)
			tune.metaText.tempo.duration = [tune.getBeatLength()];

		noWarnBeforeTitle(tune)

		// Remove any blank lines
		let anyDeleted = false;
		let i, s, v;
		for (i = 0; i < tune.lines.length; i++) {
			if (tune.lines[i].staff !== undefined) {
				let hasAny = false;
				for (s = 0; s < tune.lines[i].staff.length; s++) {
					if (tune.lines[i].staff[s] === undefined) {
						anyDeleted = true;
						tune.lines[i].staff[s] = null;
						//tune.lines[i].staff[s] = { voices: []};	// TODO-PER: There was a part missing in the abc music. How should we recover?
					} else {
						for (v = 0; v < tune.lines[i].staff[s].voices.length; v++) {
							if (tune.lines[i].staff[s].voices[v] === undefined)
								tune.lines[i].staff[s].voices[v] = [];	// TODO-PER: There was a part missing in the abc music. How should we recover?
							else
								if (containsNotes(tune.lines[i].staff[s].voices[v])) hasAny = true;
						}
					}
				}
				if (!hasAny) {
					tune.lines[i] = null;
					anyDeleted = true;
				}
			}
		}
		if (anyDeleted) {
			tune.lines = tune.lines.filter(function (line) { return !!line });
			tune.lines.forEach(function (line) {
				if (line.staff)
					line.staff = line.staff.filter(function (line) { return !!line });
			});
		}

		for (const line of tune.lines) {
			if (line.staff) splitMultiMeasureRests(line.staff);
		}

		// if we exceeded the number of bars allowed on a line, then force a new line
		if (barsperstaff) {
			while (wrapMusicLines(tune.lines, barsperstaff)) {
				// This will keep wrapping until the end of the piece.
			}
		}

		// If we were passed staffnonote, then we want to get rid of all staffs that contain only rests.
		if (staffnonote) {
			anyDeleted = false;
			for (i = 0; i < tune.lines.length; i++) {
				if (tune.lines[i].staff !== undefined) {
					for (s = 0; s < tune.lines[i].staff.length; s++) {
						let keepThis = false;
						for (v = 0; v < tune.lines[i].staff[s].voices.length; v++) {
							if (containsNotesStrict(tune.lines[i].staff[s].voices[v])) {
								keepThis = true;
							}
						}
						if (!keepThis) {
							anyDeleted = true;
							tune.lines[i].staff[s] = null;
						}
					}
				}
			}
			if (anyDeleted) {
				tune.lines.forEach(function (line) {
					if (line.staff)
						line.staff = line.staff.filter(function (staff) { return !!staff });
				});
			}
		}

		fixTitles(tune.lines);

		// Remove the temporary working variables
		for (i = 0; i < tune.lines.length; i++) {
			if (tune.lines[i].staff) {
				for (s = 0; s < tune.lines[i].staff.length; s++)
					delete tune.lines[i].staff[s].workingClef;
			}
		}

		// If there are overlays, create new voices for them.
		let hadOverlays = false
		while (resolveOverlays(tune)) {
			hadOverlays = true
			// keep resolving overlays as long as any are found.
		}
		if (hadOverlays) {
			// remove any blank lines that got inserted - not sure how that happened.
			let voiceNum = 0
			let isUseful = voiceUseful(tune.lines, voiceNum)
			while(isUseful !== 'not-found') {
				isUseful = voiceUseful(tune.lines, voiceNum)
				if (!isUseful)
					deleteVoice(tune.lines, voiceNum)
				else
					voiceNum++
			}
		}

		for (i = 0; i < tune.lines.length; i++) {
			const staff = tune.lines[i].staff;
			if (staff) {
				for (let staffNum = 0; staffNum < staff.length; staffNum++) {
					if (staff[staffNum].clef)
						parseKeyVoice.fixClef(staff[staffNum].clef);
					for (let voiceNum = 0; voiceNum < staff[staffNum].voices.length; voiceNum++) {
						const voice = staff[staffNum].voices[voiceNum];
						cleanUpSlursInLine(voice, staffNum, voiceNum, currSlur);
						for (let j = 0; j < voice.length; j++) {
							if (voice[j].el_type === 'clef')
								parseKeyVoice.fixClef(voice[j]);
						}
						if (voice.length > 0 && voice[voice.length - 1].barNumber) {
							// Don't hang a bar number on the last bar line: it should go on the next line.
							const nextLine = getNextMusicLine(tune.lines, i);
							if (nextLine)
								nextLine.staff[0].barNumber = voice[voice.length - 1].barNumber;
							delete voice[voice.length - 1].barNumber;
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
		if (el && el.pitches && el.pitches.length > 0) {
			el.pitches[0].startTie = {};
			if (dottedTie)
				el.pitches[0].startTie.style = 'dotted';
			return true;
		}
		return false;
	}

	appendElement(type, startChar, endChar, hashParams) {
		const tune = this.tune;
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
			const dur = getDuration(hashParams);
			if (dur >= 0.25) {	// The beam ends on the note before this.
				endBeamLast(this);
			} else if (hashParams.force_end_beam_last && this.potentialStartBeam !== undefined) {
				endBeamLast(this);
			} else if (hashParams.end_beam && this.potentialStartBeam !== undefined) {	// the beam is forced to end on this note, probably because of a space in the ABC
				if (hashParams.rest === undefined)
					endBeamHere(hashParams, this);
				else
					endBeamLast(this);
			} else if (hashParams.rest === undefined) {	// this a short note and we aren't about to end the beam
				if (this.potentialStartBeam === undefined) {	// We aren't collecting notes for a beam, so start here.
					if (!hashParams.end_beam) {
						this.potentialStartBeam = hashParams;
						delete this.potentialEndBeam;
					}
				} else {
					this.potentialEndBeam = hashParams;	// Continue the beaming, look for the end next note.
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
		if (tune.lines.length <= this.lineNum || tune.lines[this.lineNum].staff.length <= this.staffNum) {
			//console.log("pushNote IGNORED", tune.lines[this.lineNum])
			// TODO-PER: This prevents a crash, but it drops the element. Need to figure out how to start a new line, or delay adding this.
			return false;
		}

		pushNote(this, hashParams);
		return true
	}

	appendStartingElement(type, startChar, endChar, hashParams2) {
		const tune = this.tune;
		//console.log('appendStartingElement', hashParams2)
		// If we're in the middle of beaming, then end the beam.
		closeLine(this);

		// We only ever want implied naturals the first time.
		let impliedNaturals;
		if (type === 'key') {
			impliedNaturals = hashParams2.impliedNaturals;
			delete hashParams2.impliedNaturals;
			delete hashParams2.explicitAccidentals;
		}

		// Clone the object because it will be sticking around for the next line and we don't want the extra fields in it.
		const hashParams = Object.assign({}, hashParams2);

		// be sure that we are on a music type line before doing the following.
		if (!tune.lines[this.lineNum]) return
		const staff = tune.lines[this.lineNum].staff
		if (!staff) return

		// If tune is the first item in tune staff, then we might have to initialize the staff, first.
		if (staff.length <= this.staffNum) {
			staff[this.staffNum] = {};
			staff[this.staffNum].clef = Object.assign({}, staff[0].clef);
			staff[this.staffNum].key = Object.assign({}, staff[0].key);
			if (staff[0].meter)
				staff[this.staffNum].meter = Object.assign({}, staff[0].meter);
			staff[this.staffNum].workingClef = Object.assign({}, staff[0].workingClef);
			staff[this.staffNum].voices = [[]];
		}
		// If tune is a clef type, then we replace the working clef on the line. This is kept separate from
		// the clef in case there is an inline clef field. We need to know what the current position for
		// the note is.
		if (type === 'clef') {
			staff[this.staffNum].workingClef = hashParams;
		}

		// These elements should not be added twice, so if the element exists on tune line without a note or bar before it, just replace the staff version.
		const voice = staff[this.staffNum].voices[this.voiceNum];
		for (let i = 0; i < voice.length; i++) {
			if (voice[i].el_type === 'note' || voice[i].el_type === 'bar') {
				hashParams.el_type = type;
				hashParams.startChar = startChar;
				hashParams.endChar = endChar;
				if (impliedNaturals)
					hashParams.accidentals = impliedNaturals.concat(hashParams.accidentals);
				voice.push(hashParams);
				return;
			}
			if (voice[i].el_type === type) {
				hashParams.el_type = type;
				hashParams.startChar = startChar;
				hashParams.endChar = endChar;
				if (impliedNaturals)
					hashParams.accidentals = impliedNaturals.concat(hashParams.accidentals);
				voice[i] = hashParams;
				return;
			}
		}
		// We didn't see either that type or a note, so replace the element to the staff.
		staff[this.staffNum][type] = hashParams2;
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
		const tune = this.tune;
		//console.log("startNewLine", this.lineNum, params, this.voiceDefs)
		// If the pointed to line doesn't exist, just create that. If the line does exist, but doesn't have any music on it, just use it.
		// If it does exist and has music, then increment the line number. If the new element doesn't exist, create it.
		closeLine(this);	// Close the previous line.
		if (params.currentVoiceName) {
			this.currentVoiceName = params.currentVoiceName
			this.voiceDefs[params.currentVoiceName] = params
		}

		if (tune.lines[this.lineNum] === undefined) createLine(this, params);
		else if (tune.lines[this.lineNum].staff === undefined) {
			this.lineNum++;
			this.startNewLine(params);
		} else if (tune.lines[this.lineNum].staff[this.staffNum] === undefined) createStaff(this, params);
		else if (tune.lines[this.lineNum].staff[this.staffNum].voices[this.voiceNum] === undefined) createVoice(this, params);
		else if (!containsNotes(tune.lines[this.lineNum].staff[this.staffNum].voices[this.voiceNum])) {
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
		return this.tune.lines.length <= this.lineNum;
	}

	hasBeginMusic() {
		const tune = this.tune;
		// return true if there exists at least one line that contains "staff"
		for (let i = 0; i < tune.lines.length; i++) {
			if (tune.lines[i].staff)
				return true;
		}
		return false;
	}

	getCurrentVoice() {
		const tune = this.tune;
		//console.log("getCurrentVoice", this.lineNum)
		const currLine = getPrevMusicLine(tune.lines, this.lineNum)
		if (!currLine)
			return null;
		const currStaff = currLine.staff[this.staffNum];
		if (!currStaff)
			return null;
		if (currStaff.voices[this.voiceNum] !== undefined)
			return currStaff.voices[this.voiceNum];
		else return null;
	}

	setCurrentVoice(staffNum, voiceNum, name) {
		const tune = this.tune;
		//console.log("setCurrentVoice", this.lineNum, staffNum, voiceNum, name, this.voiceDefs)
		this.staffNum = staffNum;
		this.voiceNum = voiceNum;
		this.currentVoiceName = name
		let i;
		for (i = 0; i < tune.lines.length; i++) {
			if (tune.lines[i].staff) {
				if (tune.lines[i].staff[staffNum] === undefined || tune.lines[i].staff[staffNum].voices[voiceNum] === undefined ||
					!containsNotes(tune.lines[i].staff[staffNum].voices[voiceNum])) {
					//console.log("cv2", i, tune.lines[i].staff[staffNum])
					this.lineNum = i;
					if (!tune.lines[i].staff[staffNum] || !!tune.lines[i].staff[staffNum].voices[voiceNum]) return true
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
		if (tune.metaText[key] === undefined) {
			tune.metaText[key] = value;
			tune.metaTextInfo[key] = info;
		} else {
			if (typeof tune.metaText[key] === 'string' && typeof value === 'string')
				tune.metaText[key] += "\n" + value;
			else {
				if (tune.metaText[key] === 'string')
					tune.metaText[key] = [{ text: tune.metaText[key] }]
				if (typeof value === 'string')
					value = [{ text: value }]
				tune.metaText[key] = tune.metaText[key].concat(value)
			}
			tune.metaTextInfo[key].endChar = info.endChar;
		}
	}

	addMetaTextArray(key, value, info) {
		const tune = this.tune;
		if (tune.metaText[key] === undefined) {
			tune.metaText[key] = [value];
			tune.metaTextInfo[key] = info;
		} else {
			tune.metaText[key].push(value);
			tune.metaTextInfo[key].endChar = info.endChar;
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

function resolveOverlays(tune) {
	// TODO-PER: maybe a better algorithm than the following:
	// do a pass to find all the overlays - return a count
	// (this first pass also removes the overlays and returns them)
	// do a pass of creating voices with all the measures with invisible rests for all lines
	// do a pass of inserting the overlays

	let madeChanges = false;
	for (let i = 0; i < tune.lines.length; i++) {
		const line = tune.lines[i];
		if (line.staff) {
			for (let j = 0; j < line.staff.length; j++) {
				const staff = line.staff[j];
				const overlayVoice = [];
				for (let k = 0; k < staff.voices.length; k++) {
					const voice = staff.voices[k];
					overlayVoice.push({ hasOverlay: false, voice: [], snip: [] });
					let durationThisBar = 0;
					let inOverlay = false;
					let snipStart = -1;
					for (let kk = 0; kk < voice.length; kk++) {
						const event = voice[kk];
						if (event.el_type === "overlay" && !inOverlay) {
							madeChanges = true;
							inOverlay = true;
							snipStart = kk;
							overlayVoice[k].hasOverlay = true;

							// TODO-PER: This looks like it can create a completely blank voice but I'm not sure how. That doesn't seem to hurt anything, though, because I filter that out immediately afterward.
							for (let ii = 0; ii < i; ii++) {
								if (tune.lines[ii].staff) {
									tune.lines[ii].staff.forEach(s => {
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
								overlayVoice[k].snip.push({ start: snipStart, len: kk - snipStart });
								overlayVoice[k].voice.push(event); // Also end the overlay with the barline.
							} else {
								// This keeps the voices lined up: if the overlay isn't in the first measure then we need a bunch of invisible rests.
								if (durationThisBar > 0)
									overlayVoice[k].voice.push({ el_type: "note", duration: durationThisBar, rest: { type: "invisible" }, startChar: event.startChar, endChar: event.endChar });
								overlayVoice[k].voice.push(event);
							}
							durationThisBar = 0;
						} else if (event.el_type === "note") {
							if (inOverlay) {
								overlayVoice[k].voice.push(event);
							} else if (!event.rest || event.rest.type !== 'spacer') {
								durationThisBar += event.duration;
							}
						} else if (event.el_type === "scale" || event.el_type === "stem" || event.el_type === "overlay" || event.el_type === "style" || event.el_type === "transpose" || event.el_type === "color") {
							// These types of events are duplicated on the overlay layer.
							overlayVoice[k].voice.push(event);
						}
					}
					if (overlayVoice[k].hasOverlay && overlayVoice[k].snip.length === 0) {
						// there was no closing bar, so we didn't set the snip amount.
						overlayVoice[k].snip.push({ start: snipStart, len: voice.length - snipStart });
					}
				}
				for (let k = 0; k < overlayVoice.length; k++) {
					const ov = overlayVoice[k];
					if (ov.hasOverlay) {
						ov.voice.splice(0, 0, { el_type: "stem", direction: "down" })
						staff.voices.push(ov.voice);
						for (let kkk = ov.snip.length - 1; kkk >= 0; kkk--) {
							const snip = ov.snip[kkk];
							staff.voices[k].splice(snip.start, snip.len);
							staff.voices[k].splice(snip.start + 1, 0, { el_type: "stem", direction: "auto" });
							const indexOfLastBar = findLastBar(staff.voices[k], snip.start);
							staff.voices[k].splice(indexOfLastBar, 0, { el_type: "stem", direction: "up" });
						}
						// remove ending marks from the overlay voice so they are not repeated
						for (let kkk = 0; kkk < staff.voices[staff.voices.length - 1].length; kkk++) {
							staff.voices[staff.voices.length - 1][kkk] = Object.assign({}, staff.voices[staff.voices.length - 1][kkk]);
							const el = staff.voices[staff.voices.length - 1][kkk];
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
	while (i > 0 && voice[i].el_type !== "bar")
		i--;
	return i;
}

function fixTitles(lines) {
	// We might have name and subname defined. We now know what line everything is on, so we can determine which to use.
	let firstMusicLine = true;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.staff) {
			for (let j = 0; j < line.staff.length; j++) {
				const staff = line.staff[j];
				if (staff.title) {
					let hasATitle = false;
					for (let k = 0; k < staff.title.length; k++) {
						if (staff.title[k]) {
							staff.title[k] = (firstMusicLine) ? staff.title[k].name : staff.title[k].subname;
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
	if (!currSlur[staffNum])
		currSlur[staffNum] = [];
	if (!currSlur[staffNum][voiceNum])
		currSlur[staffNum][voiceNum] = [];
	let x;
	//			let lyr = null;	// TODO-PER: debugging.

	const addEndSlur = function (obj, num, chordPos) {
		if (currSlur[staffNum][voiceNum][chordPos] === undefined) {
			// There isn't an exact match for note position, but we'll take any other open slur.
			for (x = 0; x < currSlur[staffNum][voiceNum].length; x++) {
				if (currSlur[staffNum][voiceNum][x] !== undefined) {
					chordPos = x;
					break;
				}
			}
			if (currSlur[staffNum][voiceNum][chordPos] === undefined) {
				let offNum = chordPos * 100 + 1;
				obj.endSlur.forEach(function (x) { if (offNum === x) --offNum; });
				currSlur[staffNum][voiceNum][chordPos] = [offNum];
			}
		}
		let slurNum;
		for (let i = 0; i < num; i++) {
			slurNum = currSlur[staffNum][voiceNum][chordPos].pop();
			obj.endSlur.push(slurNum);
			//					lyr.syllable += '<' + slurNum;	// TODO-PER: debugging
		}
		if (currSlur[staffNum][voiceNum][chordPos].length === 0)
			delete currSlur[staffNum][voiceNum][chordPos];
		return slurNum;
	};

	const addStartSlur = function (obj, num, chordPos, usedNums) {
		obj.startSlur = [];
		if (currSlur[staffNum][voiceNum][chordPos] === undefined) {
			currSlur[staffNum][voiceNum][chordPos] = [];
		}
		let nextNum = chordPos * 100 + 1;
		for (let i = 0; i < num; i++) {
			if (usedNums) {
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
				usedNums.forEach(function (x) { if (nextNum === x) ++nextNum; });
			}
			currSlur[staffNum][voiceNum][chordPos].forEach(function (x) { if (nextNum === x) ++nextNum; });
			currSlur[staffNum][voiceNum][chordPos].forEach(function (x) { if (nextNum === x) ++nextNum; });

			currSlur[staffNum][voiceNum][chordPos].push(nextNum);
			obj.startSlur.push({ label: nextNum });
			if (obj.dottedSlur) {
				obj.startSlur[obj.startSlur.length - 1].style = 'dotted';
				delete obj.dottedSlur;
			}
			//					lyr.syllable += ' ' + nextNum + '>';	// TODO-PER:debugging
			nextNum++;
		}
	};

	for (let i = 0; i < line.length; i++) {
		const el = line[i];
		//				if (el.lyric === undefined)	// TODO-PER: debugging
		//					el.lyric = [{ divider: '-' }];	// TODO-PER: debugging
		//				lyr = el.lyric[0];	// TODO-PER: debugging
		//				lyr.syllable = '';	// TODO-PER: debugging
		if (el.el_type === 'note') {
			if (el.gracenotes) {
				for (let g = 0; g < el.gracenotes.length; g++) {
					if (el.gracenotes[g].endSlur) {
						const gg = el.gracenotes[g].endSlur;
						el.gracenotes[g].endSlur = [];
						for (let ggg = 0; ggg < gg; ggg++)
							addEndSlur(el.gracenotes[g], 1, 20);
					}
					if (el.gracenotes[g].startSlur) {
						x = el.gracenotes[g].startSlur;
						addStartSlur(el.gracenotes[g], x, 20);
					}
				}
			}
			if (el.endSlur) {
				x = el.endSlur;
				el.endSlur = [];
				addEndSlur(el, x, 0);
			}
			if (el.startSlur) {
				x = el.startSlur;
				addStartSlur(el, x, 0);
			}
			if (el.pitches) {
				const usedNums = [];
				for (let p = 0; p < el.pitches.length; p++) {
					if (el.pitches[p].endSlur) {
						const k = el.pitches[p].endSlur;
						el.pitches[p].endSlur = [];
						for (let j = 0; j < k; j++) {
							const slurNum = addEndSlur(el.pitches[p], 1, p + 1);
							usedNums.push(slurNum);
						}
					}
				}
				for (let p = 0; p < el.pitches.length; p++) {
					if (el.pitches[p].startSlur) {
						x = el.pitches[p].startSlur;
						addStartSlur(el.pitches[p], x, p + 1, usedNums);
					}
				}
				// Correct for the weird gracenote case where ({g}a) should match.
				// The end slur was already assigned to the note, and needs to be moved to the first note of the graces.
				if (el.gracenotes && el.pitches[0].endSlur && el.pitches[0].endSlur[0] === 100 && el.pitches[0].startSlur) {
					if (el.gracenotes[0].endSlur)
						el.gracenotes[0].endSlur.push(el.pitches[0].startSlur[0].label);
					else
						el.gracenotes[0].endSlur = [el.pitches[0].startSlur[0].label];
					if (el.pitches[0].endSlur.length === 1)
						delete el.pitches[0].endSlur;
					else if (el.pitches[0].endSlur[0] === 100)
						el.pitches[0].endSlur.shift();
					else if (el.pitches[0].endSlur[el.pitches[0].endSlur.length - 1] === 100)
						el.pitches[0].endSlur.pop();
					if (currSlur[staffNum][voiceNum][1].length === 1)
						delete currSlur[staffNum][voiceNum][1];
					else
						currSlur[staffNum][voiceNum][1].pop();
				}
			}
		}
	}
}

// Wrapping counts written bars. Split a compressed rest only at boundaries
// written in another voice, leaving shared stretches of silence compressed.
function splitMultiMeasureRests(staves) {
	const voices = staves.flatMap(staff => staff.voices);
	const isMultiRest = el => el.rest?.type === 'multimeasure' && el.rest.text > 1;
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
	const nextBar = new Map();
	for (let i = 1; i < boundaries.length; i++)
		nextBar.set(boundaries[i - 1], boundaries[i]);

	// Work backwards so inserting bars doesn't invalidate later indices.
	for (const { voice, index, measure } of rests.reverse()) {
		const el = voice[index];
		const duration = el.duration / el.rest.text;
		const end = measure + el.rest.text;
		if (!nextBar.has(measure) || nextBar.get(measure) >= end) continue;
		let start = measure;
		const parts = [];
		function addRest(count) {
			const rest = count === 1 ? { type: 'whole' } : { type: 'multimeasure', text: count };
			// Keep annotations on the first rest and the source range on all parts.
			const note = parts.length ? { el_type: 'note', startChar: el.startChar, endChar: el.endChar } : el;
			parts.push({ ...note, rest, duration: count * duration });
		}
		while (nextBar.get(start) < end) {
			const bar = nextBar.get(start);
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
		if (lines[i].staff !== undefined) {
			for (let s = 0; s < lines[i].staff.length; s++) {
				const permanentItems = [];
				for (let v = 0; v < lines[i].staff[s].voices.length; v++) {
					const voice = lines[i].staff[s].voices[v];
					let barNumThisLine = 0;
					for (let n = 0; n < voice.length; n++) {
						if (voice[n].el_type === 'bar') {
							barNumThisLine++;
							if (barNumThisLine >= barsperstaff) {
								// push everything else to the next line, if there is anything else,
								// and there is a next line. If there isn't a next line, create one.
								if (n < voice.length - 1) {
									let nextLine = getNextMusicLine(lines, i);
									if (!nextLine) {
										const cp = JSON.parse(JSON.stringify(lines[i]));
										lines.push(Object.assign({}, cp));
										nextLine = lines[lines.length - 1];
										for (let ss = 0; ss < nextLine.staff.length; ss++) {
											for (let vv = 0; vv < nextLine.staff[ss].voices.length; vv++)
												nextLine.staff[ss].voices[vv] = [];
										}
									}
									const startElement = n + 1;
									const section = lines[i].staff[s].voices[v].slice(startElement);
									lines[i].staff[s].voices[v] = lines[i].staff[s].voices[v].slice(0, startElement);
									nextLine.staff[s].voices[v] = permanentItems.concat(section.concat(nextLine.staff[s].voices[v]));
									return true;
								}
							}
						} else if (!voice[n].duration) {
							permanentItems.push(voice[n]);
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
		if (lines[currentLine].staff)
			return lines[currentLine];
		currentLine--;
	}
	return null;
}

function getNextMusicLine(lines, currentLine) {
	currentLine++;
	while (lines.length > currentLine) {
		if (lines[currentLine].staff)
			return lines[currentLine];
		currentLine++;
	}
	return null;
}

function getLastNote(builder) {
	const tune = builder.tune;
	if (!tune.lines[builder.lineNum]) return null
	if (!tune.lines[builder.lineNum].staff) return null
	if (!tune.lines[builder.lineNum].staff[builder.staffNum]) return null
	const voice = tune.lines[builder.lineNum].staff[builder.staffNum].voices[builder.voiceNum]
	if (!voice) return null
	for (let i = voice.length - 1; i >= 0; i--) {
		const el = voice[i];
		if (el.el_type === 'note') {
			return el;
		}
	}
	return null;
};

function getDuration(el) {
	if (el.duration) return el.duration;
	return 0;
};

function closeLine(builder) {
	if (builder.potentialStartBeam && builder.potentialEndBeam) {
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	delete builder.potentialStartBeam;
	delete builder.potentialEndBeam;
};

function containsNotes(voice) {
	for (let i = 0; i < voice.length; i++) {
		if (voice[i].el_type === 'note' || voice[i].el_type === 'bar')
			return true;
	}
	return false;
};

function containsNotesStrict(voice) {
	for (let i = 0; i < voice.length; i++) {
		if (voice[i].el_type === 'note' && (voice[i].rest === undefined || voice[i].chord !== undefined))
			return true;
	}
	return false;
};

function pushLine(builder, hash) {
	const tune = builder.tune;
	if (builder.vskipPending) {
		hash.vskip = builder.vskipPending;
		delete builder.vskipPending;
	}
	tune.lines.push(hash);
};

function pushNote(builder, hp) {
	const tune = builder.tune;
	const voiceDefs = builder.voiceDefs;
	const currentVoiceName = builder.currentVoiceName;
	//console.log("pushNote", builder.lineNum, builder.staffNum, hp.pitches ? JSON.stringify(hp.pitches) : hp.pitches)
	const currStaff = tune.lines[builder.lineNum].staff[builder.staffNum];

	if (hp.pitches !== undefined) {
		const mid = currStaff.workingClef.verticalPos;
		hp.pitches.forEach(function (p) { p.verticalPos = p.pitch - mid; });
	}
	if (hp.gracenotes !== undefined) {
		const mid2 = currStaff.workingClef.verticalPos;
		hp.gracenotes.forEach(function (p) { p.verticalPos = p.pitch - mid2; });
	}
	if (currStaff.voices.length <= builder.voiceNum) {
		//console.log("should create?", currentVoiceName, voiceDefs)
		if (!voiceDefs[currentVoiceName])
			voiceDefs[currentVoiceName] = {}
		createVoice(builder, voiceDefs[currentVoiceName])
	}
	currStaff.voices[builder.voiceNum].push(hp);
}

function endBeamHere(hashParams, builder) {
	builder.potentialStartBeam.startBeam = true;
	hashParams.endBeam = true;
	delete builder.potentialStartBeam;
	delete builder.potentialEndBeam;
}
function endBeamLast(builder) {
	if (builder.potentialStartBeam !== undefined && builder.potentialEndBeam !== undefined) {	// Do we have a set of notes to beam?
		builder.potentialStartBeam.startBeam = true;
		builder.potentialEndBeam.endBeam = true;
	}
	delete builder.potentialStartBeam;
	delete builder.potentialEndBeam;
}

function setLineFont(builder, type, font) {
	const tune = builder.tune;
	// If we haven't encountered the font type yet then we are using the default font so it doesn't
	// need to be noted. If we have encountered it, then only record it if it is different from the last time.
	if (builder.runningFonts[type]) {
		let isDifferent = false;
		const keys = Object.keys(font);
		for (let i = 0; i < keys.length; i++) {
			if (builder.runningFonts[type][keys[i]] !== font[keys[i]])
				isDifferent = true;
		}
		if (isDifferent) {
			tune.lines[builder.lineNum].staff[builder.staffNum][type] = font;
		}
	}
	builder.runningFonts[type] = font;
}

function createVoice(builder, params) {
	const tune = builder.tune;
	//console.log("createVoice", params)
	const thisStaff = tune.lines[builder.lineNum].staff[builder.staffNum];
	thisStaff.voices[builder.voiceNum] = [];
	if (!thisStaff.title)
		thisStaff.title = [];
	thisStaff.title[builder.voiceNum] = { name: params.name, subname: params.subname };
	if (params.style)
		builder.appendElement('style', null, null, { head: params.style });
	if (params.stem)
		builder.appendElement('stem', null, null, { direction: params.stem });
	else if (builder.voiceNum > 0) {
		if (thisStaff.voices[0] !== undefined) {
			let found = false;
			for (let i = 0; i < thisStaff.voices[0].length; i++) {
				if (thisStaff.voices[0].el_type === 'stem')
					found = true;
			}
			if (!found) {
				const stem = { el_type: 'stem', direction: 'up' };
				thisStaff.voices[0].splice(0, 0, stem);
			}
		}
		builder.appendElement('stem', null, null, { direction: 'down' });
	}
	if (params.scale)
		builder.appendElement('scale', null, null, { size: params.scale });
	if (params.color)
		builder.appendElement('color', null, null, { color: params.color });
}

function createStaff(builder, params) {
	const tune = builder.tune;
	if (params.key && params.key.impliedNaturals) {
		params.key.accidentals = params.key.accidentals.concat(params.key.impliedNaturals);
		delete params.key.impliedNaturals;
	}

	tune.lines[builder.lineNum].staff[builder.staffNum] = { voices: [], clef: params.clef, key: params.key, workingClef: params.clef };
	const staff = tune.lines[builder.lineNum].staff[builder.staffNum]
	if (params.stafflines !== undefined) {
		staff.clef.stafflines = params.stafflines;
		staff.workingClef.stafflines = params.stafflines;
	}
	if (params.staffscale) {
		staff.staffscale = params.staffscale;
	}
	if (params.annotationfont) setLineFont(builder, "annotationfont", params.annotationfont);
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
		tune.lines[builder.lineNum].vskip = builder.vskipPending;
		delete builder.vskipPending;
	}
}

function createLine(builder, params) {
	const tune = builder.tune;
	tune.lines[builder.lineNum] = { staff: [] };
	createStaff(builder, params);
}

function voiceUseful(lines, voiceNum) {
	let isUseful = false
	let voiceExists = false
	for (let line = 0; line < lines.length; line++) {
		const staves = lines[line].staff;
		if (staves) {
			for (let s = 0; s < staves.length; s++) {
				const staff = staves[s]
				if (voiceNum < staff.voices.length) {
					voiceExists = true
					const voice = staff.voices[voiceNum];
					for (let e = 0; e < voice.length; e++) {
						const el = voice[e]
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
	for (let line = 0; line < lines.length; line++) {
		const staves = lines[line].staff;
		if (staves) {
			for (let s = 0; s < staves.length; s++) {
				const staff = staves[s]
				if (voiceNum < staff.voices.length) {
					staff.voices.splice(voiceNum, 1)
				}
			}
		}
	}
}

function noWarnBeforeTitle(tune) {
	for (let i = 1; i < tune.lines.length; i++) {
		const line = tune.lines[i]
		if (line.subtitle) {
			const previousLine = tune.lines[i-1]
			if (previousLine.staff) {
				for (let j = 0; j < previousLine.staff.length; j++) {
					for (let v = 0; v < previousLine.staff[j].voices.length; v++) {
						const voice = previousLine.staff[j].voices[v]
						if (voice[voice.length-1].el_type === "key") {
							// There was a key change after a subtitle.
							// Remove the courtesy key change.
							voice.pop()
							// Also, the new key signature might have some naturals, remove that.
							let nextLine = tune.lines[i]
							while (i < tune.lines.length && !nextLine.staff) {
								i++
								nextLine = tune.lines[i]
							}
							if (nextLine) {
								for (let jj = 0; jj < nextLine.staff.length; jj++) {
									const accidentals = nextLine.staff[jj].key.accidentals
									const newAccidentals = []
									for (let a= 0; a < accidentals.length; a++) {
										if (accidentals[a].acc !== 'natural')
											newAccidentals.push(accidentals[a])
									}
									nextLine.staff[jj].key.accidentals = newAccidentals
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
