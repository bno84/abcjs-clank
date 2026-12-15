import spacing from '../helpers/spacing.ts';
import createAnalysis from './create-analysis.ts';
import type EngraverController from '../engraver-controller.ts';
import type { Selectable } from '../draw/selectables.ts';
import type Svg from '../svg.ts';
import type { SelectListener } from '../engraver-controller.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';
import type VoiceElement from '../creation/elements/voice-element.ts';
import type AbsoluteElement from '../creation/elements/absolute-element.ts';

/** Where an event happened. Touches get the offsets and layer coordinates from attachMissingTouchEventAttributes. */
interface Pointer {
	target: Element | null;
	offsetX: number;
	offsetY: number;
	layerX: number;
	layerY: number;
}

/** A touch of a touch event. */
interface TouchLike extends Pointer {
	pageX: number;
	pageY: number;
}

/** The events the handlers get, mouse, touch and keyboard, flattened to what they read. */
export interface SelectionEvent extends Pointer {
	type: string;
	button: number;
	keyCode: number;
	touches: TouchLike[];
	preventDefault(): void;
}

/** The handlers read the events as SelectionEvent, which has all that they read; the browser's event types do not name it. */
function asListener(fn: (ev: SelectionEvent) => void): EventListener {
	return fn as unknown as EventListener;
}

/** The box of an element, as far as hit testing needs it. */
interface Box { x: number; y: number; width: number; height: number }

function setupSelection(engraver: EngraverController, svgs: SVGSVGElement[]): void {
	engraver.rangeHighlight = rangeHighlight;
	if (engraver.dragging) {
		for (let h = 0; h < engraver.selectables.length; h++) {
			const hist = engraver.selectables[h] as Selectable;
			if (hist.svgEl.getAttribute("selectable") === "true") {
				hist.svgEl.setAttribute("tabindex", String(0));
				hist.svgEl.setAttribute("data-index", String(h));
				hist.svgEl.addEventListener("keydown", asListener(keyboardDown));
				hist.svgEl.addEventListener("keyup", asListener(keyboardSelection.bind(engraver)));
				hist.svgEl.addEventListener("focus", asListener(elementFocused.bind(engraver)));
			}
		}
	}
	for (let i = 0; i < svgs.length; i++) {
		const svg = svgs[i] as SVGSVGElement;
		// The handlers take the events as SelectionEvent, which has all that they read.
		svg.addEventListener('touchstart', asListener(mouseDown.bind(engraver)), { passive: true });
		svg.addEventListener('touchmove', asListener(mouseMove.bind(engraver)), { passive: true });
		svg.addEventListener('touchend', asListener(mouseUp.bind(engraver)), { passive: true });
		svg.addEventListener('mousedown', asListener(mouseDown.bind(engraver)));
		svg.addEventListener('mousemove', asListener(mouseMove.bind(engraver)));
		svg.addEventListener('mouseup', asListener(mouseUp.bind(engraver)));
	}
}

function getCoord(ev: Pointer): [number, number] {
	let scaleX = 1;
	let scaleY = 1;
	// A click always has a target.
	const svg = (ev.target as Element).closest('svg')
	let yOffset = 0

	// when renderer.options.responsive === 'resize' the click coords are in relation to the HTML
	// element, we need to convert to the SVG viewBox coords
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (svg && svg.viewBox && svg.viewBox.baseVal) { // Firefox passes null to this when no viewBox is given
		// Chrome makes these values null when no viewBox is given.
		if (svg.viewBox.baseVal.width !== 0)
			scaleX = svg.viewBox.baseVal.width / svg.clientWidth
		if (svg.viewBox.baseVal.height !== 0)
			scaleY = svg.viewBox.baseVal.height / svg.clientHeight
		yOffset = svg.viewBox.baseVal.y
	}

	const svgClicked = ev.target && ev.target.tagName === "svg";
	let x: number;
	let y: number;
	if (svgClicked) {
		x = ev.offsetX;
		y = ev.offsetY;
	} else {
		x = ev.layerX;
		y = ev.layerY;
	}

	x = x * scaleX;
	y = y * scaleY;
	//console.log(x, y)

	return [x, y + yOffset];
}

