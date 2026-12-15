const svgNS = "http://www.w3.org/2000/svg";

/** An SVG element with attributes, built without parsing markup. */
export function svgElement(tag: string, attributes: Record<string, string>, children: SVGElement[] = []): SVGElement {
	const el = document.createElementNS(svgNS, tag);
	for (const name of Object.keys(attributes))
		el.setAttribute(name, attributes[name] as string);
	el.append(...children);
	return el;
}
