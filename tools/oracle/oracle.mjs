#!/usr/bin/env node
// The oracle: render ABC with two versions of the library (side A and side B) in
// headless Chromium and report, per channel, exactly what differs.
// See tools/oracle/README.md.
/* global window, document -- in page.evaluate callbacks, which run in the browser */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../browser/index.mjs';
import { resolveSide, bundle } from './sides.mjs';
import { compareChannel } from './diff.mjs';
import { extractCorpus, writeCorpus, loadCorpus, CORPUS_DIR } from './corpus.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const CHANNELS = ['parse', 'warnings', 'layout', 'svg', 'audio', 'timing', 'transpose'];

const usage = `Usage:
  oracle [options] [--abc TEXT | FILE... | -]   compare one or more inputs
  oracle corpus [options] [--filter TEXT]       compare every entry in ${CORPUS_DIR}/
  oracle corpus-update                          regenerate ${CORPUS_DIR}/ from tests/

Options:
  --a REF|worktree     side A (default: worktree)
  --b REF|worktree     side B (default: clank-fork-point)
  --abc TEXT           inline ABC; a literal \\n becomes a newline when TEXT has no real newline
  --options JSON       passed to renderAbc, renderEngine, setUpAudio and getMidiFile
  --transpose N        also compare abcjs.strTranspose output for N semitones
                       (defaults to options.visualTranspose when that is set)
  --channels LIST      comma-separated subset of: ${CHANNELS.join(',')}
  --max-diffs N        diffs listed per channel (default 10, or 3 with several inputs)
  --max-entries N      differing inputs listed in full (default 20)
  --filter TEXT        corpus: only entries whose name contains TEXT
  --png DIR            write side-by-side screenshots (all inputs, or only differing ones with several)
  --dump DIR           write each side's full normalized channel data as <name>.a.json and <name>.b.json
                       (all inputs, or only differing ones with several)
  --text               human-readable summary instead of JSON
  --pretty             indented JSON
Exit codes: 0 all same, 1 something differs, 2 error.`;

function fail(message) {
	console.error(`oracle: ${message}`);
	process.exit(2);
}

function parseArgs(argv) {
	const o = { a: 'worktree', b: 'clank-fork-point', inputs: [], abc: null, options: {}, transpose: null, channels: null, maxDiffs: null, maxEntries: 20, filter: null, png: null, dump: null, text: false, pretty: false, command: 'compare' };
	let i = 0;
	if (argv[0] === 'corpus' || argv[0] === 'corpus-update') { o.command = argv[0]; i = 1; }
	const next = name => { if (i + 1 >= argv.length) fail(`${name} needs a value`); return argv[++i]; };
	const int = (name, v) => { const n = Number(v); if (!Number.isInteger(n)) fail(`${name} expects an integer, got ${v}`); return n; };
	for (; i < argv.length; i++) {
		const a = argv[i];
		switch (a) {
			case '--a': o.a = next(a); break;
			case '--b': o.b = next(a); break;
			case '--abc': o.abc = next(a); break;
			case '--options':
				try { o.options = JSON.parse(next(a)); } catch (e) { fail(`--options is not valid JSON: ${e.message}`); }
				if (!o.options || typeof o.options !== 'object' || Array.isArray(o.options)) fail('--options must be a JSON object');
				break;
			case '--transpose': o.transpose = int(a, next(a)); break;
			case '--channels':
				o.channels = next(a).split(',').map(s => s.trim()).filter(Boolean);
				for (const c of o.channels) if (!CHANNELS.includes(c)) fail(`unknown channel ${c}; channels: ${CHANNELS.join(',')}`);
				break;
			case '--max-diffs': o.maxDiffs = int(a, next(a)); break;
			case '--max-entries': o.maxEntries = int(a, next(a)); break;
			case '--filter': o.filter = next(a); break;
			case '--png': o.png = next(a); break;
			case '--dump': o.dump = next(a); break;
			case '--text': o.text = true; break;
			case '--pretty': o.pretty = true; break;
			case '-h': case '--help': console.log(usage); process.exit(0); break;
			default:
				if (a.startsWith('--')) fail(`unknown option ${a}\n${usage}`);
				o.inputs.push(a);
		}
	}
	return o;
}

