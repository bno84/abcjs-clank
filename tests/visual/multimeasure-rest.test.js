describe("Multi-measure rest alignment", function () {
	var score = [
		"X:1", "M:4/4", "L:1/32", "V:Vocal", "V:Ins", "K:Bbm",
		"[V:Vocal] Z2|f32|B32|e32|A32|B32|",
		"[V:Ins] B32|d32|Z4|B32|"
	].join("\n");

	function bars(voice) {
		return voice.children.filter(function (el) { return el.type === "bar"; })
			.map(function (el) { return el.x; });
	}

	function checkAlignment(options) {
		var tune = abcjs.renderAbc("paper", score, options)[0];
		var count = 0;
		tune.lines.forEach(function (line) {
			var voices = line.staffGroup.voices;
			chai.assert.deepEqual(bars(voices[0]), bars(voices[1]));
			count += bars(voices[0]).length;
		});
		chai.assert.equal(count, 7);
		return tune.lines.length;
	}

	it("aligns barlines when the resting staff changes", function () {
		checkAlignment({});
	});

	it("wraps both staves inside a four-measure rest", function () {
		chai.assert.isAbove(checkAlignment({ lineBreaks: [[3]] }), 1);
	});

	it("keeps a shared rest compressed", function () {
		var shared = score.replace("B32|d32|", "Z2|");
		var tune = abcjs.renderAbc("paper", shared, {})[0];
		tune.lines[0].staff.forEach(function (staff) {
			chai.assert.equal(staff.voices[0][0].rest.text, 2);
		});
	});
});
