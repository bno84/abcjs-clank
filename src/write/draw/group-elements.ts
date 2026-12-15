import type Svg from '../svg.ts';
import type EngraverController from '../engraver-controller.ts';

/**
 * Begin a group of glyphs that will always be moved, scaled and highlighted together
 */

class Group {
	declare ingroup: boolean;
	declare paper?: Svg;
	declare controller?: EngraverController;

	constructor() {
		this.ingroup = false;
	}

	beginGroup(paper: Svg, controller: EngraverController): void {
		this.paper = paper;
		this.controller = controller;
		this.ingroup = true;
		this.paper.openGroup();
	}

	isInGroup(): boolean {
		return this.ingroup;
	}

	/**
	 * End a group of glyphs that will always be moved, scaled and highlighted together
	 */
	endGroup(klass: string, name: string, extraClass?: string): SVGGElement | null | undefined {
		this.ingroup = false;
		if (!this.paper || !this.controller)
			throw new Error("endGroup was called before beginGroup");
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