function elementFocused(this: EngraverController, ev: SelectionEvent): void {
	// If there had been another element focused and is being dragged, then report that before setting the new element up.
	if (this.dragMechanism === "keyboard" && this.dragYStep !== 0 && this.dragTarget)
		notifySelect.bind(this)(this.dragTarget, this.dragYStep, this.selectables.length, this.dragIndex, ev);

	this.dragYStep = 0;
}

function keyboardDown(ev: SelectionEvent): void {
	// Swallow the up and down arrow events - they will be used for dragging with the keyboard
	switch (ev.keyCode) {
		case 38:
		case 40:
			ev.preventDefault();
	}
}

function keyboardSelection(this: EngraverController, ev: SelectionEvent): void {
	// "this" is the EngraverController because of the bind(this) when setting the event listener.
	let handled = false;
	// The index is the data-index text. Arrays take it as it is, and dragIndex keeps the text, as it always has.
	const index = ((ev.target as HTMLElement).dataset.index as string) as unknown as number;
	switch (ev.keyCode) {
		case 13:
		case 32:
			handled = true;
			this.dragTarget = this.selectables[index];
			this.dragIndex = index;
			this.dragMechanism = "keyboard";
			mouseUp.bind(this)(ev);
			break;
		case 38: // arrow up
			handled = true;
			this.dragTarget = this.selectables[index];
			this.dragIndex = index;
			if (this.dragTarget && this.dragTarget.isDraggable) {
				// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
				if (this.dragging && this.dragTarget.isDraggable)
					this.dragTarget.absEl.highlight(undefined, this.dragColor);
				this.dragYStep--;
				this.dragTarget.svgEl.setAttribute("transform", "translate(0," + (this.dragYStep * spacing.STEP) + ")");
			}
			break;
		case 40: // arrow down
			handled = true;
			this.dragTarget = this.selectables[index];
			this.dragIndex = index;
			this.dragMechanism = "keyboard";
			if (this.dragTarget && this.dragTarget.isDraggable) {
				// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
				if (this.dragging && this.dragTarget.isDraggable)
					this.dragTarget.absEl.highlight(undefined, this.dragColor);
				this.dragYStep++;
				this.dragTarget.svgEl.setAttribute("transform", "translate(0," + (this.dragYStep * spacing.STEP) + ")");
			}
			break;
		case 9: // tab
			// This is losing focus - if there had been dragging, then do the callback
			if (this.dragYStep !== 0) {
				mouseUp.bind(this)(ev);
			}
			break;
		default:
			//console.log(ev);
			break;
	}
	if (handled)
		ev.preventDefault();
}

function findElementInHistory(selectables: Selectable[], el: Element | null): number {
	if (!el)
		return -1;
	// This should always exist, but it occasionally causes an exception, so check first.
	const dataset = (el as HTMLElement).dataset
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (!dataset)
		return -1
	const index = dataset.index
	for (let i = 0; i < selectables.length; i++) {
		const svgDataset = (selectables[i] as Selectable).svgEl.dataset
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
		if (svgDataset && index === svgDataset.index)
			return i;
	}
	return -1;
}

