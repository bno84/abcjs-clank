//    abc_engraver_controller.js: Controls the engraving process of an ABCJS abstract syntax tree as produced by ABCJS/parse

import spacing from './helpers/spacing.ts';
import AbstractEngraver from './creation/abstract-engraver.ts';
import Renderer from './renderer.ts';
import FreeText from './creation/elements/free-text.ts';
import Separator from './creation/elements/separator.ts';
import Subtitle from './creation/elements/subtitle.ts';
import TopText from './creation/elements/top-text.ts';
import BottomText from './creation/elements/bottom-text.ts';
import setupSelection from './interactive/selection.ts';
import type { SelectionEvent } from './interactive/selection.ts';
import layout from './layout/layout.ts';
import Classes from './helpers/classes.ts';
import GetFontAndAttr from './helpers/get-font-and-attr.ts';
import GetTextSize from './helpers/get-text-size.ts';
import draw from './draw/draw.ts';
import tablatures from '../tablatures/abc_tablatures.js';
import findSelectableElement from './interactive/find-selectable-element.ts';
import type { DrawnTune } from './draw/draw.ts';
import type { Analysis } from './interactive/create-analysis.ts';
import type { Selectable, SelectableItem, SelectTypes } from './draw/selectables.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { CenteredText, MetaTextValue, TuneLine } from '../data/model.ts';
import type { TextBlockRow } from './creation/add-text-if.ts';
import type { PaddingParams } from './renderer.ts';
import type { TimeBasedLayout } from './layout/layout-in-grid.ts';
import type StaffGroupElement from './creation/elements/staff-group-element.ts';
import type VoiceElement from './creation/elements/voice-element.ts';
import type AbsoluteElement from './creation/elements/absolute-element.ts';

/** What the select listener is told about the drag that ended. */
export interface DragInfo {
	step: number;
	max: number;
	index: number;
	setSelection(dragIndex: number): void;
}

/** The click callback of the `clickListener` option. */
export type SelectListener = (abcelem: SelectableItem, tuneNumber: number, classes: string, analysis: Analysis, drag: DragInfo, ev: unknown) => void;

/** The options the controller reads: the render options plus the padding ones. */
export interface EngraverParams extends PaddingParams {
	oneSvgPerLine?: boolean | undefined;
	selectionColor?: string | undefined;
	dragColor?: string | undefined;
	dragging?: boolean | undefined;
	selectTypes?: SelectTypes;
	responsive?: string | undefined;
	initialClef?: boolean | undefined;
	timeBasedLayout?: TimeBasedLayout | undefined;
	expandToWidest?: boolean | undefined;
	scale?: number | string | undefined;
	add_classes?: boolean | undefined;
	staffwidth?: number | undefined;
	clickListener?: SelectListener | undefined;
	showDebug?: string | string[] | undefined;
	jazzchords?: boolean | undefined;
	accentAbove?: boolean | undefined;
	germanAlphabet?: boolean | undefined;
	lineThickness?: number | undefined;
	chordGrid?: string | boolean | undefined;
	foregroundColor?: string | undefined;
	ariaLabel?: string | undefined;
	minPadding?: number | undefined;
}

/** One section of music between line breaks, as getMeasureWidths lists it. */
export interface MeasureSection {
	left: number;
	measureWidths: number[];
	total: number;
}

/** The cached bounding box of a selectable element. */
interface Dim { left: number; top: number; right: number; bottom: number }

/** The tune, as the controller engraves it. The engraver adds `topText`, `bottomText`, and lines' `staffGroup` and `nonMusic`. */
type EngravedTune = TuneObject & { tablatures?: unknown };

/**
 * @class
 * Controls the engraving process, from ABCJS Abstract Syntax Tree (ABCJS AST) to rendered score sheet
 *
 * Call engraveABC to run the process. This creates a graphelems ABCJS Abstract Engraving Structure (ABCJS AES) that can be accessed through this.staffgroups
 * this data structure is first laid out (giving the graphelems x and y coordinates) and then drawn onto the renderer
 * each ABCJS AES represents a single staffgroup - all elements that are not in a staffgroup are rendered directly by the controller
 *
 * elements in ABCJS AES know their "source data" in the ABCJS AST, and their "target shape"
 * in the renderer for highlighting purposes
 *
 */
