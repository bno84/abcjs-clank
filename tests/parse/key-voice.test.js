describe("Parser Key and Voice", function() {
	function parse(abc) {
		return abcjs.renderAbc("paper", abc, {})[0];
	}

	function staffKey(tune, line) {
		return tune.lines[line].staff[0].key;
	}

	it("keeps a non-standard key with a percussion clef", function() {
		var tune = parse("X:1\nK:HP clef=perc\nCD|\n");
		chai.assert.equal(staffKey(tune, 0).root, "HP");
		chai.assert.deepEqual(staffKey(tune, 0).accidentals, []);
	});

	it("keeps a non-standard key without a clef", function() {
		var tune = parse("X:1\nK:Hp clef=none\nCD|\n");
		chai.assert.equal(staffKey(tune, 0).root, "Hp");
		chai.assert.deepEqual(staffKey(tune, 0).accidentals.map(function(a) { return a.acc + a.note; }), ["naturalg", "sharpf", "sharpc"]);
	});

	it("ignores an unknown key change with a percussion clef", function() {
		var tune = parse("X:1\nK:D clef=perc\nCD|\nK:Fb\nCD|\n");
		chai.assert.equal(staffKey(tune, 1).root, "D");
		chai.assert.equal(staffKey(tune, 1).accidentals.length, 2);
	});
});