function findElementByCoord(self: EngraverController, x: number, y: number): number {
	let minDistance = 9999999;
	let closestIndex = -1;
	for (let i = 0; i < self.selectables.length && minDistance > 0; i++) {
		const el = self.selectables[i] as Selectable;

		const dim = self.getDim(el);
		if (dim.left < x && dim.right > x && dim.top < y && dim.bottom > y) {
			// See if it is a direct hit on an element - if so, definitely take it (there are no overlapping elements)
			closestIndex = i;
			minDistance = 0;
		} else if (dim.top < y && dim.bottom > y) {
			// See if it is the same vertical as the element. Then the distance is the x difference
			const horiz = Math.min(Math.abs(dim.left - x), Math.abs(dim.right - x));
			if (horiz < minDistance) {
				minDistance = horiz;
				closestIndex = i;
			}
		} else if (dim.left < x && dim.right > x) {
			// See if it is the same horizontal as the element. Then the distance is the y difference
			const vert = Math.min(Math.abs(dim.top - y), Math.abs(dim.bottom - y));
			if (vert < minDistance) {
				minDistance = vert;
				closestIndex = i;
			}
		} else {
			// figure out the distance to this element.
			const dx = Math.abs(x - dim.left) > Math.abs(x - dim.right) ? Math.abs(x - dim.right) : Math.abs(x - dim.left);
			const dy = Math.abs(y - dim.top) > Math.abs(y - dim.bottom) ? Math.abs(y - dim.bottom) : Math.abs(y - dim.top);
			const hypotenuse = Math.sqrt(dx * dx + dy * dy);
			if (hypotenuse < minDistance) {
				minDistance = hypotenuse;
				closestIndex = i;
			}
		}
	}
	return (closestIndex >= 0 && minDistance <= 12) ? closestIndex : -1;
}

function getBestMatchCoordinates(dim: Box, ev: Pointer, scale: number): [number, number] {
	// Different browsers have conflicting meanings for the coordinates that are returned.
	// If the item we want is clicked on directly, then we will just see what is the best match.
	// This seems like less of a hack than browser sniffing.
	if (dim.x <= ev.offsetX && dim.x + dim.width >= ev.offsetX &&
		dim.y <= ev.offsetY && dim.y + dim.height >= ev.offsetY)
		return [ev.offsetX, ev.offsetY];
	// Firefox returns a weird value for offset, but layer is correct.
	// Safari and Chrome return the correct value for offset, but layer is multiplied by the scale (that is, if it were rendered with { scale: 2 })
	// For instance (if scale is 2):
	// Firefox: { offsetY: 5, layerY: 335 }
	// Others: {offsetY: 335, layerY: 670} (there could be a little rounding, so the number might not be exactly 2x)
	// So, if layerY/scale is approx. offsetY, then use offsetY, otherwise use layerY
	const epsilon = Math.abs(ev.layerY / scale - ev.offsetY);
	if (epsilon < 3)
		return [ev.offsetX, ev.offsetY];
	else
		return [ev.layerX, ev.layerY];
}

function getTarget(target: Element | null): Element | null {
	// This searches up the dom for the first item containing the attribute "selectable", or stopping at the SVG.
	if (!target)
		return null;
	if (target.tagName === "svg")
		return target;

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (!target.getAttribute)
		return null;	
	let found: string | boolean | null = target.getAttribute("selectable");
	while (!found) {
		if (!target.parentElement)
			found = true;
		else {
			target = target.parentElement;
			if (target.tagName === "svg")
				found = true;
			else
				found = target.getAttribute("selectable");
		}
	}
	return target;
}

function getMousePosition(self: EngraverController, ev: Pointer): { x: number; y: number; clickedOn: number } {
	// if the user clicked exactly on an element that we're interested in, then we already have the answer.
	// This is more reliable than the calculations because firefox returns different coords for offsetX, offsetY
	let x: number;
	let y: number;
	let box: [number, number];
	let clickedOn = findElementInHistory(self.selectables, getTarget(ev.target));
	if (clickedOn >= 0) {
		// There was a direct hit on an element.
		box = getBestMatchCoordinates(((self.selectables[clickedOn] as Selectable).svgEl as SVGGraphicsElement).getBBox(), ev, self.scale as number);
		x = box[0];
		y = box[1];
		//console.log("clicked on", clickedOn, x, y, self.selectables[clickedOn].svgEl.getBBox(), ev.target.getBBox());
	} else {
		// See if they clicked close to an element.
		box = getCoord(ev);
		x = box[0];
		y = box[1];
		clickedOn = findElementByCoord(self, x, y);
		//console.log("clicked near", clickedOn, x, y, printEl(ev.target));
	}
	return { x: x, y: y, clickedOn: clickedOn };
}

