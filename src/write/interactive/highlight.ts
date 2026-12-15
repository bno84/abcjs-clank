import setClass from '../helpers/set-class.ts';

/** What highlighting needs: the SVG elements to mark. */
interface HasElemset {
	elemset?: ArrayLike<Element | null | undefined> | undefined;
}

const highlight = function (this: HasElemset, klass?: string, color?: string): void {
	if (klass === undefined)
		klass = "abcjs-note_selected";
	if (color === undefined)
		color = "#ff0000";
	setClass(this.elemset, klass, "", color);
};

export default highlight;
