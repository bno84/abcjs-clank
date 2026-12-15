import type { MusicLine } from '../../data/model.ts';
import type StaffGroupElement from '../../write/creation/elements/staff-group-element.ts';
import type { AbsoluteChild } from '../../write/creation/elements/absolute-element.ts';
import type RelativeElement from '../../write/creation/elements/relative-element.ts';

/**
 * Layout tablature informations for draw
 */
class StringTablature {
	declare numLines: number;
	declare lineSpace: number;
	declare verticalSize: number;
	declare bar: { pitch: number; pitch2: number; height: number };

	constructor(numLines: number, lineSpace: number) {
		//console.log("INIT StringTablature constructor")
		this.numLines = numLines;
		this.lineSpace = lineSpace;
		this.verticalSize = this.numLines * this.lineSpace;
		const pitch = 3;
		this.bar = {
			pitch: pitch,
			pitch2: lineSpace * numLines,
			height: 5,
		};
	}

	/**
	 * return true if current line should not produce a tab
	 */
	bypass(line: MusicLine): boolean {
		//console.log("RENDER StringTablature bypass")
		const voices = (line.staffGroup as StaffGroupElement).voices;
		if (voices.length > 0) {
			if ((voices[0] as (typeof voices)[number]).isPercussion) return true;
		}
		return false;
	}

	setRelative(child: AbsoluteChild, relative: RelativeElement, first: boolean): boolean {
		//console.log("RENDER StringTablature setRelative")
		switch (child.type) {
			case 'bar':
				relative.pitch = this.bar.pitch;
				relative.pitch2 = this.bar.pitch2;
				// StringTablature has no `height`, so this sets undefined (see UPSTREAM-BUGS.md).
				relative.height = (this as unknown as { height: number }).height;
				break;
			case 'symbol': {
				const top = this.bar.pitch2 / 2;
				if ((child).name == 'dots.dot') {
					if (first) {
						relative.pitch = top;
						return false;
					} else {
						relative.pitch = top + this.lineSpace;
						return true;
					}
				}
				break;
			}
		}
		return first;
	}
}

export default StringTablature;
