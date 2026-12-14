/**
 * Adds the class `addClass` to each element and removes `removeClass`. Sets the
 * attribute that the element names in `highlight`, or else `fill`, to `color`.
 */
function setClass(elemset: ArrayLike<Element | null | undefined> | null | undefined, addClass: string, removeClass: string | RegExp, color: string | null): void {
	if (!elemset)
		return;
	for (let i = 0; i < elemset.length; i++) {
		const el = elemset[i];
		if (!el)
			continue;
		let attr = el.getAttribute("highlight");
		if (!attr) attr = "fill";
		// A null color is written as the text "null", as callers have always got.
		el.setAttribute(attr, String(color));
		let kls = el.getAttribute("class");
		if (!kls) kls = "";
		kls = kls.replace(removeClass, "");
		kls = kls.replace(addClass, "");
		if (addClass.length > 0) {
			if (kls.length > 0 && kls[kls.length - 1] !== ' ') kls += " ";
			kls += addClass;
		}
		el.setAttribute("class", kls);
	}
}

export default setClass;
