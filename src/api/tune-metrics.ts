import tunebook from './abc_tunebook.ts';
import type { RenderOptions } from './abc_tunebook_svg.ts';
import EngraverController from '../write/engraver-controller.ts';
import type { MeasureSection } from '../write/engraver-controller.ts';
import type { TuneObject } from '../data/abc_tune.ts';

/** The metrics of one tune. */
export interface TuneMetrics {
	/** The widths of the measures, one entry per run of music lines. */
	sections: MeasureSection[];
}

const tuneMetrics = function(abc: string, params?: RenderOptions): TuneMetrics[] {
    function callback(_div: HTMLElement | '*', tune: TuneObject): TuneMetrics {
		const div = document.createElement("div");
		div.setAttribute("style", "visibility: hidden;");
		document.body.appendChild(div);
		const engraver_controller = new EngraverController(div, params);
		const widths = engraver_controller.getMeasureWidths(tune);
            div.parentNode?.removeChild(div);
        return {sections: widths};
    }

    return tunebook.renderEngine(callback, "*", abc, params) as TuneMetrics[];
};

export default tuneMetrics;
