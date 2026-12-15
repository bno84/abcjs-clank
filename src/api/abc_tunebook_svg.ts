import tunebook from './abc_tunebook.ts';
import type { RenderEngineParams, RenderTarget } from './abc_tunebook.ts';

import EngraverController from '../write/engraver-controller.ts';
import type { EngraverParams, SelectListener } from '../write/engraver-controller.ts';
import type { ParseOptions } from '../parse/abc_parse.ts';
import type { TuneObject } from '../data/abc_tune.ts';
import type { TablatureList } from '../tablatures/abc_tablatures.ts';
import type { WrapOptions, WrapParams } from '../parse/wrap_lines.ts';
import Parse from '../parse/abc_parse.ts';
import * as wrap from '../parse/wrap_lines.ts';


/** The options of `renderAbc`: those of the parser, the engraver, and of how the tune is placed. */
export interface RenderOptions extends ParseOptions, Omit<EngraverParams, 'chordGrid'> {
	/** The index, starting at zero, of the first tune to render. */
	startingTune?: number | string | undefined;
	/** The tablature to add, one list item per staff. */
	tablature?: RenderEngineParams['tablature'];
	/** The id of the element to show the warnings in; passed on to the tablature. */
	warnings_id?: string | undefined;
	/** Break the lines to fit `staffwidth`. */
	wrap?: WrapOptions | undefined;
	/** Called with each tune after it is parsed and before it is drawn. */
	afterParsing?: ((tune: TuneObject, tuneNumber: number, abcString: string) => void) | undefined;
	/** The element is a viewport on the music, which is as wide as the tune. */
	viewportHorizontal?: boolean | undefined;
	viewportVertical?: boolean | undefined;
	/** With `viewportHorizontal`: scroll instead of clipping. */
	scrollHorizontal?: boolean | undefined;
	responsive?: 'resize' | undefined;
}

/** The second options argument of `renderAbc`, where `listener.highlight` is the click listener. */
export interface EngraverOptions extends RenderOptions {
	listener?: { highlight?: SelectListener | undefined } | undefined;
}

const resizeDivs: Record<string, HTMLElement> = {};
function resizeOuter() {
    let width = window.innerWidth;
    for (const id in resizeDivs) {
        if (Object.hasOwn(resizeDivs, id)) {
            const outer = resizeDivs[id] as HTMLElement;
            const ofs = outer.offsetLeft;
            width -= ofs * 2;
            outer.style.width = width + "px";
        }
    }
}

try {
    window.addEventListener("resize", resizeOuter);
    window.addEventListener("orientationChange", resizeOuter);
} catch(e) {
    // if we aren't in a browser, this code will crash, but it is not needed then either.
}

function renderOne(div: HTMLElement, tune: TuneObject, params: RenderOptions, tuneNumber: number, lineOffset: number): void {
    if (params.viewportHorizontal) {
        // Create an inner div that holds the music, so that the passed in div will be the viewport.
        const inner = document.createElement("div");
        inner.className = "abcjs-inner";
        div.replaceChildren(inner);
        if (params.scrollHorizontal) {
            div.style.overflowX = "auto";
            div.style.overflowY = "hidden";
        } else
            div.style.overflow = "hidden";
        resizeDivs[div.id] = div; // We use a hash on the element's id so that multiple calls won't keep adding to the list.
        div = div.children[0] as HTMLElement; // The music should be rendered in the inner div.
    }
    else if (params.viewportVertical) {
        // Create an inner div that holds the music, so that the passed in div will be the viewport.
        const inner = document.createElement("div");
        inner.className = "abcjs-inner scroll-amount";
        div.replaceChildren(inner);
        div.style.overflowX = "hidden";
        div.style.overflowY = "auto";
        div = div.children[0] as HTMLElement; // The music should be rendered in the inner div.
    }
    else
	    div.replaceChildren();
    const engraver_controller = new EngraverController(div, params);
    engraver_controller.engraveABC(tune, tuneNumber, lineOffset);
    tune.engraver = engraver_controller;
    if (params.viewportVertical || params.viewportHorizontal) {
        // If we added a wrapper around the div, then we need to size the wrapper, too.
        const parent = div.parentNode as HTMLElement;
        parent.style.width = div.style.width;
    }
}

