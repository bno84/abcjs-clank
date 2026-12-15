//    svg.js: A wrapper around the SVG element that the music is drawn into.

const svgNS = "http://www.w3.org/2000/svg";

/** The attributes of an SVG element, by name. Numbers are written as their decimal string. */
export type SvgAttributes = Record<string, string | number | undefined>;

/**
 * The attributes of a text element that decide its size, as GetFontAndAttr
 * works them out from a font.
 */
export type FontAttributes = {
	'font-size': number;
	'font-style': string;
	'font-family': string;
	'font-weight': string;
	'text-decoration': string;
	'class': string;
};

/** The width and height of some text, in pixels. */
export interface TextSize {
	width: number;
	height: number;
}

/** What openGroup makes of a group's attributes. */
export interface GroupOptions {
	klass?: string | undefined;
	fill?: string | undefined;
	stroke?: string | undefined;
	'data-name'?: string | undefined;
	/** Put the group in front of the other elements, instead of after them. */
	prepend?: boolean;
}

/** A hollow rectangle: see Svg.rect. */
export interface RectAttributes {
	x: number;
	y: number;
	width: number;
	height: number;
	'data-name'?: string;
}

/** A dotted line from (x1, y1) to (x2, y2). */
export interface DottedLineAttributes {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	stroke: string;
}

/** A filled rectangle that goes behind the music. */
export interface RectBeneathAttributes {
	x: number;
	y: number;
	width: number;
	height: number;
	stroke?: string;
	'stroke-opacity'?: number | string;
	fill?: string;
	'fill-opacity'?: number | string;
}

/** A run of text in a rich text line, with the attributes of its own font. */
export interface RichTextPhrase {
	/** Written as attributes of the run's `tspan`, unless the value is the empty string. */
	attrs: Record<string, string | number>;
	content: string;
}

/** An attribute value as the DOM stores it. */
function attrValue(value: string | number | undefined): string {
	return String(value);
}

/**
 * Sets a style property by its CSS name. The style object also answers to
 * dashed names such as `padding-bottom` and `-ms-transform`, which
 * CSSStyleDeclaration does not declare.
 */
function setStyle(style: CSSStyleDeclaration, name: string, value: string): void {
	// Only the declared property names are known to the type.
	(style as unknown as Record<string, string>)[name] = value;
}

function getBody(): HTMLBodyElement {
	const body = document.querySelector('body');
	if (!body)
		throw new TypeError("The document has no body element.");
	return body;
}

function createSvg(): SVGSVGElement {
	const svg = document.createElementNS(svgNS, "svg");
	svg.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:xlink", "http://www.w3.org/1999/xlink");
	svg.setAttribute('role', 'img');    // for accessibility
	svg.setAttribute('fill', 'currentColor');    // for automatically picking up dark mode and high contrast
	svg.setAttribute('stroke', 'currentColor');    // for automatically picking up dark mode and high contrast
	return svg;
}

function constructHLine(x1: number, y1: number, x2: number): string {
	const len = x2 - x1;
	return "M " + x1 + " " + y1 +
		" l " + len + ' ' + 0 +
		" l " + 0 + " " + 1 + " " +
		" l " + (-len) + " " + 0 + " " + " z ";
}

function constructVLine(x1: number, y1: number, y2: number): string {
	const len = y2 - y1;
	return "M " + x1 + " " + y1 +
		" l " + 0 + ' ' + len +
		" l " + 1 + " " + 0 + " " +
		" l " + 0 + " " + (-len) + " " + " z ";
}

const sizeCache = new Map<string, TextSize>();

/** The SVG element that the music is drawn into, and what is needed to draw on it. */
class Svg {
	svg: SVGSVGElement;
	/** The open groups, innermost first. */
	currentGroup: SVGGElement[];
	/** A hidden SVG in the document that text is measured in, while a size is needed. */
	dummySvg: SVGSVGElement | null;

	constructor(wrapper: HTMLElement) {
		this.svg = createSvg();
		this.currentGroup = [];
		this.dummySvg = null;
		wrapper.appendChild(this.svg);
	}

	/** The element that holds the SVG, if the SVG is still in one. */
	private parentElement(): HTMLElement | null {
		// The SVG is added to the wrapper element. Only removing it from the page gives another parent.
		return this.svg.parentNode as HTMLElement | null;
	}

	clear(): void {
		const wrapper = this.parentElement();
		this.svg = createSvg();
		this.currentGroup = [];
		if (wrapper) {
			// TODO-PER: If the wrapper is not present, then the underlying div was pulled out from under this instance. It's possible that is still useful (for creating the music off page?)
			wrapper.replaceChildren();
			wrapper.appendChild(this.svg);
		}
	}

