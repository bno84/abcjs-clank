import createAnalysis from './create-analysis.ts';
import type { Analysis } from './create-analysis.ts';
import type { Selectable } from '../draw/selectables.ts';

/** What `findSelectableElement` finds. */
export interface FoundSelectable {
	classes: string[];
	analysis: Analysis;
	index: number;
	element: Selectable;
}

/** What it needs of the controller it is a method of. */
interface HasSelectables {
	selectables: Selectable[];
}

function findSelectableElement(this: HasSelectables, event: Element): FoundSelectable | null {
	let selectable: Element | null = event
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	while (selectable && selectable.attributes && selectable.tagName.toLowerCase() !== 'svg' && !selectable.attributes.getNamedItem('selectable')) {
		selectable = selectable.parentNode as Element | null
	}
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (selectable && selectable.attributes && selectable.attributes.getNamedItem('selectable')) {
		// A selectable element without a data-index fails here, as it always has.
		const indexText = (selectable.attributes.getNamedItem('data-index') as Attr).nodeValue
		if (indexText) {
			const index = parseInt(indexText, 10)
			if (index >= 0 && index < this.selectables.length) {
				const element = this.selectables[index] as Selectable
				const ret = createAnalysis(element, event)
				return { ...ret, index: index, element: element }
			}
		}
	}
	return null
}

export default findSelectableElement;
