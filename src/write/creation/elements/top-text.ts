import type { Formatting, MetaText, MetaTextInfo, MetaTextValue, TuneLine } from '../../../data/model.ts';
import type GetTextSize from '../../helpers/get-text-size.ts';
import addTextIf from '../add-text-if.ts';
import type { TextBlockRow } from '../add-text-if.ts';
import richText from './rich-text.ts';

/** The renderer's spacing, as far as the text above the music is concerned. */
export interface TopTextSpacing {
	top: number;
	title: number;
	subtitle: number;
	composer: number;
}

/** The rows of the text above the music: header, title, subtitles, composer and so on. */
class TopText {
	declare rows: TextBlockRow[];

	constructor(metaText: MetaText, metaTextInfo: MetaTextInfo, formatting: Formatting, lines: TuneLine[], width: number, isPrint: boolean, paddingLeft: number, spacing: TopTextSpacing, shouldAddClasses: boolean | undefined, getTextSize: GetTextSize) {
		this.rows = [];
		let klass: string;

		if (metaText.header && isPrint) {
			// Note: whether there is a header or not doesn't change any other positioning, so this doesn't change the Y-coordinate.
			// This text goes above the margin, so we'll temporarily move up.
			const headerTextHeight = getTextSize.calc("X", "headerfont", 'abcjs-header abcjs-meta-top').height;
			addTextIf(this.rows, { marginLeft: paddingLeft, text: metaText.header.left, font: 'headerfont', klass: 'header meta-top', marginTop: -headerTextHeight, info: metaTextInfo.header, name: "header" }, getTextSize);
			addTextIf(this.rows, { marginLeft: paddingLeft + width / 2, text: metaText.header.center, font: 'headerfont', klass: 'header meta-top', marginTop: -headerTextHeight, anchor: 'middle', info: metaTextInfo.header, name: "header" }, getTextSize);
			addTextIf(this.rows, { marginLeft: paddingLeft + width, text: metaText.header.right, font: 'headerfont', klass: 'header meta-top', marginTop: -headerTextHeight, anchor: 'end', info: metaTextInfo.header, name: "header" }, getTextSize);

			//		TopText.prototype.addTextIf = function (marginLeft, text, font, klass, marginTop, marginBottom, anchor, getTextSize, absElemType, noMove) {
		}
		if (isPrint)
			this.rows.push({ move: spacing.top });
		const tAnchor = formatting.titleleft ? 'start' : 'middle';
		const tLeft = formatting.titleleft ? paddingLeft : paddingLeft + width / 2;
		if (metaText.title) {
			klass = shouldAddClasses ? 'abcjs-title' : ''
			richText(this.rows, metaText.title, "titlefont", klass, 'title', tLeft, {marginTop: spacing.title, anchor: tAnchor, absElemType: "title", info: metaTextInfo.title},  getTextSize)
		}
		if (lines.length) {
			// The subtitles at the start of the tune.
			for (const line of lines) {
				const subtitle = line.subtitle;
				if (!subtitle)
					break;
				klass = shouldAddClasses ? 'abcjs-text abcjs-subtitle' : ''
				richText(this.rows, subtitle.text, "subtitlefont", klass, 'subtitle', tLeft, {marginTop: spacing.subtitle, anchor: tAnchor, absElemType: "subtitle", info: subtitle},  getTextSize)
			}
		}

		if (metaText.rhythm || metaText.origin || metaText.composer) {
			this.rows.push({ move: spacing.composer });
			if (metaText.rhythm && metaText.rhythm.length > 0) {
				const noMove = !!(metaText.composer || metaText.origin);
				klass = shouldAddClasses ? 'abcjs-rhythm' : ''
				// Runs of text in different fonts crash here, as upstream (see UPSTREAM-BUGS.md).
				addTextIf(this.rows, { marginLeft: paddingLeft, text: metaText.rhythm as string, font: 'infofont', klass: klass, absElemType: "rhythm", noMove: noMove, info: metaTextInfo.rhythm, name: "rhythm" }, getTextSize);
			}
			let composerLine: MetaTextValue = metaText.composer ? metaText.composer : '';
			if (metaText.origin) {
				if (typeof composerLine === 'string') {
					if (typeof metaText.origin === 'string')
						composerLine += ' (' + metaText.origin + ')';
					else {
						composerLine = [{text:composerLine}]
						composerLine.push({text:" ("})
						composerLine = composerLine.concat(metaText.origin)
						composerLine.push({text:")"})
					}
				} else {
					composerLine.push({text:" ("})
					composerLine = composerLine.concat(metaText.origin)
					composerLine.push({text:")"})
				}
			}
			if (composerLine) {
				klass = shouldAddClasses ? 'abcjs-composer' : ''
				richText(this.rows, composerLine, 'composerfont', klass, "composer", paddingLeft+width, {anchor: "end", absElemType: "composer", info: metaTextInfo.composer, ingroup: true}, getTextSize)
			}
		}

		if (metaText.author && metaText.author.length > 0) {
			klass = shouldAddClasses ? 'abcjs-author' : ''
			richText(this.rows, metaText.author, 'composerfont', klass, "author", paddingLeft+width, {anchor: "end", absElemType: "author", info: metaTextInfo.author}, getTextSize)
		}

		if (metaText.partOrder && metaText.partOrder.length > 0) {
			klass = shouldAddClasses ? 'abcjs-part-order' : ''
			richText(this.rows, metaText.partOrder, 'partsfont', klass, "part-order", paddingLeft, {absElemType: "partOrder", info: metaTextInfo.partOrder, anchor: 'start'}, getTextSize)

		}
	}
}

export default TopText;