	setTitle(title: string): void {
		const titleEl = document.createElement("title");
		const titleNode = document.createTextNode(title);
		titleEl.appendChild(titleNode);
		this.svg.insertBefore(titleEl, this.svg.firstChild);
	}

	setResponsiveWidth(w: number, h: number): void {
		// this technique is from: http://thenewcode.com/744/Make-SVG-Responsive, thx to https://github.com/iantresman
		this.svg.setAttribute("viewBox", "0 0 " + w + " " + h);
		this.svg.setAttribute("preserveAspectRatio", "xMinYMin meet");
		this.svg.removeAttribute("height");
		this.svg.removeAttribute("width");
		this.svg.style.display = "inline-block";
		this.svg.style.position = "absolute";
		this.svg.style.top = "0";
		this.svg.style.left = "0";

		const parent = this.parentElement();
		if (parent) {
			const cls = parent.getAttribute("class");
			if (!cls)
				parent.setAttribute("class", "abcjs-container");
			else if (cls.indexOf("abcjs-container") < 0)
				parent.setAttribute("class", cls + " abcjs-container");
			parent.style.display = "inline-block";
			parent.style.position = "relative";
			parent.style.width = "100%";
			// PER: I changed the padding from 100% to this through trial and error.
			// The example was using a square image, but this music might be either wider or taller.
			const padding = h / w * 100;
			setStyle(parent.style, 'padding-bottom', padding + "%");
			setStyle(parent.style, 'vertical-align', "middle");
			parent.style.overflow = "hidden";
		}
	}

	setSize(w: number, h: number): void {
		this.svg.setAttribute('width', attrValue(w));
		this.svg.setAttribute('height', attrValue(h));
	}

	setAttribute(attr: string, value: string): void {
		this.svg.setAttribute(attr, value);
	}

	setScale(scale: number): void {
		const style = this.svg.style;
		if (scale !== 1) {
			style.transform = "scale(" + scale + "," + scale + ")";
			setStyle(style, '-ms-transform', "scale(" + scale + "," + scale + ")");
			setStyle(style, '-webkit-transform', "scale(" + scale + "," + scale + ")");
			setStyle(style, 'transform-origin', "0 0");
			setStyle(style, '-ms-transform-origin-x', "0");
			setStyle(style, '-ms-transform-origin-y', "0");
			setStyle(style, '-webkit-transform-origin-x', "0");
			setStyle(style, '-webkit-transform-origin-y', "0");
		} else {
			style.transform = "";
			setStyle(style, '-ms-transform', "");
			setStyle(style, '-webkit-transform', "");
		}
	}

	insertStyles(styles: string): void {
		const el = document.createElementNS(svgNS, "style");
		el.textContent = styles;
		this.svg.insertBefore(el, this.svg.firstChild); // prepend is not available on older browsers.
		//	this.svg.prepend(el);
	}

	/** Sets style properties of the element that holds the SVG, by CSS name, and drops the temporary SVG. */
	setParentStyles(attr: Record<string, string>): void {
		// This is needed to get the size right when there is scaling involved.
		const parent = this.parentElement();
		for (const key in attr) {
			if (Object.hasOwn(attr, key)) {
				if (parent)
					setStyle(parent.style, key, attrValue(attr[key]));
			}
		}
		// This is the last thing that gets called, so delete the temporary SVG if one was created
		if (this.dummySvg) {
			getBody().removeChild(this.dummySvg);
			this.dummySvg = null;
		}
	}

	rect(attr: RectAttributes): SVGPathElement {
		// This uses path instead of rect so that it can be hollow and the color changes with "fill" instead of "stroke".
		const lines: string[] = [];
		const x1 = attr.x;
		const y1 = attr.y;
		const x2 = attr.x + attr.width;
		const y2 = attr.y + attr.height;
		lines.push(constructHLine(x1, y1, x2));
		lines.push(constructHLine(x1, y2, x2));
		lines.push(constructVLine(x2, y1, y2));
		lines.push(constructVLine(x1, y2, y1));

		return this.path({ path: lines.join(" "), stroke: "none", "data-name": attr["data-name"] });
	}

	dottedLine(attr: DottedLineAttributes): void {
		const el = document.createElementNS(svgNS, 'line');
		el.setAttribute("x1", attrValue(attr.x1));
		el.setAttribute("x2", attrValue(attr.x2));
		el.setAttribute("y1", attrValue(attr.y1));
		el.setAttribute("y2", attrValue(attr.y2));
		el.setAttribute("stroke", attr.stroke);
		el.setAttribute("stroke-dasharray", "5,5");
		this.svg.insertBefore(el, this.svg.firstChild);
	}