function readInputs(o) {
	if (o.command === 'corpus') {
		if (o.abc !== null || o.inputs.length) fail('corpus mode takes no inputs; use --filter');
		const all = loadCorpus(root);
		const entries = o.filter ? all.filter(e => e.name.includes(o.filter)) : all;
		if (!entries.length) fail(`no corpus entries match ${o.filter}`);
		return entries;
	}
	const entries = [];
	if (o.abc !== null) entries.push({ name: 'inline', abc: o.abc.includes('\n') ? o.abc : o.abc.replace(/\\n/g, '\n') });
	for (const f of o.inputs) {
		if (f === '-') entries.push({ name: 'stdin', abc: fs.readFileSync(0, 'utf8') });
		else {
			try { entries.push({ name: path.basename(f).replace(/\.abc$/, ''), abc: fs.readFileSync(f, 'utf8') }); }
			catch (e) { fail(`cannot read ${f}: ${e.code || e.message}`); }
		}
	}
	if (!entries.length) fail(`no input\n${usage}`);
	return entries;
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; background: #fff; }
#stage { display: inline-block; width: 1000px; padding: 8px; }
#scratch { position: absolute; left: -20000px; top: 0; width: 1000px; }
</style></head><body><div id="stage"></div><div id="scratch"></div></body></html>`;

async function openSide(browser, side, label) {
	const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	await page.setContent(PAGE);
	await page.addScriptTag({ path: path.join(here, 'collect.js') });
	const { code } = bundle(side.dir);
	await page.addScriptTag({ content: code + `\n//# sourceURL=oracle-${label}.js` });
	const ok = await page.evaluate(() => !!(window.__oracleAbcjs && window.__oracleAbcjs.renderAbc));
	if (!ok) throw new Error(`side ${label} (${side.ref}) did not load: ${errors[0] || 'no renderAbc export'}`);
	return page;
}

function sideInfo(s) {
	const info = { ref: s.ref, sha: s.sha };
	if (s.dirty !== undefined) info.dirty = s.dirty;
	return info;
}

async function screenshot(browser, pages, entry, request, o, labels) {
	const shots = [];
	for (const page of pages) {
		await page.evaluate(({ abc, request }) => window.__oracleCollect(abc, request), { abc: entry.abc, request: { ...request, channels: ['svg'] } });
		// Crop to the rendered music rather than the whole 1000px stage.
		const clip = await page.evaluate(() => {
			const s = document.getElementById('stage').getBoundingClientRect();
			let right = 0;
			document.querySelectorAll('#stage svg').forEach(e => { right = Math.max(right, e.getBoundingClientRect().right); });
			return { x: s.x, y: s.y, width: Math.min(s.width, Math.max(right - s.x + 8, 100)), height: Math.max(s.height, 20) };
		});
		shots.push((await page.screenshot({ clip, fullPage: true })).toString('base64'));
	}
	const page = await browser.newPage();
	try {
		const fig = (label, b64) => `<figure style="margin:0"><figcaption style="font:14px sans-serif;padding:4px">${label}</figcaption><img src="data:image/png;base64,${b64}" style="border:1px solid #ccc"></figure>`;
		await page.setContent(`<body style="margin:0;background:#fff"><div id="pair" style="display:inline-flex;gap:12px;padding:8px">${fig(labels[0], shots[0])}${fig(labels[1], shots[1])}</div></body>`);
		await page.waitForFunction(() => [...document.images].every(i => i.complete));
		fs.mkdirSync(o.png, { recursive: true });
		const file = path.join(o.png, entry.name.replace(/[^\w.-]+/g, '_') + '.png');
		await page.locator('#pair').screenshot({ path: file });
		return path.relative(root, path.resolve(file));
	} finally {
		await page.close();
	}
}

function dump(dir, entry, ra, rb) {
	fs.mkdirSync(dir, { recursive: true });
	const base = path.join(dir, entry.name.replace(/[^\w.-]+/g, '_'));
	fs.writeFileSync(base + '.a.json', JSON.stringify(ra, null, 1));
	fs.writeFileSync(base + '.b.json', JSON.stringify(rb, null, 1));
	return path.relative(root, path.resolve(base)) + '.{a,b}.json';
}

function escapeHtml(s) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