class EngraverController {
	declare findSelectableElement: typeof findSelectableElement;
	declare oneSvgPerLine: boolean | undefined;
	declare selectionColor: string | undefined;
	declare dragColor: string | undefined;
	declare dragging: boolean;
	declare selectTypes: SelectTypes;
	declare responsive: string | undefined;
	declare space: number;
	declare initialClef: boolean | undefined;
	declare timeBasedLayout: TimeBasedLayout | undefined;
	declare expandToWidest: boolean;
	declare scale: number | undefined;
	declare classes: Classes;
	declare staffwidthScreen: number;
	declare staffwidthPrint: number;
	declare listeners: SelectListener[];
	declare renderer: Renderer;
	declare jazzchords?: boolean | undefined;
	declare accentAbove?: boolean | undefined;
	declare germanAlphabet?: boolean | undefined;
	declare lineThickness?: number;
	declare chordGrid?: string | boolean;
	declare selected: Array<{ unhighlight(klass?: string, color?: string): void }>;
	declare staffgroups: StaffGroupElement[];
	declare engraver: AbstractEngraver | null;
	declare dragTarget: Selectable | null | undefined;
	declare dragIndex: number;
	declare dragMouseStart: { x: number; y: number };
	declare dragYStep: number;
	declare dragMechanism?: 'mouse' | 'keyboard';
	declare lastTouchMove?: SelectionEvent;
	declare getFontAndAttr: GetFontAndAttr;
	declare getTextSize: GetTextSize;
	declare width: number;
	declare selectables: Selectable[];
	declare svgs: SVGSVGElement[];
	declare rangeHighlight: (start: number, end: number) => void;

	constructor(paper: HTMLElement, params: EngraverParams = {}) {
		this.findSelectableElement = findSelectableElement;
		this.oneSvgPerLine = params.oneSvgPerLine;
		this.selectionColor = params.selectionColor;
		this.dragColor = params.dragColor ? params.dragColor : params.selectionColor;
		this.dragging = !!params.dragging;
		this.selectTypes = params.selectTypes;
		this.responsive = params.responsive;
		this.space = 3 * spacing.SPACE;
		this.initialClef = params.initialClef;
		this.timeBasedLayout = params.timeBasedLayout;
		this.expandToWidest = !!params.expandToWidest;
		this.scale = params.scale ? parseFloat(String(params.scale)) : 0;
		this.classes = new Classes({ shouldAddClasses: params.add_classes });
		if (!(this.scale > 0.1))
			this.scale = undefined;
	
		if (params.staffwidth) {
			// Note: Normally all measurements to the engraver are in POINTS. However, if a person is formatting for the
			// screen and directly inputting the width, then it is more logical to have the measurement in pixels.
			this.staffwidthScreen = params.staffwidth;
			this.staffwidthPrint = params.staffwidth;
		} else {
			this.staffwidthScreen = 740; // TODO-PER: Not sure where this number comes from, but this is how it's always been.
			this.staffwidthPrint = 680; // The number of pixels in 8.5", after 1cm of margin has been removed.
		}
		this.listeners = [];
		if (params.clickListener)
			this.addSelectListener(params.clickListener);
	
		this.renderer = new Renderer(paper);
		this.renderer.setPaddingOverride(params);
		if (params.showDebug)
			this.renderer.showDebug = params.showDebug;
		if (params.jazzchords)
			this.jazzchords = params.jazzchords;
		if (params.accentAbove)
			this.accentAbove = params.accentAbove;
		if (params.germanAlphabet)
			this.germanAlphabet = params.germanAlphabet;
		if (params.lineThickness)
			this.lineThickness = params.lineThickness;
		if (params.chordGrid)
			this.chordGrid = params.chordGrid;
		this.renderer.controller = this; // TODO-GD needed for highlighting
		this.renderer.foregroundColor = params.foregroundColor ? params.foregroundColor : "currentColor";
		if (params.ariaLabel !== undefined)
			this.renderer.ariaLabel = params.ariaLabel;
		this.renderer.minPadding = params.minPadding ? params.minPadding : 0;
	
		this.reset();
	}