	rectBeneath(attr: RectBeneathAttributes): void {
		const el = document.createElementNS(svgNS, 'rect');
		el.setAttribute("x", attrValue(attr.x));
		el.setAttribute("width", attrValue(attr.width));
		el.setAttribute("y", attrValue(attr.y));
		el.setAttribute("height", attrValue(attr.height));
		if (attr.stroke)
			el.setAttribute("stroke", attr.stroke);
		if (attr['stroke-opacity'])
			el.setAttribute("stroke-opacity", attrValue(attr['stroke-opacity']));
		if (attr.fill)
			el.setAttribute("fill", attr.fill);
		if (attr['fill-opacity'])
			el.setAttribute("fill-opacity", attrValue(attr['fill-opacity']));
		this.svg.insertBefore(el, this.svg.firstChild);
	}

	/**
	 * Draws text, one `tspan` per line. Added to `target`, or to the current group, or to the SVG.
	 * A `\x03` in a line splits it into the chord name and the parts that are set smaller, as for jazz chords.
	 */
	text(text: string | number, attr: SvgAttributes, target?: Element | null, spanAttr?: SvgAttributes): SVGTextElement {
		const el = document.createElementNS(svgNS, 'text');
		el.setAttribute("stroke", "none");
		for (const key in attr) {
			if (Object.hasOwn(attr, key)) {
				el.setAttribute(key, attrValue(attr[key]));
			}
		}
		const isFreeText = (attr["data-name"] === "free-text");
		const lines = ("" + text).split("\n");
		for (const [i, lineText] of lines.entries()) {
			if (isFreeText && (lineText === "")) {
				// Don't draw empty lines
				continue;
			}

			const line = document.createElementNS(svgNS, 'tspan');
			if (spanAttr) {
				for (const skey in spanAttr) {
					if (Object.hasOwn(spanAttr, skey)) {
						line.setAttribute(skey, attrValue(spanAttr[skey]));
					}
				}
			}
			line.setAttribute("x", attr.x ? attrValue(attr.x) : "0");
			if (i !== 0)
				line.setAttribute("dy", "1.2em");
			if (lineText.indexOf("\x03") !== -1) {
				const [first, second, third] = lineText.split('\x03');
				line.textContent = first ?? "";
				if (second) {
					const ts2 = document.createElementNS(svgNS, 'tspan');
					ts2.setAttribute("dy", "-0.3em");
					ts2.setAttribute("style", "font-size:0.7em");
					ts2.textContent = second;
					line.appendChild(ts2);
				}
				if (third) {
					const dist = second ? "0.4em" : "0.1em";
					const ts3 = document.createElementNS(svgNS, 'tspan');
					ts3.setAttribute("dy", dist);
					ts3.setAttribute("style", "font-size:0.7em");
					ts3.textContent = third;
					line.appendChild(ts3);
				}
			} else if (isFreeText && lineText.trim() === "") {
				// MAE 9 May 2025 - For improved block text
				// Fixes issue where blank lines in text blocks didn't take up any vertical
				line.textContent = "\u00a0";
			} else {
				line.textContent = lineText;
			}
			el.appendChild(line);
		}
		if (target)
			target.appendChild(el);
		else
			this.append(el);
		return el;
	}

	richTextLine(phrases: RichTextPhrase[], x: number, y: number, klass: string, anchor: string, target?: Element | null): SVGTextElement {
		const el = document.createElementNS(svgNS, 'text');
		el.setAttribute("stroke", "none");
		el.setAttribute("class", klass);
		el.setAttribute("x", attrValue(x));
		el.setAttribute("y", attrValue(y));
		el.setAttribute("text-anchor", anchor);
		el.setAttribute("dominant-baseline", "middle");

		for (const phrase of phrases) {
			const tspan = document.createElementNS(svgNS, 'tspan');
			for (const name of Object.keys(phrase.attrs)) {
				const value = phrase.attrs[name];
				if (value !== '')
					tspan.setAttribute(name, attrValue(value));
			}
			tspan.textContent = phrase.content;

			el.appendChild(tspan);
		}

		if (target)
			target.appendChild(el);
		else
			this.append(el);
		return el;
	}

	/** The size of text when the browser cannot measure it: measured in the temporary SVG, or else a guess from the font size. */
	guessWidth(text: string | number, attr: FontAttributes): TextSize {
		const svg = this.createDummySvg();
		const el = this.text(text, attr, svg);
		let size: TextSize;
		try {
			size = el.getBBox();
			if (isNaN(size.height) || !size.height) // TODO-PER: I don't think this can happen unless there isn't a browser at all.
				size = { width: attr['font-size'] / 2, height: attr['font-size'] + 2 }; // Just a wild guess.
			else
				size = { width: size.width, height: size.height };
		} catch {
			size = { width: attr['font-size'] / 2, height: attr['font-size'] + 2 }; // Just a wild guess.
		}
		svg.removeChild(el);
		return size;
	}