// A quick way to render a tune from javascript when interactivity is not required.
// This is used when a javascript routine has some abc text that it wants to render
// in a div or collection of divs. One tune or many can be rendered.
//
// parameters:
//      output: an array of divs that the individual tunes are rendered to.
//          If the number of tunes exceeds the number of divs in the array, then
//          only the first tunes are rendered. If the number of divs exceeds the number
//          of tunes, then the unused divs are cleared. The divs can be passed as either
//          elements or strings of ids. If ids are passed, then the div MUST exist already.
//          (if a single element is passed, then it is an implied array of length one.)
//          (if a null is passed for an element, or the element doesn't exist, then that tune is skipped.)
//      abc: text representing a tune or an entire tune book in ABC notation.
//      renderParams: hash of:
//          startingTune: an index, starting at zero, representing which tune to start rendering at.
//              (If this element is not present, then rendering starts at zero.)
//          width: 800 by default. The width in pixels of the output paper
const renderAbc = function(output: RenderTarget | ArrayLike<RenderTarget>, abc: string, parserParams?: RenderOptions, engraverParams?: EngraverOptions, renderParams?: RenderOptions): TuneObject[] {
    // Note: all parameters have been condensed into the first ones. It doesn't hurt anything to allow the old format, so just copy them here.
    const params: RenderOptions = {};
    const fields = params as Record<string, unknown>;
    let key: string;
    if (parserParams) {
        for (key in parserParams) {
            if (Object.hasOwn(parserParams, key)) {
                fields[key] = (parserParams as Record<string, unknown>)[key];
            }
        }
        if (params.warnings_id && params.tablature) {
            (params.tablature as TablatureList).warning_id = params.warnings_id;
        }
    }
    if (engraverParams) {
        for (key in engraverParams) {
            if (Object.hasOwn(engraverParams, key)) {
	            // There is a conflict with the name of the parameter "listener". If it is in the second parameter, then it is for click.
	            if (key === "listener") {
	            	if (engraverParams.listener?.highlight)
		                params.clickListener = engraverParams.listener.highlight;
	            } else
                    fields[key] = (engraverParams as Record<string, unknown>)[key];
            }
        }
    }
    if (renderParams) {
        for (key in renderParams) {
            if (Object.hasOwn(renderParams, key)) {
                fields[key] = (renderParams as Record<string, unknown>)[key];
            }
        }
    }

    function callback(div: HTMLElement | '*', tune: TuneObject, tuneNumber: number, abcString: string): TuneObject | null {
        let removeDiv = false;
        if (div === "*") {
            removeDiv = true;
            div = document.createElement("div");
            div.setAttribute("style", "visibility: hidden;");
            document.body.appendChild(div);
        }
        if (!removeDiv && params.wrap && params.staffwidth) {
            tune = doLineWrapping(div, tune, tuneNumber, abcString, params);
	        return tune;
        }
        if (params.afterParsing)
            params.afterParsing(tune, tuneNumber, abcString);
        renderOne(div, tune, params, tuneNumber, 0);
        if (removeDiv)
            div.parentNode?.removeChild(div);
        return null;
    }

    return tunebook.renderEngine(callback, output, abc, params) as TuneObject[];
};

function doLineWrapping(div: HTMLElement, tune: TuneObject, tuneNumber: number, abcString: string, params: RenderOptions): TuneObject {
	const engraver_controller = new EngraverController(div, params);
	const widths = engraver_controller.getMeasureWidths(tune);

	const ret = wrap.calcLineWraps(tune, widths, params as unknown as WrapParams) // wrap and staffwidth are set;
	if (ret.reParse) {
        const abcParser = new Parse();
        abcParser.parse(abcString, ret.revisedParams);
        tune = abcParser.getTune();
        const warnings = abcParser.getWarnings();
        if (warnings)
            tune.warnings = warnings;
    }
    if (params.afterParsing)
        params.afterParsing(tune, tuneNumber, abcString);
    renderOne(div, tune, ret.revisedParams, tuneNumber, 0);
	tune.explanation = ret.explanation;
	return tune;
}

export default renderAbc;
