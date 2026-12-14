// Runs in the oracle's browser page, once per side. The side's library is
// window.__oracleAbcjs. window.__oracleCollect(abc, request) renders the input
// and returns each requested channel as plain, deterministic JSON.
(function () {
	'use strict';

	// Fields that point back into render state or the DOM.
	var DROP = { abselem: 1, abcelem: 1, engraver: 1, elemset: 1, svgEl: 1, absEl: 1, elements: 1 };
	// The parse channel leaves warnings to the warnings channel.
	var PARSE_DROP = Object.assign({ warnings: 1, warningObjects: 1 }, DROP);

	function roundTo(n, step) {
		if (!isFinite(n)) return String(n);
		var r = Math.round(n / step) * step;
		// Strip float noise from the multiplication, e.g. 0.30000000000000004.
		r = Number(r.toFixed(Math.max(0, Math.ceil(-Math.log10(step)))));
		return r === 0 ? 0 : r; // no -0
	}

	// JSON-safe copy: sorted keys, rounded numbers, no functions or DOM nodes.
	// An object reached a second time becomes "[ref <path of first visit>]".
	function plain(value, step, drop) {
		var seen = new Map();
		function walk(v, p) {
			if (v === null || v === undefined) return v;
			var t = typeof v;
			if (t === 'number') return roundTo(v, step);
			if (t === 'string' || t === 'boolean') return v;
			if (t === 'function' || t === 'symbol' || t === 'bigint') return undefined;
			if (typeof Node !== 'undefined' && v instanceof Node) return undefined;
			if (v === window) return undefined;
			if (seen.has(v)) return '[ref ' + seen.get(v) + ']';
			seen.set(v, p);
			if (ArrayBuffer.isView(v)) return Array.prototype.slice.call(v);
			if (Array.isArray(v)) return v.map(function (x, i) { var r = walk(x, p + '[' + i + ']'); return r === undefined ? null : r; });
			var out = {};
			Object.keys(v).sort().forEach(function (k) {
				if (drop && drop[k]) return;
				var r = walk(v[k], p + '.' + k);
				if (r !== undefined) out[k] = r;
			});
			return out;
		}
		return walk(value, '$');
	}

	// 53-bit string/byte hash (cyrb53): only used to compare MIDI bytes.
	function hash(bytes) {
		var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
		for (var i = 0; i < bytes.length; i++) {
			h1 = Math.imul(h1 ^ bytes[i], 2654435761);
			h2 = Math.imul(h2 ^ bytes[i], 1597334677);
		}
		h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
		h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
		return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
	}

	function errorOf(e) {
		return { error: String(e && e.message !== undefined ? e.message : e) };
	}

	function roundNumbers(text) {
		return text.replace(/-?\d*\.\d+(?:e-?\d+)?/g, function (m) { return String(roundTo(parseFloat(m), 0.1)); });
	}

	// One line per SVG node: indentation, tag, sorted attributes (ids and
	// id references stripped, numbers rounded to 0.1) and text.
	function svgLines(root, prefix) {
		var lines = [];
		function walk(node, depth, p) {
			if (node.nodeType === 3) {
				var text = node.nodeValue.trim();
				if (text) lines.push({ path: p, text: indent(depth) + '"' + text + '"' });
				return;
			}
			if (node.nodeType !== 1) return;
			var tag = node.tagName.toLowerCase();
			var attrs = [];
			for (var i = 0; i < node.attributes.length; i++) {
				var a = node.attributes[i];
				if (a.name === 'id' || a.name === 'aria-labelledby' || a.name === 'aria-describedby') continue;
				var val = roundNumbers(a.value.replace(/url\(#[^)]*\)/g, 'url(#)'));
				attrs.push(a.name + '="' + val + '"');
			}
			attrs.sort();
			lines.push({ path: p, text: indent(depth) + '<' + tag + (attrs.length ? ' ' + attrs.join(' ') : '') + '>' });
			var counts = {};
			for (var c = node.firstChild; c; c = c.nextSibling) {
				var name = c.nodeType === 1 ? c.tagName.toLowerCase() : '#text';
				counts[name] = (counts[name] || 0) + 1;
				var label = name;
				if (c.nodeType === 1) {
					var dn = c.getAttribute('data-name');
					if (dn) label += '[' + dn + ']';
				}
				walk(c, depth + 1, p + '/' + label + ':' + (counts[name] - 1));
			}
		}
		function indent(n) { return new Array(n + 1).join(' '); }
		var svgs = root.querySelectorAll('svg');
		for (var s = 0; s < svgs.length; s++) walk(svgs[s], 0, prefix + 'svg:' + s);
		return lines;
	}

	function selectablesOf(tune) {
		if (typeof tune.getSelectableArray === 'function') return tune.getSelectableArray();
		return (tune.engraver && tune.engraver.selectables) || [];
	}

	function layoutOf(tunes, divs) {
		var out = {};
		tunes.forEach(function (tune, t) {
			var svgs = divs[t] ? divs[t].querySelectorAll('svg') : [];
			for (var s = 0; s < svgs.length; s++) {
				var box = svgs[s].getAttribute('viewBox');
				out['t' + t + '/svg:' + s] = {
					width: roundTo(parseFloat(svgs[s].getAttribute('width')) || 0, 0.1),
					height: roundTo(parseFloat(svgs[s].getAttribute('height')) || 0, 0.1),
					viewBox: box ? roundNumbers(box) : null,
				};
			}
			var seen = {};
			selectablesOf(tune).forEach(function (sel) {
				var abs = sel.absEl || {};
				var elem = abs.abcelem || {};
				var key = 't' + t + '/' + (elem.el_type || abs.type || '?') + '@' + elem.startChar + '-' + elem.endChar;
				seen[key] = (seen[key] || 0) + 1;
				if (seen[key] > 1) key += '#' + seen[key];
				var b = null;
				try { b = sel.svgEl && sel.svgEl.getBBox(); } catch (e) { b = null; }
				out[key] = b ? { x: roundTo(b.x, 0.1), y: roundTo(b.y, 0.1), w: roundTo(b.width, 0.1), h: roundTo(b.height, 0.1) } : null;
			});
		});
		return out;
	}

	function audioOf(abcjs, tune, options) {
		var out = {};
		try {
			var seq = tune.setUpAudio(options);
			var notes = [], other = [];
			(seq.tracks || []).forEach(function (track, ti) {
				track.forEach(function (ev) {
					var e = plain(ev, 0.0001, DROP);
					e.track = ti;
					(ev.cmd === 'note' ? notes : other).push(e);
				});
			});
			notes.sort(function (a, b) { return a.start - b.start || a.track - b.track || a.pitch - b.pitch; });
			var head = {};
			Object.keys(seq).sort().forEach(function (k) { if (k !== 'tracks') head[k] = plain(seq[k], 0.0001, DROP); });
			out.sequence = { info: head, trackCount: (seq.tracks || []).length, notes: notes, other: other };
		} catch (e) { out.sequence = errorOf(e); }
		try {
			var midiOptions = {};
			for (var k in options) midiOptions[k] = options[k];
			midiOptions.midiOutputType = 'binary';
			var bytes = abcjs.synth.getMidiFile(tune, midiOptions);
			out.midi = { bytes: bytes.length, hash: hash(bytes) };
		} catch (e) { out.midi = errorOf(e); }
		return out;
	}

	function timingOf(abcjs, tune) {
		var tc = new abcjs.TimingCallbacks(tune, {});
		return plain(tc.noteTimings || [], 0.001, DROP);
	}

	function makeDivs(stage, n, prefix) {
		var divs = [];
		for (var i = 0; i < Math.max(n, 1); i++) {
			var d = document.createElement('div');
			d.className = 'oracle-tune';
			d.id = prefix + i;
			stage.appendChild(d);
			divs.push(d);
		}
		return divs;
	}

	window.__oracleCollect = function (abc, request) {
		var abcjs = window.__oracleAbcjs;
		var options = request.options || {};
		var want = {};
		request.channels.forEach(function (c) { want[c] = true; });
		var result = {};
		function channel(name, fn) {
			if (!want[name]) return;
			try { result[name] = fn(); } catch (e) { result[name] = errorOf(e); }
		}

		var stage = document.getElementById('stage');
		stage.innerHTML = '';
		var tuneCount = 1;
		try { tuneCount = abcjs.numberOfTunes(abc); } catch (e) { /* render reports it */ }

		var parsed = null;
		if (want.parse || want.warnings) {
			// What parseOnly did: parse every tune without rendering. Both sides have renderEngine.
			var outputs = [];
			for (var t = 0; t < tuneCount; t++) outputs.push(1);
			try { parsed = abcjs.renderEngine(function () {}, outputs, abc, options); } catch (e) { parsed = errorOf(e); }
		}
		channel('parse', function () {
			if (parsed.error !== undefined) return parsed;
			return plain(parsed, 0.000001, PARSE_DROP);
		});
		channel('warnings', function () {
			if (parsed.error !== undefined) return parsed;
			return parsed.map(function (t) { return t.warnings || []; });
		});

		var rendered = null;
		var divs = makeDivs(stage, tuneCount, 'paper');
		if (want.layout || want.svg || want.audio || want.timing) {
			try { rendered = abcjs.renderAbc(divs, abc, options); } catch (e) { rendered = errorOf(e); }
		}
		function needRender() { if (rendered.error !== undefined) throw new Error('renderAbc: ' + rendered.error); }
		channel('layout', function () { needRender(); return layoutOf(rendered, divs); });
		channel('svg', function () {
			needRender();
			var lines = [];
			divs.forEach(function (d, i) { lines = lines.concat(svgLines(d, 't' + i + '/')); });
			return lines;
		});
		channel('audio', function () {
			needRender();
			return rendered.map(function (t) { return audioOf(abcjs, t, options); });
		});
		channel('timing', function () {
			needRender();
			return rendered.map(function (t) { try { return timingOf(abcjs, t); } catch (e) { return errorOf(e); } });
		});
		channel('transpose', function () {
			if (request.transpose === null || request.transpose === undefined) return null;
			// strTranspose works from the untransposed tune, so render that offscreen.
			var plainOptions = {};
			for (var k in options) if (k !== 'visualTranspose') plainOptions[k] = options[k];
			var scratch = makeDivs(document.getElementById('scratch'), tuneCount, 'scratch');
			try {
				var tunes = abcjs.renderAbc(scratch, abc, plainOptions);
				return abcjs.strTranspose(abc, tunes, request.transpose);
			} finally {
				document.getElementById('scratch').innerHTML = '';
			}
		});
		return result;
	};
})();
