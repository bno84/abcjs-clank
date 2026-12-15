describe("Synth", function() {

	// The tests never reach the network: requests under /no-soundfonts/ get a short silent WAV instead of a note.
	function silentWav() {
		const samples = 4410;
		const buf = new ArrayBuffer(44 + samples * 2);
		const v = new DataView(buf);
		const str = function (o, t) { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
		str(0, "RIFF"); v.setUint32(4, 36 + samples * 2, true); str(8, "WAVEfmt ");
		v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
		v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
		str(36, "data"); v.setUint32(40, samples * 2, true);
		return buf;
	}
	// Requests under /no-soundfonts/ are answered with the silent WAV and counted per URL.
	const RealFetch = window.fetch;
	const fetched = [];
	function fakeFetch(input, init) {
		const url = String(input);
		if (url.indexOf("/no-soundfonts/") < 0)
			return Promise.reject(new Error("The tests must not reach the network: " + url));
		fetched.push(url);
		return Promise.resolve(new Response(silentWav(), { status: 200 }));
	}
	before(function () { window.fetch = fakeFetch; });
	after(function () { window.fetch = RealFetch; });

	it("reuses the notes of a soundFontUrl, with or without the trailing slash, until the cache is cleared", function() {
		const init = function (url) {
			const tune = abcjs.renderAbc("paper", "CDE|", {});
			return new abcjs.synth.CreateSynth().init({ visualObj: tune[0], options: { soundFontUrl: url } });
		};
		abcjs.synth.clearSoundFontCache();
		fetched.length = 0;
		return init("/no-soundfonts/font-c").then(function (first) {
			const count = fetched.length;
			chai.assert.equal(count, first.loaded.length);
			return init("/no-soundfonts/font-c/").then(function (again) {
				chai.assert.equal(fetched.length, count);
				chai.assert.equal(again.cached.length, count);
				abcjs.synth.clearSoundFontCache("/no-soundfonts/font-c");
				return init("/no-soundfonts/font-c/");
			}).then(function (afterClear) {
				chai.assert.equal(fetched.length, count * 2);
				chai.assert.equal(afterClear.loaded.length, count);
			});
		});
	});

	it("takes the sounds from a noteSource instead of a soundFontUrl", function() {
		const requested = [];
		const buffers = {};
		const source = {
			getNote: function (instrument, noteName, ctx) {
				requested.push(instrument + ":" + noteName);
				if (!buffers[noteName])
					buffers[noteName] = Promise.resolve(ctx.createBuffer(1, 4410, 44100));
				return buffers[noteName];
			},
			peek: function (instrument, noteName) { return buffers[noteName]; },
			clear: function () {},
		};
		fetched.length = 0;
		const tune = abcjs.renderAbc("paper", "CD|", {});
		return new abcjs.synth.CreateSynth().init({ visualObj: tune[0], options: { noteSource: source } }).then(function (result) {
			chai.assert.isAbove(requested.length, 0);
			chai.assert.equal(result.loaded.length, requested.length);
			chai.assert.equal(fetched.length, 0);
		});
	});

	it("rejects with NoSoundFont without a soundFontUrl or a noteSource", function() {
		const tune = abcjs.renderAbc("paper", "CD|", {});
		return new abcjs.synth.CreateSynth().init({ visualObj: tune[0], options: {} }).then(function () {
			chai.assert.fail("init should reject");
		}, function (err) {
			chai.assert.equal(err.status, "NoSoundFont");
		});
	});

	var abcTwoRepeats = "M: 4/4\n" +
		"|:C8|1D8::2E8||F8:|\n"

	var expectedTwoRepeats = [
		{"cmd":"program","channel":0,"instrument":0},
		{"cmd":"note","pitch":60,"volume":105,"start":0,"duration":1,"instrument":0,"startChar":9,"endChar":11,"gap":0},
		{"cmd":"note","pitch":62,"volume":105,"start":1,"duration":1,"instrument":0,"startChar":13,"endChar":15,"gap":0},
		{"cmd":"note","pitch":60,"volume":105,"start":2,"duration":1,"instrument":0,"startChar":9,"endChar":11,"gap":0},
		{"cmd":"note","pitch":64,"volume":105,"start":3,"duration":1,"instrument":0,"startChar":18,"endChar":20,"gap":0},
		{"cmd":"note","pitch":65,"volume":105,"start":4,"duration":1,"instrument":0,"startChar":22,"endChar":24,"gap":0},
		{"cmd":"note","pitch":64,"volume":105,"start":5,"duration":1,"instrument":0,"startChar":18,"endChar":20,"gap":0},
		{"cmd":"note","pitch":65,"volume":105,"start":6,"duration":1,"instrument":0,"startChar":22,"endChar":24,"gap":0},
	]

	var abcThatsAPlenty =
	'T:That\'s A Plenty\n' +
	'M:4/4\n' +
	'L:1/8\n' +
	'Q:1/4=220\n' +
	'K:Dm\n' +
	'P:A\n' +
	'"Dm"d2^c2d2c2|d2^cd- dc =c=B|"Gm"_B2A2B2A2|B2AB- BA GF|\n' +
	'"A7"E2BA-A4|E2BA-A4|1"Dm"D^C DE FE D^D|"A7"E^D EA-A4:|2A^G AB A=G FE|"Dm"D8y||\n';

	//////////////////////////////////////////////////////////

	it("two repeated sections", function() {
		this.timeout(14000);
		const tune = abcjs.renderAbc("paper", abcTwoRepeats, {
			add_classes: true,
			paddingtop: 0,
			paddingbottom: 0,
			paddingright: 0,
			paddingleft: 0,
			format: {
				vocalfont: "Helvetica 14",
			}
		});
		const synthController = new abcjs.synth.SynthController();
		synthController.load("#midi", self.cursorControl, {
			displayLoop: true,
			displayRestart: true,
			displayPlay: true,
			displayProgress: true,
			displayWarp: true
		});
		synthController.setTune(tune[0], false, {
			soundFontUrl: "/no-soundfonts/",
		});
		return synthController.play().then(function (response){
			console.log(JSON.stringify(synthController.midiBuffer.flattened.tracks[0]))
			chai.assert.deepStrictEqual(synthController.midiBuffer.flattened.tracks[0],expectedTwoRepeats);
			return sleep(12000).then(function () {
				synthController.pause();
			});
		});
	});

	it("drum-intro", function() {
		this.timeout(22000);
		const tune = abcjs.renderAbc("paper", abcThatsAPlenty, {
			add_classes: true,
//			visualTranspose: currentTransposition,
//			responsive: "resize",
			paddingtop: 0,
			paddingbottom: 0,
			paddingright: 0,
			paddingleft: 0,
			format: {
				vocalfont: "Helvetica 14",
			}
		});
		const meter = tune[0].getMeter();
		const synthController = new abcjs.synth.SynthController();
		synthController.load("#midi", self.cursorControl, {
			displayLoop: true,
			displayRestart: true,
			displayPlay: true,
			displayProgress: true,
			displayWarp: true
		});
		synthController.setTune(tune[0], false, {
			// qpm: tempo,
			// midiTranspose: currentTransposition,
			soundFontUrl: "/no-soundfonts/",
			drum: getDrumString(meter),
			drumIntro: 2,
			voicesOff: false,
			chordsOff: false,
		});
		return synthController.play().then(function (response){
			return sleep(20000).then(function () {
				synthController.pause();
			});
		});
	})

	it("two-at-once", function() {
		this.timeout(5000);
		const startTime = Date.now();
		const tune = abcjs.renderAbc("paper", "CDEFGA|", {})
		const tune2 = abcjs.renderAbc("paper2", "EFGABc|", {})
		const midiBuffer = new abcjs.synth.CreateSynth();
		const midiBuffer2 = new abcjs.synth.CreateSynth();

		const promise1 = midiBuffer.init({
			visualObj: tune[0],
			millisecondsPerMeasure: tune[0].millisecondsPerMeasure(),
			options: { soundFontUrl: "/no-soundfonts/" }
		})

		const promise2 = midiBuffer2.init({
			visualObj: tune2[0],
			millisecondsPerMeasure: tune2[0].millisecondsPerMeasure(),
			options: { soundFontUrl: "/no-soundfonts/" }
		})
		console.log("after init started", Date.now()-startTime)
		Promise.allSettled([promise1, promise2]).then(function () {
			console.log("init settled", Date.now()-startTime)
			const promise3 = midiBuffer.prime();
			const promise4 = midiBuffer2.prime();
			console.log("after prime started", Date.now()-startTime)
			Promise.allSettled([promise3, promise4]).then(function () {
				console.log("prime settled", Date.now()-startTime)
				midiBuffer.start();
				midiBuffer2.start();
				console.log("after start", Date.now()-startTime)
			})
		})

	})

	// it("swing", function() {
	// 	this.timeout(22000);
	// 	const tune = abcjs.renderAbc("paper", abcThatsAPlenty, {
	// 		add_classes: true,
	// 	});
	// 	const midiBuffer = new abcjs.synth.CreateSynth();
	// 	return midiBuffer.init({
	// 		visualObj: tune[0],
	// 		millisecondsPerMeasure: tune[0].millisecondsPerMeasure(),
	// 		swing: 0.5
	// 	}).then(function (response) {
	// 		return midiBuffer.prime().then(function () {
	// 			midiBuffer.start();
	// 			return sleep(20000).then(function () {
	// 				console.log("finished")
	// 			});
	// 		})
	// 	})

	// })
})

function getDrumString(meter) {
	let num;
	let den;
	switch (meter.type) {
		case "common_time": num = 4; den = 4; break;
		case "cut_time": num = 2; den = 2; break;
		default:
			num = meter.value[0].num;
			den = meter.value[0].den;
	}
	let drum = "";
	switch (num+"/"+den) {
		case "2/2":
			drum = "dd 76 77 60 30";
			break;
		case "2/4":
			drum = "dd 76 77 60 30";
			break;
		case "3/4":
			drum = "ddd 76 77 77 60 30 30";
			break;
		case "4/4":
			drum = "dddd 76 77 77 77 60 30 30 30";
			break;
		case "5/4":
			drum = "ddddd 76 77 77 76 77 60 30 30 60 30";
			break;
		case "6/8":
			drum = "dd 76 77 60 30";
			break;
		case "9/8":
			drum = "ddd 76 77 77 60 30 30";
			break;
	}
	return drum;
}

function sleep(ms) {
	return new Promise(function (resolve) {
		setTimeout(resolve, ms);
	});
}