	reset(): void {
		this.selected = [];
		this.staffgroups = [];
		if (this.engraver)
			this.engraver.reset();
		this.engraver = null;
		this.renderer.reset();
		this.dragTarget = null;
		this.dragIndex = -1;
		this.dragMouseStart = { x: -1, y: -1 };
		this.dragYStep = 0;
		if (this.lineThickness)
			this.renderer.setLineThickness(this.lineThickness)
	}

	/**
	 * run the engraving process
	 */
	engraveABC(abctunes: EngravedTune | EngravedTune[], tuneNumber: number | undefined, lineOffset: number): void {
		if (!Array.isArray(abctunes) || abctunes[0] === undefined) {
			abctunes = [abctunes as EngravedTune];
		}
		this.reset();
	
		for (let i = 0; i < abctunes.length; i++) {
			const abctune = abctunes[i] as EngravedTune;
			if (tuneNumber === undefined)
				tuneNumber = i;
			this.getFontAndAttr = new GetFontAndAttr(abctune.formatting, this.classes);
			this.getTextSize = new GetTextSize(this.getFontAndAttr, this.renderer.paper);
			this.engraveTune(abctune, tuneNumber, lineOffset);
		}
	}

	/**
	 * Some of the items on the page are not scaled, so adjust them in the opposite direction of scaling to cancel out the scaling.
	 */
	adjustNonScaledItems(scale: number): void {
		this.width /= scale;
		this.renderer.adjustNonScaledItems(scale);
	}

	getMeasureWidths(abcTune: EngravedTune): MeasureSection[] {
		this.reset();
		this.getFontAndAttr = new GetFontAndAttr(abcTune.formatting, this.classes);
		this.getTextSize = new GetTextSize(this.getFontAndAttr, this.renderer.paper);
		const origJazzChords = this.jazzchords
	
		this.setupTune(abcTune, 0);
		this.constructTuneElements(abcTune);
		// layout() sets the x-coordinate of the abcTune element here:
		// abcTune.lines[0].staffGroup.voices[0].children[0].x
		// Upstream passes the timeBasedLayout option in the expandToWidest place; it is truthy only if it is set, and then does nothing here.
		layout(this.renderer, abcTune, 0, this.space, !!this.timeBasedLayout, undefined);
	
		const ret: MeasureSection[] = [];
		let section: MeasureSection | undefined;
	
		let needNewSection = true;
		for (let i = 0; i < abcTune.lines.length; i++) {
			const abcLine = abcTune.lines[i] as TuneLine;
			if (abcLine.staff) {
				if (needNewSection) {
					section = {
						left: 0,
						measureWidths: [],
						//height: this.renderer.padding.top + this.renderer.spacing.music + this.renderer.padding.bottom + 24, // the 24 is the empirical value added to the bottom of all tunes.
						total: 0
					};
					ret.push(section);
					needNewSection = false;
				}
				// At this point, the voices are laid out so that the bar lines are even with each other. So we just need to get the placement of the first voice.
				// The layout made the staff group of every music line, and the section was made above.
				const staffGroup = abcLine.staffGroup as StaffGroupElement;
				const sect = section as MeasureSection;
				if (staffGroup.voices.length > 0) {
					const voice = staffGroup.voices[0] as VoiceElement;
					let foundNotStaffExtra = false;
					let lastXPosition = 0;
					for (let k = 0; k < voice.children.length; k++) {
						const child = voice.children[k] as AbsoluteElement;
						if (!foundNotStaffExtra && !child.isClef && !child.isKeySig) {
							foundNotStaffExtra = true;
							sect.left = child.x;
							lastXPosition = child.x;
						}
						if (child.type === 'bar') {
							sect.measureWidths.push(child.x - lastXPosition);
							sect.total += (child.x - lastXPosition);
							lastXPosition = child.x;
						}
					}
				}
				//section.height += calcHeight(abcLine.staffGroup) * spacing.STEP;
			} else
				needNewSection = true;
		}
		this.jazzchords = origJazzChords
		return ret;
	}