function attachMissingTouchEventAttributes(touchEv: SelectionEvent | null | undefined): void {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream: a touch event may lack touches, and a handler may be called with no event
	if (!touchEv || !touchEv.target || !touchEv.touches || touchEv.touches.length < 1)
		return
	const rect = touchEv.target.getBoundingClientRect();
	const touch = touchEv.touches[0] as TouchLike;
	const offsetX = touch.pageX - rect.left;
	const offsetY = touch.pageY - rect.top;

	touch.offsetX = offsetX;
	touch.offsetY = offsetY;

	touch.layerX = touch.pageX;
	touch.layerY = touch.pageY;
}

function mouseDown(this: EngraverController, ev: SelectionEvent): void {
	// "this" is the EngraverController because of the bind(this) when setting the event listener.
	let _ev: Pointer = ev;
	if (ev.type === 'touchstart') {
		attachMissingTouchEventAttributes(ev);
		if (ev.touches.length > 0)
			_ev = ev.touches[0] as TouchLike;
	}

	const positioning = getMousePosition(this, _ev);

	// Only start dragging if the user clicked close enough to an element and clicked with the main mouse button.
	if (positioning.clickedOn >= 0 && (ev.type === 'touchstart' || ev.button === 0) && this.selectables[positioning.clickedOn]) {
		const dragTarget = this.selectables[positioning.clickedOn] as Selectable;
		this.dragTarget = dragTarget;
		this.dragIndex = positioning.clickedOn;
		this.dragMechanism = "mouse";
		this.dragMouseStart = { x: positioning.x, y: positioning.y };
		if (this.dragging && dragTarget.isDraggable) {
			addGlobalClass(this.renderer.paper, "abcjs-dragging-in-progress");
			dragTarget.absEl.highlight(undefined, this.dragColor);
		}
	}
}

function mouseMove(this: EngraverController, ev: SelectionEvent): void {
	let _ev: Pointer = ev;
	if (ev.type === 'touchmove') {
		attachMissingTouchEventAttributes(ev);
		if (ev.touches.length > 0)
			_ev = ev.touches[0] as TouchLike;
	}
	this.lastTouchMove = ev;
	// "this" is the EngraverController because of the bind(this) when setting the event listener.

	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (!this.dragTarget || !this.dragging || !this.dragTarget.isDraggable || this.dragMechanism !== 'mouse' || !this.dragMouseStart)
		return;

	const positioning = getMousePosition(this, _ev);

	const yDist = Math.round((positioning.y - this.dragMouseStart.y) / spacing.STEP);
	if (yDist !== this.dragYStep) {
		this.dragYStep = yDist;
		this.dragTarget.svgEl.setAttribute("transform", "translate(0," + (yDist * spacing.STEP) + ")");
	}
}

function mouseUp(this: EngraverController, ev: SelectionEvent): void {
	// "this" is the EngraverController because of the bind(this) when setting the event listener.
	let _ev: Pointer = ev;
	if (ev.type === 'touchend' && this.lastTouchMove) {
		attachMissingTouchEventAttributes(this.lastTouchMove);
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
		if (this.lastTouchMove && this.lastTouchMove.touches && this.lastTouchMove.touches.length > 0)
			_ev = this.lastTouchMove.touches[0] as TouchLike;
	}

	if (!this.dragTarget)
		return;

	clearSelection.bind(this)();
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (this.dragTarget.absEl && this.dragTarget.absEl.highlight) {
		this.selected = [this.dragTarget.absEl];
		this.dragTarget.absEl.highlight(undefined, this.selectionColor);
	}

	notifySelect.bind(this)(this.dragTarget, this.dragYStep, this.selectables.length, this.dragIndex, _ev);
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
	if (this.dragTarget.svgEl && this.dragTarget.svgEl.focus) {
		this.dragTarget.svgEl.focus();
		this.dragTarget = null;
		this.dragIndex = -1;
	}
	// The renderer has no svg (it has a paper), so this has never removed the class.
	removeGlobalClass(undefined, "abcjs-dragging-in-progress");
}

