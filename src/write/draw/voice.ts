import drawGlissando from './glissando.ts';
import drawCrescendo from './crescendo.ts';
import drawDynamics from './dynamics.ts';
import drawTriplet from './triplet.ts';
import drawEnding from './ending.ts';
import drawTie from './tie.ts';
import drawBeam from './beam.ts';
import renderText from './text.ts';
import drawAbsolute from './absolute.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';
import type { StaffPos } from './selectables.ts';

function drawVoice(renderer: DrawRenderer, params: VoiceElement, bartop: number, selectables: Selectables, staffPos: StaffPos): void {
	// The layout sets the width and the start.
	const startx = params.startx as number;
	const width = params.w - 1;
	renderer.staffbottom = params.staff.bottom;
	const saveColor = renderer.foregroundColor
	if (params.color)
		renderer.foregroundColor = params.color

	if (params.header) { // print voice name
		const textEl = renderText(renderer, { x: renderer.padding.left, y: renderer.calcY(params.headerPosition as number), text: params.header, type: 'voicefont', klass: 'staff-extra voice-name', anchor: 'start', centerVertically: true, name: "voice-name" }, true);
		selectables.wrapSvgEl({ el_type: "voiceName", startChar: -1, endChar: -1, text: params.header }, textEl);
	}

	let foundNote = false;
	for (const [i, child] of params.children.entries()) {
		if (child.type === 'note' || child.type === 'rest')
			foundNote = true;
		let justInitializedMeasureNumber = false;
		// The staff-extra types are "staff-extra clef" and so on, never "staff-extra" itself, so this is true for every child (see UPSTREAM-BUGS.md).
		if ((child.type as string) !== 'staff-extra' && !renderer.controller.classes.isInMeasure()) {
			renderer.controller.classes.startMeasure();
			justInitializedMeasureNumber = true;
		}
		if (params.staff.isTabStaff) {
			child.invisible = false;
			if (child.type == 'bar') {
				if (child.abcelem.lastBar) {
					bartop = params.topLine as number;
				}
			}
		}
		drawAbsolute(renderer, child, (params.barto || i === params.children.length - 1) ? bartop : 0, selectables, staffPos);

		if (child.type === 'note' || isNonSpacerRest(child))
			renderer.controller.classes.incrNote();
		if (child.type === 'bar' && !justInitializedMeasureNumber && foundNote) {
			renderer.controller.classes.incrMeasure();
		}
	}

	renderer.controller.classes.startMeasure();

	for (const beam of params.beams) {
		if (beam === 'bar') {
			renderer.controller.classes.incrMeasure();
		} else
			drawBeam(renderer, beam); // beams must be drawn first for proper printing of triplets, slurs and ties.
	}

	renderer.controller.classes.startMeasure();
	for (const child of params.otherchildren) {
		if (child === 'bar') {
			renderer.controller.classes.incrMeasure();
		} else {
			switch (child.type) {
				case "GlissandoElem":
					child.elemset = drawGlissando(renderer, child, selectables);
					break;
				case "CrescendoElem":
					child.elemset = drawCrescendo(renderer, child, selectables);
					break;
				case "DynamicDecoration":
					child.elemset = drawDynamics(renderer, child, selectables);
					break;
				case "TripletElem":
					drawTriplet(renderer, child, selectables);
					break;
				case "EndingElem":
					child.elemset = drawEnding(renderer, child, startx + 10, width, selectables);
					break;
				case "TieElem":
					child.elemset = drawTie(renderer, child, startx + 10, width, selectables);
					break;
				default:
					// No other kind of element is added, so this is not reached. The call does not match drawAbsolute's arguments, hence the cast.
					console.log(child);
					(drawAbsolute as (...args: unknown[]) => void)(renderer, child, startx + 10, width, selectables, staffPos)
			}
		}
	}
	renderer.foregroundColor = saveColor

}

function isNonSpacerRest(elem: AbsoluteElement): boolean {
	if (elem.type !== 'rest')
		return false;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; an element always has an abcelem
	if (elem.abcelem && elem.abcelem.rest && elem.abcelem.rest.type !== 'spacer')
		return true;
	return false;
}

export default drawVoice;