	setupTune(abcTune: EngravedTune, tuneNumber: number): number {
		this.classes.reset();
	
		if (abcTune.formatting.jazzchords !== undefined)
			this.jazzchords = abcTune.formatting.jazzchords;
		if (abcTune.formatting.accentAbove !== undefined)
			this.accentAbove = abcTune.formatting.accentAbove;
	
		this.renderer.newTune(abcTune);
		this.engraver = new AbstractEngraver(this.getTextSize, tuneNumber, {
			bagpipes: abcTune.formatting.bagpipes,
			flatbeams: abcTune.formatting.flatbeams,
			graceSlurs: abcTune.formatting.graceSlurs !== false, // undefined is the default, which is true
			percmap: abcTune.formatting.percmap,
			initialClef: this.initialClef,
			jazzchords: this.jazzchords,
			timeBasedLayout: this.timeBasedLayout,
			accentAbove: this.accentAbove,
			germanAlphabet: this.germanAlphabet
		});
		this.engraver.setStemHeight(this.renderer.spacing.stemHeight);
		this.engraver.measureLength = abcTune.getMeterFraction().num / abcTune.getMeterFraction().den;
		if (abcTune.formatting.staffwidth) {
			this.width = abcTune.formatting.staffwidth * 1.33; // The width is expressed in pt; convert to px.
		} else {
			this.width = this.renderer.isPrint ? this.staffwidthPrint : this.staffwidthScreen;
		}
	
		let scale = abcTune.formatting.scale ? abcTune.formatting.scale : this.scale;
		if (this.responsive === "resize") // The resizing will mess with the scaling, so just don't do it explicitly.
			scale = undefined;
		if (scale === undefined) scale = this.renderer.isPrint ? 0.75 : 1;
		this.adjustNonScaledItems(scale);
		return scale;
	}

	constructTuneElements(abcTune: EngravedTune): void {
		abcTune.topText = new TopText(abcTune.metaText, abcTune.metaTextInfo, abcTune.formatting, abcTune.lines, this.width, this.renderer.isPrint, this.renderer.padding.left, this.renderer.spacing, this.classes.shouldAddClasses, this.getTextSize);
	
		// Generate the raw staff line data
		let hasPrintedTempo = false;
		let hasSeenNonSubtitle = false;
		for (let i = 0; i < abcTune.lines.length; i++) {
			const abcLine = abcTune.lines[i] as TuneLine;
			if (abcLine.staff) {
				hasSeenNonSubtitle = true;
				// setupTune made the engraver.
				abcLine.staffGroup = (this.engraver as AbstractEngraver).createABCLine(abcLine.staff, !hasPrintedTempo ? abcTune.metaText.tempo : undefined, i);
				hasPrintedTempo = true;
			} else if (abcLine.subtitle) {
				// If the subtitle is at the top, then it was already accounted for. So skip all subtitles until the first non-subtitle line.
				if (hasSeenNonSubtitle) {
					const center = this.width / 2 + this.renderer.padding.left;
					abcLine.nonMusic = new Subtitle(this.renderer.spacing.subtitle, abcTune.formatting, abcLine.subtitle, center, this.renderer.padding.left, this.getTextSize);
				}
			} else if (abcLine.text !== undefined) {
				hasSeenNonSubtitle = true;
				abcLine.nonMusic = new FreeText(abcLine.text, abcLine.vskip, this.getFontAndAttr, this.renderer.padding.left, this.width, this.getTextSize);
			} else if (abcLine.separator !== undefined && abcLine.separator.lineLength) {
				hasSeenNonSubtitle = true;
				abcLine.nonMusic = new Separator(abcLine.separator.spaceAbove, abcLine.separator.lineLength, abcLine.separator.spaceBelow);
			}
		}
		abcTune.bottomText = new BottomText(abcTune.metaText, this.width, this.renderer.isPrint, this.renderer.padding.left, this.renderer.spacing, this.classes.shouldAddClasses, this.getTextSize);
	
		// Be sure that ledger lines don't touch. We only want extra space
		// for ledger lines when there are ledgers on two notes that are
		// next to each other. i.e. If there is a "D" then "C" we don't want
		// extra spacing but if there is "B," and "C" we do. This is a problem
		// when the music is squished together because there are lots of notes
		// on a line.
		spaceOutLedgers(abcTune.lines)
	}