function setSelection(this: EngraverController, dragIndex: number): void {
	if (dragIndex >= 0 && dragIndex < this.selectables.length) {
		const dragTarget = this.selectables[dragIndex] as Selectable;
		this.dragTarget = dragTarget;
		this.dragIndex = dragIndex;
		this.dragMechanism = "keyboard";
		// mouseUp reads only the target of this event.
		mouseUp.bind(this)({ target: dragTarget.svgEl } as unknown as SelectionEvent);
	}
}


function notifySelect(this: EngraverController, target: Selectable, dragStep: number, dragMax: number, dragIndex: number, ev: Pointer): void {
	const ret = createAnalysis(target, ev)
	const classes = ret.classes
	const analysis = ret.analysis

	for (let i = 0; i < this.listeners.length; i++) {
		(this.listeners[i] as SelectListener)(target.absEl.abcelem, target.absEl.tuneNumber, classes.join(' '), analysis, { step: dragStep, max: dragMax, index: dragIndex, setSelection: setSelection.bind(this) }, ev);
	}
}

function clearSelection(this: EngraverController): void {
	for (let i = 0; i < this.selected.length; i++) {
		(this.selected[i] as { unhighlight(klass?: string, color?: string): void }).unhighlight(undefined, this.renderer.foregroundColor);
	}
	this.selected = [];
}

function rangeHighlight(this: EngraverController, start: number, end: number): void {
	clearSelection.bind(this)();
	for (let line = 0; line < this.staffgroups.length; line++) {
		const voices = (this.staffgroups[line] as StaffGroupElement).voices;
		for (let voice = 0; voice < voices.length; voice++) {
			const elems = (voices[voice] as VoiceElement).children;
			for (let elem = 0; elem < elems.length; elem++) {
				const el = elems[elem] as AbsoluteElement;
				// Since the user can highlight more than an element, or part of an element, a hit is if any of the endpoints
				// is inside the other range.
				const elStart = el.abcelem.startChar as number;
				const elEnd = el.abcelem.endChar as number;
				if ((end > elStart && start < elEnd) || ((end === start) && end === elEnd)) {
					//		if (elems[elem].abcelem.startChar>=start && elems[elem].abcelem.endChar<=end) {
					this.selected[this.selected.length] = el;
					el.highlight(undefined, this.selectionColor);
				}
			}
		}
	}
}

function getClassSet(el: Element): Record<string, boolean> {
	let oldClass = el.getAttribute('class');
	if (!oldClass)
		oldClass = "";
	const klasses = oldClass.split(" ");
	const obj: Record<string, boolean> = {};
	for (let i = 0; i < klasses.length; i++)
		obj[klasses[i] as string] = true;
	return obj;
}

function setClassSet(el: Element, klassSet: Record<string, boolean>): void {
	const klasses = [];
	for (const key in klassSet) {
		if (Object.hasOwn(klassSet, key))
			klasses.push(key);
	}
	el.setAttribute('class', klasses.join(' '));
}

function addGlobalClass(svg: Svg | null | undefined, klass: string): void {
	if (svg) {
		const obj = getClassSet(svg.svg);
		obj[klass] = true;
		setClassSet(svg.svg, obj);
	}
}

function removeGlobalClass(svg: Svg | null | undefined, klass: string): void {
	if (svg) {
		const obj = getClassSet(svg.svg);
		Reflect.deleteProperty(obj, klass);
		setClassSet(svg.svg, obj);
	}
}

export default setupSelection;
