import { svgElement } from './svg-element.ts';

function createImage(): SVGElement {
	return svgElement("svg", { viewBox: "0 0 25 25", class: "abcjs-pause-svg" }, [
		svgElement("g", {}, [
			svgElement("rect", { width: "8.23", height: "25" }),
			svgElement("rect", { width: "8.23", height: "25", x: "17" }),
		]),
	]);
}

export default createImage;
