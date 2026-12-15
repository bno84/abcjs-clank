import { svgElement } from './svg-element.ts';

function createImage(): SVGElement {
	return svgElement("svg", { viewBox: "0 0 100 100", class: "abcjs-loading-svg" }, [
		svgElement("circle", { cx: "50", cy: "50", fill: "none", "stroke-width": "20", r: "35", "stroke-dasharray": "160 55" }),
	]);
}

export default createImage;
