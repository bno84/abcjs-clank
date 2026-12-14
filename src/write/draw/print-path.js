// printPath: draws a path in the SVG, with the attributes it is given. Every
// shape in the music that is a path goes through here.

function printPath(renderer, attrs, params) {
	const ret = renderer.paper.path(attrs);

	return ret;
}

export default printPath;
