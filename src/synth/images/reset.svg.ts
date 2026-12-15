import { svgElement } from './svg-element.ts';

function createImage(): SVGElement {
	return svgElement("svg", { viewBox: "0 0 25 25" }, [
		svgElement("g", {}, [
			svgElement("polygon", { points: "5 12.5 24 0 24 25" }),
			svgElement("rect", { width: "3", height: "25", x: "0", y: "0" }),
		]),
	]);
}

export default createImage;