async function compare(o) {
	const started = Date.now();
	const entries = readInputs(o);
	const many = entries.length > 1 || o.command === 'corpus';
	const maxDiffs = o.maxDiffs ?? (many ? 3 : 10);
	const transpose = o.transpose ?? (typeof o.options.visualTranspose === 'number' && o.options.visualTranspose ? o.options.visualTranspose : null);
	let channels = o.channels ?? CHANNELS.filter(c => c !== 'transpose' || transpose !== null);
	if (channels.includes('transpose') && transpose === null) fail('the transpose channel needs --transpose N or options.visualTranspose');
	const request = { options: o.options, channels, transpose };

	let sides;
	try { sides = [resolveSide(root, o.a), resolveSide(root, o.b)]; } catch (e) { fail(e.message); }
	const labels = [`A: ${sides[0].ref}${sides[0].dirty ? ' (dirty)' : ''}`, `B: ${sides[1].ref}`];

	const browser = await launchBrowser();
	const results = [];
	try {
		const pages = await Promise.all(sides.map((s, i) => openSide(browser, s, 'ab'[i])));
		for (const entry of entries) {
			const [ra, rb] = await Promise.all(pages.map(p => p.evaluate(({ abc, request }) => window.__oracleCollect(abc, request), { abc: entry.abc, request })));
			const chans = {};
			for (const c of channels) {
				chans[c] = compareChannel(c, ra[c], rb[c], maxDiffs);
				const err = [ra[c], rb[c]].map(v => v && !Array.isArray(v) && typeof v === 'object' && Object.keys(v).length === 1 ? v.error : undefined);
				if (chans[c].same && err[0] !== undefined) chans[c].error = err[0];
			}
			const r = { entry, same: Object.values(chans).every(c => c.same), channels: chans };
			if (o.dump && !(many && r.same)) r.dump = dump(o.dump, entry, ra, rb);
			results.push(r);
		}
		if (o.png) {
			for (const r of results) {
				if (many && r.same) continue;
				r.png = await screenshot(browser, pages, r.entry, request, o, labels.map(escapeHtml));
			}
		}
	} finally {
		await browser.close();
	}

	// A channel that failed the same way on both sides is "same", but keeps its error visible.
	const compact = chans => Object.fromEntries(Object.entries(chans).map(([k, v]) => [k, v.same ? (v.error !== undefined ? { same: true, error: v.error } : { same: true }) : v]));
	const out = { same: results.every(r => r.same), a: sideInfo(sides[0]), b: sideInfo(sides[1]) };
	if (Object.keys(o.options).length) out.options = o.options;
	if (transpose !== null) out.transpose = transpose;
	if (!many) {
		const r = results[0];
		out.input = { name: r.entry.name, chars: r.entry.abc.length };
		out.channels = compact(r.channels);
		if (r.png) out.png = r.png;
		if (r.dump) out.dump = r.dump;
	} else {
		const differing = results.filter(r => !r.same);
		out.totals = { entries: results.length, same: results.length - differing.length, differ: differing.length };
		out.channels = Object.fromEntries(channels.map(c => {
			const v = { differ: results.filter(r => !r.channels[c].same).length };
			const failed = results.filter(r => r.channels[c].error !== undefined).map(r => r.entry.name);
			if (failed.length) v.failedOnBoth = failed.slice(0, o.maxEntries);
			return [c, v];
		}));
		out.differing = differing.slice(0, o.maxEntries).map(r => {
			const d = { name: r.entry.name, channels: compact(Object.fromEntries(Object.entries(r.channels).filter(([, v]) => !v.same))) };
			if (r.png) d.png = r.png;
			if (r.dump) d.dump = r.dump;
			return d;
		});
		if (differing.length > o.maxEntries) out.moreDiffering = differing.slice(o.maxEntries).map(r => r.entry.name);
	}
	out.elapsedMs = Date.now() - started;

	if (o.text) console.log(textReport(out, many));
	else console.log(JSON.stringify(out, null, o.pretty ? 2 : 0));
	return out.same ? 0 : 1;
}

function textReport(out, many) {
	const side = s => `${s.ref} ${s.sha.slice(0, 10)}${s.dirty ? ' +uncommitted' : ''}`;
	const lines = [`A: ${side(out.a)}`, `B: ${side(out.b)}`];
	const channelLines = (chans, indent) => {
		for (const [name, c] of Object.entries(chans)) {
			if (c.same) { lines.push(`${indent}${name}: same${c.error !== undefined ? ` (both failed: ${c.error})` : ''}`); continue; }
			lines.push(`${indent}${name}: DIFFERS (${c.diffCount ?? 'many'} diff${c.diffCount === 1 ? '' : 's'})`);
			for (const d of c.diffs) {
				const v = x => (typeof x === 'string' ? x : JSON.stringify(x)).replace(/\n/g, ' ⏎ ');
				lines.push(`${indent}  ${d.path}`, `${indent}    a: ${v(d.a)}`, `${indent}    b: ${v(d.b)}`);
			}
			if (c.diffCount > c.diffs.length) lines.push(`${indent}  … ${c.diffCount - c.diffs.length} more`);
		}
	};
	if (!many) {
		lines.push(`input: ${out.input.name} (${out.input.chars} chars)`);
		channelLines(out.channels, '  ');
		if (out.png) lines.push(`png: ${out.png}`);
	} else {
		lines.push(`${out.totals.entries} entries: ${out.totals.same} same, ${out.totals.differ} differ`);
		lines.push('differing per channel: ' + Object.entries(out.channels).map(([k, v]) => `${k} ${v.differ}`).join(', '));
		for (const [k, v] of Object.entries(out.channels)) if (v.failedOnBoth) lines.push(`${k} failed on both sides for: ${v.failedOnBoth.join(', ')}`);
		for (const d of out.differing) {
			lines.push(`- ${d.name}${d.png ? ` (png: ${d.png})` : ''}`);
			channelLines(d.channels, '    ');
		}
		if (out.moreDiffering) lines.push(`… and ${out.moreDiffering.length} more: ${out.moreDiffering.join(', ')}`);
	}
	lines.push(`${out.same ? 'SAME' : 'DIFFERENT'} (${(out.elapsedMs / 1000).toFixed(1)} s)`);
	return lines.join('\n');
}

const o = parseArgs(process.argv.slice(2));
if (o.command === 'corpus-update') {
	const entries = extractCorpus(root);
	writeCorpus(root, entries);
	console.log(JSON.stringify({ entries: entries.length, dir: CORPUS_DIR }));
	process.exit(0);
}
try {
	process.exit(await compare(o));
} catch (e) {
	fail(e.stack || e.message);
}
