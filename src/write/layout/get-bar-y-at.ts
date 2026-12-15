// getBarYAt: the y of a beam at the given x, from the line that runs from its start to its end.

function getBarYAt(startx: number, starty: number, endx: number, endy: number, x: number): number {
	return starty + (endy - starty) / (endx - startx) * (x - startx);
}

export default getBarYAt;

