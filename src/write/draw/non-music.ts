// nonMusic: draws the rows of text that are not music: the title block, the text
// between staves and the footer. A row is a move, a line of text, a separator or the
// start or end of a group, and is drawn at the renderer's current y.

import drawSeparator from './separator.ts';
import renderText from './text.ts';
import type { Font, FontName } from '../../data/model.ts';
import type { TextBlockRow, TextPhrase } from '../creation/add-text-if.ts';
import type { DrawRenderer } from './draw-renderer.ts';
import type Selectables from './selectables.ts';

/** The fields of the kinds of row, each of which a row may or may not have. */
interface RowFields {
	absmove?: number | undefined;
	move?: number | undefined;
	text?: string | undefined;
	phrases?: TextPhrase[] | undefined;
	left?: number | undefined;
	'dominant-baseline'?: string | undefined;
	font?: FontName | Font | undefined;
	klass?: string | undefined;
	name?: string | undefined;
	anchor?: string | undefined;
	absElemType?: string | undefined;
	startChar?: number | undefined;
	endChar?: number | undefined;
	separator?: number | undefined;
	startGroup?: string | undefined;
	endGroup?: string | undefined;
}

function nonMusic(renderer: DrawRenderer, obj: { rows: TextBlockRow[] }, selectables?: Selectables): void {
	// Only a row with an absElemType needs the selectables, and the callers that pass none have no such rows.
	const selectable = selectables as Selectables;
	for (let i = 0; i < obj.rows.length; i++) {
		const row: RowFields = obj.rows[i] as TextBlockRow;
		if (row.absmove) {
			renderer.absolutemoveY(row.absmove);
		} else if (row.move) {
			renderer.moveY(row.move);
		} else if (row.text || row.phrases) {
			const x = row.left ? row.left : 0;
			const el = renderText(renderer, {
				x: x,
				y: renderer.y,
				text: row.text,
				phrases: row.phrases,
				'dominant-baseline': row['dominant-baseline'],
				type: row.font,
				klass: row.klass,
				name: row.name,
				anchor: row.anchor
			});
			if (row.absElemType) {
				selectable.wrapSvgEl({
					el_type: row.absElemType,
					name: row.name,
					startChar: row.startChar,
					endChar: row.endChar,
					text: row.text
				}, el);
			}
		} else if (row.separator) {
			drawSeparator(renderer, row.separator)
		} else if (row.startGroup) {
			renderer.paper.openGroup({ klass: row.klass, "data-name": row.name });
		} else if (row.endGroup) {
			// TODO-PER: also create a history element with the title "row.endGroup"
			const g = renderer.paper.closeGroup();
			if (row.absElemType)
				selectable.wrapSvgEl({
					el_type: row.absElemType,
					name: row.name,
					startChar: row.startChar,
					endChar: row.endChar,
					text: ""
				}, g);
		}
	}
}

export default nonMusic;
