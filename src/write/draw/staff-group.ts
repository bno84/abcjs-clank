// drawStaffGroup: draws the staves of one system, from the top. It sets the y of every staff
// first, then draws the lines, braces and voices of each voice, and joins the staves with a
// line at the left. With the showDebug option it also draws boxes for the room that each
// kind of element has.

import spacing from '../helpers/spacing.ts';
import drawBrace from './brace.ts';
import drawVoice from './voice.ts';
import printStaff from './staff.ts';
import printDebugBox from './debug-box.ts';
import printStem from './print-stem.ts';
import nonMusic from './non-music.ts';
import type { SpecialY } from '../creation/elements/absolute-element.ts';
import type BraceElem from '../creation/elements/brace-element.ts';
import type RelativeElement from '../creation/elements/relative-element.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type { StaffGroupStaff } from '../creation/elements/staff-group-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';
import type { TextBlockRow } from '../creation/add-text-if.ts';
import type { FontAndAttr } from '../helpers/get-font-and-attr.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

function drawStaffGroup(renderer: DrawRenderer, params: StaffGroupElement, selectables: Selectables, lineNumber: number): void {
	// We enter this method with renderer.y pointing to the topmost coordinate that we're allowed to draw.
	// All of the children that will be drawn have a relative "pitch" set, where zero is the first ledger line below the staff.
	// renderer.y will be offset at the beginning of each staff by the amount required to make the relative pitch work.
	// If there are multiple staves, then renderer.y will be incremented for each new staff.

	let colorIndex = 0;

	// An invisible marker is useful to be able to find where each system starts.
	//addInvisibleMarker(renderer, "abcjs-top-of-system");

	const startY = renderer.y; // So that it can be restored after we're done.
	// Set the absolute Y position for each staff here, so the voice drawing below can just use if.
	for (const staff1 of params.staffs) {
		//renderer.printHorizontalLine(50, renderer.y, "start");
		renderer.moveY(spacing.STEP, staff1.top);
		staff1.absoluteY = renderer.y;
		if (renderer.showDebug) {
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; a staff always has voices
			if (renderer.showDebug.indexOf("box") >= 0 && staff1.voices) {
				boxAllElements(renderer, params.voices, staff1.voices);
			}
			if (renderer.showDebug.indexOf("grid") >= 0) {
				renderer.paper.dottedLine({ x1: renderer.padding.left, x2: renderer.padding.left + renderer.controller.width, y1: startY, y2: startY, stroke: "#0000ff" });
				// The original top and bottom are set whenever the layout makes room for the text.
				printDebugBox(renderer,
					{
						x: renderer.padding.left,
						y: renderer.calcY(staff1.originalTop as number),
						width: renderer.controller.width,
						height: renderer.calcY(staff1.originalBottom as number) - renderer.calcY(staff1.originalTop as number),
						fill: renderer.foregroundColor,
						stroke: renderer.foregroundColor,
						"fill-opacity": 0.1,
						"stroke-opacity": 0.1
					});
				colorIndex = 0;
				debugPrintGridItem(staff1, 'chordHeightAbove');
				debugPrintGridItem(staff1, 'chordHeightBelow');
				debugPrintGridItem(staff1, 'dynamicHeightAbove');
				debugPrintGridItem(staff1, 'dynamicHeightBelow');
				debugPrintGridItem(staff1, 'endingHeightAbove');
				debugPrintGridItem(staff1, 'lyricHeightAbove');
				debugPrintGridItem(staff1, 'lyricHeightBelow');
				debugPrintGridItem(staff1, 'partHeightAbove');
				debugPrintGridItem(staff1, 'tempoHeightAbove');
				debugPrintGridItem(staff1, 'volumeHeightAbove');
				debugPrintGridItem(staff1, 'volumeHeightBelow');
			}
		}
		renderer.moveY(spacing.STEP, -staff1.bottom);
		if (renderer.showDebug) {
			if (renderer.showDebug.indexOf("grid") >= 0) {
				renderer.paper.dottedLine({
					x1: renderer.padding.left,
					x2: renderer.padding.left + renderer.controller.width,
					y1: renderer.y,
					y2: renderer.y,
					stroke: "#0000aa"
				});
			}
		}
	}
	let topLine: number | undefined; // these are to connect multiple staves. We need to remember where they are.
	let bottomLine: number | undefined;

	let linePitch = 2;
	let bartop = 0;
	for (const [i, voice] of params.voices.entries()) {
		const staff = voice.staff;
		const tabName = voice.tabNameInfos;
		renderer.y = staff.absoluteY as number;
		renderer.controller.classes.incrVoice();
		//renderer.y = staff.y;
		// offset for starting the counting at middle C
		if (!voice.duplicate) {
			//			renderer.moveY(spacing.STEP, staff.top);
			if (!topLine) topLine = renderer.calcY(10);
			bottomLine = renderer.calcY(linePitch);
			if (staff.lines !== 0) {
				if (staff.linePitch) {
					linePitch = staff.linePitch;
				}
				renderer.controller.classes.newMeasure();
				const lines = printStaff(renderer, params.startx, params.w, staff.lines, staff.linePitch, 0.35);
				bottomLine = lines[1];
				staff.bottomLine = bottomLine;
				staff.topLine = lines[0];
				// rework bartop when tabs are present with current staff
				if (staff.hasTab) {
					// do not link to staff above  (ugly looking)
					bartop = staff.topLine;
				}
				if (staff.hasStaff) {
					// this is a tab
					bartop = staff.hasStaff.topLine as number;
					voice.barto = true;
					voice.topLine = topLine;
				}

			}
			printBrace(renderer, staff.absoluteY, params.brace, i, selectables);
			printBrace(renderer, staff.absoluteY, params.bracket, i, selectables);
		}
		drawVoice(renderer, voice, bartop, selectables, {
			top: startY,
			zero: renderer.y,
			height: params.height * spacing.STEP
		});
		let tabNameHeight = 0;
		if (tabName) {
			// print tab infos on staffBottom
			const r: { rows: TextBlockRow[] } = { rows: [] };
			r.rows.push({ absmove: (bottomLine as number) + 2 });
			const leftMargin = 8;
			r.rows.push({ left: params.startx + leftMargin, text: tabName.name, font: 'tablabelfont', klass: 'text instrument-name', anchor: 'start' });
			r.rows.push({ move: tabName.textSize.height });
			nonMusic(renderer, r);
			tabNameHeight = tabName.textSize.height;
		}

		renderer.controller.classes.newMeasure();
		if (!voice.duplicate) {
			bartop = renderer.calcY(2 + tabNameHeight); // This connects the bar lines between two different staves.
			//			if (staff.bottom < 0)
			//				renderer.moveY(spacing.STEP, -staff.bottom);
		}
	}
	renderer.controller.classes.newMeasure();

	// connect all the staves together with a vertical line
	const staffSize = params.staffs.length;
	if (staffSize > 1) {
		topLine = (params.staffs[0] as StaffGroupStaff).topLine;
		bottomLine = (params.staffs[staffSize - 1] as StaffGroupStaff).bottomLine;
		printStem(renderer, params.startx, 0.6, topLine as number, bottomLine as number, null);
	}
	renderer.y = startY;

	function debugPrintGridItem(staff: StaffGroupStaff, key: keyof SpecialY): void {
		const colors = ["rgb(207,27,36)", "rgb(168,214,80)", "rgb(110,161,224)", "rgb(191,119,218)", "rgb(195,30,151)",
			"rgb(31,170,177)", "rgb(220,166,142)"];
		if (staff.positionY && staff.positionY[key]) {
			let height = staff.specialY[key] * spacing.STEP;
			if (key === "chordHeightAbove" && staff.specialY.chordLines && staff.specialY.chordLines.above)
				height *= staff.specialY.chordLines.above;
			if (key === "chordHeightBelow" && staff.specialY.chordLines && staff.specialY.chordLines.below)
				height *= staff.specialY.chordLines.below;
			printDebugBox(renderer,
				{
					x: renderer.padding.left,
					y: renderer.calcY(staff.positionY[key]),
					width: renderer.controller.width,
					height: height,
					fill: colors[colorIndex] as string,
					stroke: colors[colorIndex] as string,
					"fill-opacity": 0.4,
					"stroke-opacity": 0.4
				},
				key.substring(0, 4));
			colorIndex += 1; if (colorIndex > 6) colorIndex = 0;
		}
	}
}

