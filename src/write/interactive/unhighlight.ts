import setClass from '../helpers/set-class.ts';

/** What unhighlighting needs: the SVG elements to unmark. */
interface HasElemset {
	elemset?: ArrayLike<Element | null | undefined> | undefined;
}

const unhighlight = function (this: HasElemset, klass?: string, color?: string): void {
	if (klass === undefined)
		klass = "abcjs-note_selected";
	if (color === undefined)
		color = "#000000";
	setClass(this.elemset, "", klass, color);
};

export default unhighlight;
