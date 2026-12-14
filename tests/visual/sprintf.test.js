describe("sprintf", function() {
	// Nothing in the library passes a width to sprintf, so there is no public API path to this.
	// The module is loaded on its own with a dynamic import, since the test files are classic scripts.
	var sprintf;
	before(function() {
		return import('../../src/write/draw/sprintf.js').then(function(m) { sprintf = m.default; });
	});

	it("pads to a width", function() {
		chai.assert.equal(sprintf("%5d", 42), "   42");
		chai.assert.equal(sprintf("%05d", 42), "00042");
		chai.assert.equal(sprintf("%-5d|", 42), "42   |");
	});

	it("does not pad a value that is already wide enough", function() {
		chai.assert.equal(sprintf("%2d", 1234), "1234");
	});

	it("formats without a width", function() {
		chai.assert.equal(sprintf("M %f %f", 1.5, 2), "M 1.5 2");
	});
});