	createDummySvg(): SVGSVGElement {
		if (!this.dummySvg) {
			this.dummySvg = createSvg();
			const styles = [
				"display: block !important;",
				"height: 1px;",
				"width: 1px;",
				"position: absolute;"
			];
			this.dummySvg.setAttribute('style', styles.join(""));
			getBody().appendChild(this.dummySvg);
		}

		return this.dummySvg;
	}

	/**
	 * The size of text, as the browser measures it. The size of short text is
	 * cached by the text and its attributes. Measures `el` if given, which is
	 * left in place. Otherwise the text is drawn to measure it and removed.
	 */
	getTextSize(text: string | number, attr: FontAttributes, el?: SVGTextElement): TextSize {
		if (typeof text === 'number')
			text = '' + text;
		if (!text || text.match(/^\s+$/))
			return { width: 0, height: 0 };
		let key: string | undefined;
		if (text.length < 20) {
			// The short text tends to be repetitive and getBBox is really slow, so lets cache.
			key = text + JSON.stringify(attr);
			const cached = sizeCache.get(key);
			if (cached)
				return cached;
		}
		const removeLater = !el;
		if (!el)
			el = this.text(text, attr);
		let size: TextSize;
		try {
			size = el.getBBox();
			if (isNaN(size.height) || !size.height)
				size = this.guessWidth(text, attr);
			else
				size = { width: size.width, height: size.height };
		} catch {
			size = this.guessWidth(text, attr);
		}
		if (removeLater) {
			const group = this.currentGroup[0];
			if (group)
				group.removeChild(el);
			else
				this.svg.removeChild(el);
		}
		if (key)
			sizeCache.set(key, size);
		return size;
	}

	openGroup(options?: GroupOptions): SVGGElement {
		options = options ? options : {};
		const el = document.createElementNS(svgNS, "g");
		if (options.klass)
			el.setAttribute("class", options.klass);
		if (options.fill)
			el.setAttribute("fill", options.fill);
		if (options.stroke)
			el.setAttribute("stroke", options.stroke);
		if (options['data-name'])
			el.setAttribute("data-name", options['data-name']);

		if (options.prepend)
			this.prepend(el);
		else
			this.append(el);
		this.currentGroup.unshift(el);
		return el;
	}

	/**
	 * Closes the innermost group. Returns it, or null when it was empty and
	 * has been removed, or undefined when no group was open.
	 */
	closeGroup(): SVGGElement | null | undefined {
		const g = this.currentGroup.shift();
		if (g && g.children.length === 0) {
			// If nothing was added to the group it is because all the elements were invisible. We don't need the group, then.
			g.parentElement?.removeChild(g);
			return null;
		}
		return g;
	}

	/** Adds a path. `path` is its `d` attribute and `klass` its `class`. Undefined values are left out. */
	path(attr: SvgAttributes): SVGPathElement {
		const el = document.createElementNS(svgNS, "path");
		for (const key in attr) {
			if (Object.hasOwn(attr, key)) {
				if (key === 'path')
					el.setAttributeNS(null, 'd', attrValue(attr.path));
				else if (key === 'klass')
					el.setAttributeNS(null, "class", attrValue(attr[key]));
				else if (attr[key] !== undefined)
					el.setAttributeNS(null, key, attrValue(attr[key]));
			}
		}
		this.append(el);
		return el;
	}

	/** Adds a path in front of the others. Unlike `path`, undefined values are written as "undefined". */
	pathToBack(attr: SvgAttributes): SVGPathElement {
		const el = document.createElementNS(svgNS, "path");
		for (const key in attr) {
			if (Object.hasOwn(attr, key)) {
				if (key === 'path')
					el.setAttributeNS(null, 'd', attrValue(attr.path));
				else if (key === 'klass')
					el.setAttributeNS(null, "class", attrValue(attr[key]));
				else
					el.setAttributeNS(null, key, attrValue(attr[key]));
			}
		}
		this.prepend(el);
		return el;
	}

	lineToBack(attr: SvgAttributes): SVGLineElement {
		const el = document.createElementNS(svgNS, 'line');
		for (const key of Object.keys(attr))
			el.setAttribute(key, attrValue(attr[key]));
		this.prepend(el);
		return el;
	}

	append(el: Element): void {
		const group = this.currentGroup[0];
		if (group)
			group.appendChild(el);
		else
			this.svg.appendChild(el);
	}

	prepend(el: Element): void {
		// The entire group is prepended, so don't prepend the individual elements.
		const group = this.currentGroup[0];
		if (group)
			group.appendChild(el);
		else
			this.svg.insertBefore(el, this.svg.firstChild);
	}

	setAttributeOnElement(el: Element, attr: SvgAttributes): void {
		for (const key in attr) {
			if (Object.hasOwn(attr, key)) {
				el.setAttributeNS(null, key, attrValue(attr[key]));
			}
		}
	}
}

export default Svg;
