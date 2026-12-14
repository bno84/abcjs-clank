import type StaffGroupElement from './elements/staff-group-element.ts';

function calcHeight(staffGroup: StaffGroupElement): number {
	// the height is calculated here in a parallel way to the drawing below in hopes that both of these functions will be modified together.
	// TODO-PER: also add the space between staves. (That's systemStaffSeparation, which is the minimum distance between the staff LINES.)
	let height = 0;
	for (const voice of staffGroup.voices) {
		const staff = voice.staff;
		if (!voice.duplicate) {
			height += staff.top;
			//if (staff.bottom < 0)
			height += -staff.bottom;
		}
	}
	return height;
}

export default calcHeight;