	engraveTune(abcTune: EngravedTune, tuneNumber: number, lineOffset: number): void {
	
		const origJazzChords = this.jazzchords
		const scale = this.setupTune(abcTune, tuneNumber);
	
		// Create all of the element objects that will appear on the page.
		this.constructTuneElements(abcTune);
	  
		//Set the top text now that we know the width
	  
		// Do all the positioning, both horizontally and vertically
		const maxWidth = layout(this.renderer, abcTune, this.width, this.space, this.expandToWidest, this.timeBasedLayout);
	  
		//Set the top text now that we know the width
		if (this.expandToWidest && maxWidth > this.width + 1) {
	  
			abcTune.topText = new TopText(abcTune.metaText, abcTune.metaTextInfo, abcTune.formatting, abcTune.lines, maxWidth, this.renderer.isPrint, this.renderer.padding.left, this.renderer.spacing, this.classes.shouldAddClasses, this.getTextSize);
	  
			// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
			if ((abcTune.lines)&&(abcTune.lines.length > 0)){
				const nlines = abcTune.lines.length;
	
				for (let i=0;i<nlines;++i){
					const entry = abcTune.lines[i] as TuneLine;
					if (entry.nonMusic){
						// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
						if ((entry.nonMusic.rows) && (entry.nonMusic.rows.length > 0)){
							const nRows = entry.nonMusic.rows.length;
							for (let j=0;j<nRows;++j){
								const thisRow = entry.nonMusic.rows[j] as TextBlockRow;
								// Recenter the element if it's a subtitle or centered text 
								if ('left' in thisRow && thisRow.left){
									if (entry.subtitle){
										thisRow.left = (maxWidth/2) + this.renderer.padding.left;
									} else {
										if (Array.isArray(entry.text)&&(entry.text.length>0)){
											// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
											if ((entry.text[0] as CenteredText).center){
												thisRow.left = (maxWidth/2) + this.renderer.padding.left;
											}
										}
									}
								}
							}
						}
					}
				}
			}
		}
	
		// Deal with tablature for staff
		if (abcTune.tablatures) {
		  tablatures.layoutTablatures(this.renderer, abcTune);
		}
	  
		// Do all the writing to the SVG
		// constructTuneElements made the top text.
		const ret = draw(this.renderer, this.classes, abcTune as DrawnTune, this.width, maxWidth, this.responsive, scale, this.selectTypes, tuneNumber, lineOffset, this.chordGrid);
		this.staffgroups = ret.staffgroups;
		this.selectables = ret.selectables;
		if (this.oneSvgPerLine) {
		  const div = this.renderer.paper.svg.parentNode as HTMLElement;
		  this.svgs = splitSvgIntoLines(this.renderer, div, abcTune.metaText.title, this.responsive, scale);
		} else {
		  this.svgs = [this.renderer.paper.svg];
		}
		setupSelection(this, this.svgs);
		
		this.jazzchords = origJazzChords
	}

	getDim(historyEl: Selectable & { dim?: Dim }): Dim {
		// Get the dimensions on demand because the getBBox call is expensive.
		if (!historyEl.dim) {
			const box = (historyEl.svgEl as SVGGraphicsElement).getBBox();
			historyEl.dim = { left: Math.round(box.x), top: Math.round(box.y), right: Math.round(box.x + box.width), bottom: Math.round(box.y + box.height) };
		}
		return historyEl.dim;
	}

	addSelectListener(clickListener: SelectListener): void {
		this.listeners[this.listeners.length] = clickListener;
	}
}