function printBrace(renderer: DrawRenderer, absoluteY: number | undefined, brace: BraceElem[] | undefined, index: number, selectables: Selectables): void {
	if (brace) {
		for (const item of brace) {
			if (item.isStartVoice(index)) {
				item.startY = (absoluteY as number) - spacing.STEP * 10;
				item.elemset = drawBrace(renderer, item, selectables);
			}
		}
	}
}

// function addInvisibleMarker(renderer, className) {
// 	var y = Math.round(renderer.y);
// 	renderer.paper.pathToBack({path:"M 0 " + y + " L 0 0", stroke:"none", fill:"none", "stroke-opacity": 0, "fill-opacity": 0, 'class': renderer.controller.classes.generate(className), 'data-vertical': y });
// }

function boxAllElements(renderer: DrawRenderer, voices: VoiceElement[], which: number[]): void {
	for (const voiceIndex of which) {
		const children = (voices[voiceIndex] as VoiceElement).children;
		for (const elem of children) {
			const coords = elem.getFixedCoords();
			if (elem.invisible || coords.t === undefined || coords.b === undefined)
				continue;
			const height = (coords.t - coords.b) * spacing.STEP;
			printDebugBox(renderer,
				{
					x: coords.x,
					y: renderer.calcY(coords.t),
					width: coords.w,
					height: height,
					fill: "#88e888",
					"fill-opacity": 0.4,
					stroke: "#4aa93d",
					"stroke-opacity": 0.8
				});

			// A tempo element has no extent, so it is skipped above; the children of the others are relative elements.
			for (const relElem of elem.children as RelativeElement[]) {
				const chord = relElem.getChordDim();
				if (chord) {
					let y = renderer.calcY(relElem.pitch as number);
					y += (relElem.dim as FontAndAttr).font.size * relElem.getLane();
					printDebugBox(renderer,
						{
							x: chord.left,
							y: y,
							width: chord.right - chord.left,
							height: (relElem.dim as FontAndAttr).font.size,
							fill: "none",
							stroke: "#4aa93d",
							"stroke-opacity": 0.8
						});
				}
			}
		}
	}
}

export default drawStaffGroup;
