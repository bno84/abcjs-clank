//    abc_dynamic_decoration.js: Definition of the DynamicDecoration class.

// DynamicDecoration: a dynamic marking, such as "p" or "ff", on a note.
//
// anchor: the absolute element of the note.
// dec: the name of the decoration.
// position: "below" to put it below the staff, otherwise it goes above.
// The layout sets its pitch, and drawing sets elemset.

class DynamicDecoration {
	constructor(anchor, dec, position) {
		this.type = "DynamicDecoration";
		this.anchor = anchor;
		this.dec = dec;
		if (position === 'below')
			this.volumeHeightBelow = 6;
		else
			this.volumeHeightAbove = 6;
		this.pitch = undefined; // This will be set later
	}
}

export default DynamicDecoration;
