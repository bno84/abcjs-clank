/**
 * Begin a group of glyphs that will always be moved, scaled and highlighted together
 */

function Group() {
	this.ingroup = false;
}

Group.prototype.beginGroup = function (paper, controller) {
	this.paper = paper;
	this.controller = controller;
	this.ingroup = true;
	this.paper.openGroup();
};

Group.prototype.isInGroup = function () {
	return this.ingroup;
}

/**
 * End a group of glyphs that will always be moved, scaled and highlighted together
 */
Group.prototype.endGroup = function (klass, name, extraClass) {
	this.ingroup = false;
	var ret = this.paper.closeGroup();
	if (ret) {
		var c = this.controller.classes.generate(klass)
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
};

// There is just a singleton of this object.
var elementGroup = new Group();

module.exports = elementGroup;
