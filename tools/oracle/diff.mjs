// Compares one channel's normalized output from side A and side B.
// Every compare returns {same, diffCount, diffs: [{path, a, b}]} with at most maxDiffs entries.

export const MISSING = '(missing)';
const MAX_VALUE = 160;

/** Shorten a value for the report: long strings and big objects become truncated strings. */
export function brief(v) {
	if (v === undefined) return MISSING;
	const s = typeof v === 'string' ? v : JSON.stringify(v);
	if (s.length <= MAX_VALUE) return v;
	return s.slice(0, MAX_VALUE) + `…(+${s.length - MAX_VALUE} chars)`;
}

function isObj(v) { return v !== null && typeof v === 'object'; }

function key(p, k) {
	if (typeof k === 'number') return `${p}[${k}]`;
	return /^[A-Za-z_$][\w$]*$/.test(k) ? (p ? `${p}.${k}` : k) : `${p}[${JSON.stringify(k)}]`;
}

/** Structural diff of two JSON values, index-aligned for arrays. */
export function deepDiff(a, b, maxDiffs) {
	const diffs = [];
	let count = 0;
	const add = (path, x, y) => { count++; if (diffs.length < maxDiffs) diffs.push({ path: path || '$', a: brief(x), b: brief(y) }); };
	const walk = (x, y, p) => {
		if (x === y) return;
		if (Array.isArray(x) && Array.isArray(y)) {
			if (x.length !== y.length) add(key(p, 'length'), x.length, y.length);
			for (let i = 0; i < Math.min(x.length, y.length); i++) walk(x[i], y[i], key(p, i));
			return;
		}
		if (isObj(x) && isObj(y) && !Array.isArray(x) && !Array.isArray(y)) {
			const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();
			for (const k of keys) {
				if (!(k in y)) add(key(p, k), x[k], undefined);
				else if (!(k in x)) add(key(p, k), undefined, y[k]);
				else walk(x[k], y[k], key(p, k));
			}
			return;
		}
		add(p, x, y);
	};
	walk(a, b, '');
	return { same: count === 0, diffCount: count, diffs };
}

/**
 * Myers line diff. Returns edit hunks [{aStart, aEnd, bStart, bEnd}] (half-open),
 * or null when the edit distance exceeds maxD.
 */
export function lineHunks(a, b, maxD = 2000) {
	let pre = 0;
	while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
	let suf = 0;
	while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
	const A = a.slice(pre, a.length - suf), B = b.slice(pre, b.length - suf);
	const N = A.length, M = B.length;
	if (N === 0 && M === 0) return [];
	const max = Math.min(N + M, maxD);
	const off = max + 1;
	let v = new Int32Array(2 * max + 3);
	const trace = [];
	let found = -1;
	for (let d = 0; d <= max && found < 0; d++) {
		trace.push(v.slice());
		for (let k = -d; k <= d; k += 2) {
			let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
			let y = x - k;
			while (x < N && y < M && A[x] === B[y]) { x++; y++; }
			v[off + k] = x;
			if (x >= N && y >= M) { found = d; break; }
		}
	}
	if (found < 0) return null;
	// Backtrack into single-line edits, then merge adjacent edits into hunks.
	const edits = [];
	let x = N, y = M;
	for (let d = found; d > 0; d--) {
		const pv = trace[d];
		const k = x - y;
		const prevK = (k === -d || (k !== d && pv[off + k - 1] < pv[off + k + 1])) ? k + 1 : k - 1;
		const px = pv[off + prevK], py = px - prevK;
		while (x > px && y > py) { x--; y--; }
		if (x === px) edits.push({ a: x, b: py, ins: true }); else edits.push({ a: px, b: y, ins: false });
		x = px; y = py;
	}
	edits.reverse();
	const hunks = [];
	for (const e of edits) {
		const h = hunks[hunks.length - 1];
		const aPos = e.a + pre, bPos = e.b + pre;
		if (h && h.aEnd === aPos && h.bEnd === bPos) {
			if (e.ins) h.bEnd++; else h.aEnd++;
		} else {
			hunks.push({ aStart: aPos, aEnd: aPos + (e.ins ? 0 : 1), bStart: bPos, bEnd: bPos + (e.ins ? 1 : 0) });
		}
	}
	return hunks;
}

/**
 * Diff two lists of lines ({path, text} or strings). Each hunk counts as one diff and
 * pairs removed and added lines; the path is the first changed line's location.
 */
export function linesDiff(a, b, maxDiffs, label = 'line') {
	const text = l => typeof l === 'string' ? l : l.text;
	const where = (l, i) => typeof l === 'string' ? `${label} ${i + 1}` : `${l.path} (${label} ${i + 1})`;
	const at = a.map(text), bt = b.map(text);
	const hunks = lineHunks(at, bt);
	if (hunks === null) {
		return { same: false, diffCount: null, lines: [a.length, b.length], diffs: [{ path: '$', a: `${a.length} lines`, b: `${b.length} lines; too different to diff line by line` }] };
	}
	const diffs = hunks.slice(0, maxDiffs).map(h => {
		const loc = h.aEnd > h.aStart ? where(a[h.aStart], h.aStart) : where(b[h.bStart], h.bStart);
		const side = (lines, s, e) => e === s ? MISSING : brief(lines.slice(s, Math.min(e, s + 4)).map(l => text(l).trim()).join('\n') + (e - s > 4 ? `\n…(+${e - s - 4} lines)` : ''));
		return { path: loc, a: side(a, h.aStart, h.aEnd), b: side(b, h.bStart, h.bEnd) };
	});
	return { same: hunks.length === 0, diffCount: hunks.length, lines: [a.length, b.length], diffs };
}

/** Compare one channel. Errors on either side are values like any other. */
export function compareChannel(name, a, b, maxDiffs) {
	const isErr = v => isObj(v) && !Array.isArray(v) && Object.keys(v).length === 1 && 'error' in v;
	if (isErr(a) || isErr(b)) return deepDiff(a, b, maxDiffs);
	if (name === 'svg') return linesDiff(a, b, maxDiffs, 'svg line');
	if (name === 'transpose' && typeof a === 'string' && typeof b === 'string') return linesDiff(a.split('\n'), b.split('\n'), maxDiffs);
	return deepDiff(a, b, maxDiffs);
}
