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

	it("transposes into the modes that need the other spelling", function() {
		// One half step up from C locrian is Db locrian, which would need double flats: C# locrian has the signature of D major.
		var tune = abcjs.renderAbc("paper", "X:1\nK:C loc\nCDEF|\n", { visualTranspose: 1 })[0];
		chai.assert.equal(staffKey(tune, 0).root, "C");
		chai.assert.equal(staffKey(tune, 0).acc, "#");
		chai.assert.equal(staffKey(tune, 0).accidentals.length, 2);
		tune = abcjs.renderAbc("paper", "X:1\nK:G phr\nGABc|\n", { visualTranspose: 1 })[0];
		chai.assert.equal(staffKey(tune, 0).root, "G");
		chai.assert.equal(staffKey(tune, 0).acc, "#");
		chai.assert.equal(staffKey(tune, 0).accidentals.length, 4);
	});

	it("transposes the names of notes with double accidentals", function() {
		var tune = abcjs.renderAbc("paper", "X:1\nK:C\n^^F __B ^F c|\n", { visualTranspose: 2 })[0];
		var names = tune.lines[0].staff[0].voices[0].filter(function(el) { return el.el_type === "note"; })
			.map(function(el) { return el.pitches[0].name; });
		chai.assert.deepEqual(names, ["^^G", "_c", "^G", "d"]);
	});

	it("ignores middle= without a value in a voice", function() {
		var tune = parse("X:1\nK:C\nV:1 middle=\nC|\n");
		chai.assert.equal(tune.lines[0].staff[0].clef.verticalPos, 0);
		tune = parse("X:1\nK:C\nV:1 clef=bass m\nC|\n");
		chai.assert.equal(tune.lines[0].staff[0].clef.type, "bass");
		chai.assert.equal(tune.lines[0].staff[0].clef.verticalPos, -12);
		chai.assert.equal(tune.warnings.length, 1);
	});

	it("warns about a missing close quote in score=", function() {
		var tune = parse("X:1\nK:C\nV:1 score=\"_B\nC|\n");
		chai.assert.equal(tune.warnings.length, 1);
		chai.assert.include(tune.warnings[0], "Missing close quote");
	});
});
