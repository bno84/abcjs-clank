/**
 * Begin a group of glyphs that will always be moved, scaled and highlighted together
 */

class Group {
	constructor() {
		this.ingroup = false;
	}

	beginGroup(paper, controller) {
		this.paper = paper;
		this.controller = controller;
		this.ingroup = true;
		this.paper.openGroup();
	}

	isInGroup() {
		return this.ingroup;
	}

	/**
	 * End a group of glyphs that will always be moved, scaled and highlighted together
	 */
	endGroup(klass, name, extraClass) {
		this.ingroup = false;
		const ret = this.paper.closeGroup();
		if (ret) {
			let c = this.controller.classes.generate(klass)
			if (c) {
				if (extraClass)
					c += ' ' + extraClass
				ret.setAttribute("class", c)
			}
			ret.setAttribute("fill", this.controller.renderer.foregroundColor)
			ret.setAttribute("stroke", "none")
			ret.setAttribute("data-name", name)
		}
		return ret;
	}
}

// There is just a singleton of this object.
const elementGroup = new Group();

export default elementGroup;