function splitSvgIntoLines(renderer: Renderer, output: HTMLElement, title: MetaTextValue | undefined, responsive: string | undefined, scale: number): SVGSVGElement[] {
	// Each line is a top level <g> in the svg. To split it into separate
	// svgs iterate through each of those and put them in a new svg. Since
	// they are placed absolutely, the viewBox needs to be manipulated to
	// get the correct vertical positioning.
	// We copy all the attributes from the original svg except for the aria-label
	// since we want that to include a count. And the height is now a fraction of the original svg.
	if (!title) title = "Untitled"
	// The output holds the svg that draw made.
	const source = output.querySelector("svg") as SVGSVGElement
	if (responsive === 'resize')
		output.style.paddingBottom = ''
	const style = source.querySelector("style") as HTMLStyleElement
	const width = responsive === 'resize' ? source.viewBox.baseVal.width : source.getAttribute("width")
	const sections = output.querySelectorAll<SVGGElement>("svg > g") // each section is a line, or the top matter or the bottom matter, or text that has been inserted.
	let nextTop = 0 // There are often gaps between the elements for spacing, so the actual top and height needs to be inferred.
	const svgs: SVGSVGElement[] = []
	for (let i = 0; i < sections.length; i++) {
		const section = sections[i] as SVGGElement
		const box = section.getBBox()
		const gapBetweenLines = box.y - nextTop // take the margin into account
		const height = box.height + gapBetweenLines;
		const wrapper = document.createElement("div");
		let divStyles = "overflow: hidden;"
		if (responsive !== 'resize')
			divStyles += "height:" + (height * scale) + "px;"
		wrapper.setAttribute("style", divStyles)
		const svg = duplicateSvg(source)
		// eslint-disable-next-line @typescript-eslint/no-base-to-string, @typescript-eslint/restrict-plus-operands -- a title that is a list is joined, as it always has been
		const fullTitle = "Sheet Music for \"" + title + "\" section " + (i + 1)
		svg.setAttribute("aria-label", fullTitle)
		if (responsive !== 'resize')
			svg.setAttribute("height", String(height))
		if (responsive === 'resize')
			svg.style.position = ''
		// TODO-PER: Hack! Not sure why this is needed.
		const viewBoxHeight = renderer.firefox ? height+1 : height
		svg.setAttribute("viewBox", "0 " + nextTop + " " + width + " " + viewBoxHeight)
		svg.appendChild(style.cloneNode(true))
		const titleEl = document.createElement("title")
		titleEl.innerText = fullTitle
		svg.appendChild(titleEl)
		svg.appendChild(section)

		wrapper.appendChild(svg)
		svgs.push(svg)
		output.appendChild(wrapper)
		nextTop = box.y + box.height
	}
	output.removeChild(source)
	return svgs;
}

function duplicateSvg(source: Element): SVGSVGElement {
	const svgNS = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(svgNS, "svg");
	for (let i = 0; i < source.attributes.length; i++) {
		const attr = source.attributes[i] as Attr;
		if (attr.name !== "height" && attr.name !== "aria-label")
			svg.setAttribute(attr.name, attr.value)
	}
	return svg;
}



function spaceOutLedgers(lines: TuneLine[]): void {
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] as TuneLine
		if (line.staffGroup) {
			for (let j = 0; j < line.staffGroup.voices.length; j++) {
				const voice = line.staffGroup.voices[j] as VoiceElement
				for (let n = 1; n < voice.children.length; n++) {
					const lastNote = voice.children[n - 1] as AbsoluteElement
					const thisNote = voice.children[n] as AbsoluteElement
					if (hasLedger(lastNote) && hasLedger(thisNote)) {
						lastNote.w += 5.5
					}
				}
			}
		}
	}
}

function hasLedger(abselem: AbsoluteElement | undefined): boolean {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (abselem && abselem.children) {
		for (let i = 0; i < abselem.children.length; i++) {
			const child = abselem.children[i] as AbsoluteElement['children'][number]
			if ('name' in child && child.name === 'ledger')
				return true
		}
	}
	return false
}



export default EngraverController;
