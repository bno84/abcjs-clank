// toTimeAndStaffBased: groups the notes of each line by staff and by the time that they start.

import type AbsoluteElement from '../creation/elements/absolute-element.ts';
import type StaffGroupElement from '../creation/elements/staff-group-element.ts';

/** The notes of a staff that start at the same time, by the time: "T" and the time in thousandths of a whole note. */
export type TimeSlots = Record<string, AbsoluteElement[]>;

function toTimeAndStaffBased(abcLines: Array<{ staffGroup?: StaffGroupElement | undefined }>): TimeSlots[][] {
	const results: TimeSlots[][] = []
	for (const line of abcLines) {
		const staffGroup = line.staffGroup

		const group: TimeSlots[] = []
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- kept from upstream, which guards against shapes the types rule out
		if (staffGroup && staffGroup.staffs) {
			for (const staff of staffGroup.staffs) {
				const timeSlot: TimeSlots = {}
				for (const voiceIndex of staff.voices) {
					const voice = staffGroup.voices[voiceIndex]
					if (!voice) continue
					let time = 0
					for (const child of voice.children) {
						const index = 'T' + Math.round(time*1000) // There can be inexactness when calculating triplets, so we'll round, but we'll make sure that no make sure that we don't lose necessary precision by making it a shorter time than would ever happen
						let slot = timeSlot[index]
						if (!slot) {
							slot = []
							timeSlot[index] = slot
						}
						if (child.abcelem.el_type === 'note') {
							slot.push(child)
							time += child.duration
						}
					}
				}
				// Now timeSlot is an object with all the voices on a particular staff that
				// happen at the same time as an array.
				group.push(timeSlot)
			}
		}
		results.push(group)
	}
	return results
}

export default toTimeAndStaffBased;
