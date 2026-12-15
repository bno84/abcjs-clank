import { svgElement } from './svg-element.ts';

function createImage(): SVGElement {
	return svgElement("svg", { viewBox: "0 0 25 25", class: "abcjs-play-svg" }, [
		svgElement("g", {}, [
			svgElement("polygon", { points: "4 0 23 12.5 4 25" }),
		]),
	]);
}

export default createImage;
