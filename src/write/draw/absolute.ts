import drawTempo from './tempo.ts';
import drawRelativeElement from './relative.ts';
import spacing from '../helpers/spacing.ts';
import setClass from '../helpers/set-class.ts';
import elementGroup from './group-elements.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';
import type { StaffPos } from './selectables.ts';

function drawAbsolute(renderer: DrawRenderer, params: AbsoluteElement, bartop: number, selectables: Selectables, staffPos: StaffPos): void {
	if (params.invisible) return;
	const isTempo = params.children.length > 0 && params.children[0]?.type === "TempoElement";
	params.elemset = [];
	elementGroup.beginGroup(renderer.paper, renderer.controller);
	for (const child of params.children) {
		switch (child.type) {
			case "TempoElement":
				drawTempo(renderer, child);
				break;
			default: {
				const el = drawRelativeElement(renderer, child, bartop);
				if (child.type === "symbol" && child.c && (child.c as string).indexOf('notehead') >= 0) {
					// A notehead is always drawn; if it were not, this would fail as before.
					(el as SVGElement).setAttribute('class', 'abcjs-notehead')
				}
				if (el && child.chordPos && (child.name as string).indexOf('flags.') !== 0) {
					let klass = el.getAttribute("class")
					if (klass) klass = klass + ' abcjs-chord-pos-'+child.chordPos
					else klass = 'abcjs-chord-pos-'+child.chordPos
					el.setAttribute('class', klass)
				}
			}
		}
	}
	let klass: string = params.type;
	if (params.type === 'note' || params.type === 'rest') {
		params.counters = renderer.controller.classes.getCurrent();
		klass += ' d' + Math.round(params.durationClass * 1000) / 1000;
		klass = klass.replace(/\./g, '-');
		if (params.abcelem.pitches) {
			for (const p of params.abcelem.pitches) {
				klass += ' p' + p.pitch;
			}
		}
	}
	const g = elementGroup.endGroup(klass, params.type, params.extraClass);
	if (g) {
		// TODO-PER-HACK! This corrects the classes because the tablature is not being created at the right time.
		if (params.cloned) {
			params.cloned.overrideClasses = (g.getAttribute("class") ?? "")
		}
		if (params.overrideClasses) {
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; an SVG element always has a classList
			const type = g.classList && g.classList.length > 0 ? g.classList[0] + ' ' : ''
			g.setAttribute("class", type + params.overrideClasses)
		}
		if (isTempo) {
			params.startChar = params.abcelem.startChar;
			params.endChar = params.abcelem.endChar;
			selectables.add(params, g, false, staffPos);
		} else {
			params.elemset.push(g);
			let isSelectable = false;
			if (params.type === 'note' || params.type === 'tabNumber') {
				isSelectable = true;
			}
			selectables.add(params, g, isSelectable, staffPos);
		}
	} else if (params.elemset.length > 0)
		selectables.add(params, params.elemset[0], params.type === 'note', staffPos);
	// If there was no output, then don't add to the selectables. This happens when using the "y" spacer, for instance.

	if (params.klass)
		setClass(params.elemset, "mark", "", "#00ff00");
	if (params.hint)
		setClass(params.elemset, "abcjs-hint", "", null);
	params.abcelem.abselem = params;

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream; heads is always an array
	if (params.heads && params.heads.length > 0) {
		params.notePositions = [];
		for (const head of params.heads) {
			params.notePositions.push({
				x: head.x + head.w / 2,
				y: staffPos.zero - (head.pitch as number) * spacing.STEP
			});
		}
	}
}

export default drawAbsolute;
