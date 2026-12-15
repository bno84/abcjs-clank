import type { Selectable, StaffPos } from '../draw/selectables.ts';

/** What the click callback is told about the clicked element. */
export interface Analysis {
	voice?: number;
	line?: number;
	measure?: number;
	staffPos?: StaffPos;
	name?: string | undefined;
	clickedName?: string | undefined;
	parentClasses?: DOMTokenList;
	clickedClasses?: DOMTokenList;
	selectableElement?: SVGElement;
}

type AnalysisNumberKey = 'voice' | 'line' | 'measure';

function findNumber(klass: string, match: string, target: Analysis, name: AnalysisNumberKey): void {
	if (klass.indexOf(match) === 0) {
		const value = klass.replace(match, '');
		const num = parseInt(value, 10);
		if ('' + num === value)
			target[name] = num;
	}
}

function createAnalysis(target: Selectable, ev: { target?: EventTarget | null | undefined } | Element): { classes: string[]; analysis: Analysis } {
	const classes: string[] = [];
	if (target.absEl.elemset) {
		const classObj: Record<string, boolean> = {};
		for (let j = 0; j < target.absEl.elemset.length; j++) {
			const es = target.absEl.elemset[j];
			if (es) {
				// An element without a class fails here, as it always has.
				const klass = (es.getAttribute("class") as string).split(' ');
				for (let k = 0; k < klass.length; k++)
					classObj[klass[k] as string] = true;
			}
		}
		for (let kk = 0; kk < Object.keys(classObj).length; kk++)
			classes.push(Object.keys(classObj)[kk] as string);
	}
	const analysis: Analysis = {};
	for (let ii = 0; ii < classes.length; ii++) {
		findNumber(classes[ii] as string, "abcjs-v", analysis, "voice");
		findNumber(classes[ii] as string, "abcjs-l", analysis, "line");
		findNumber(classes[ii] as string, "abcjs-m", analysis, "measure");
	}
	if (target.staffPos)
		analysis.staffPos = target.staffPos;
	// Walk up the DOM like the original; the nodes are elements or null.
	// Called with an element, as findSelectableElement does, there is no target.
	const evTarget = (ev as { target?: EventTarget | null }).target as Element | null | undefined;
	let closest = evTarget;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	while (closest && (closest as HTMLElement).dataset && !(closest as HTMLElement).dataset.name && closest.tagName.toLowerCase() !== 'svg')
		closest = closest.parentNode as Element | null;
	let parent = evTarget;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	while (parent && (parent as HTMLElement).dataset && !(parent as HTMLElement).dataset.index && parent.tagName.toLowerCase() !== 'svg')
		parent = parent.parentNode as Element | null;
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (parent && (parent as HTMLElement).dataset) {
		analysis.name = (parent as HTMLElement).dataset.name;
		// closest is not null here: it stops no earlier than parent does.
		analysis.clickedName = ((closest as HTMLElement).dataset).name;
		analysis.parentClasses = parent.classList;
	}
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (closest && closest.classList)
		analysis.clickedClasses = closest.classList;
	analysis.selectableElement = target.svgEl;
	return { classes: classes, analysis: analysis }
}

export default createAnalysis;
