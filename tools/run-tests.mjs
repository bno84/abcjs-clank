#!/usr/bin/env node
// Runs tests/all.html (browser Mocha) in headless Chromium and compares the
// failures with tests/known-failures.txt. See tests/README.md.
/* global window -- in the init script and page callbacks, which run in the browser */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from './browser/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselineFile = path.join(root, 'tests', 'known-failures.txt');
const HEADER = `# Known test failures: pre-existing upstream abcjs failures at the fork point
# (tag clank-fork-point, abcjs 6.7.3). One full test title (suite path + test) per line, sorted.
# The runner only fails on failures that are not listed here. When a listed test
# passes, the runner reports it so it can be removed. Regenerate with:
#   pnpm test --update-baseline
`;

const usage = `Usage: node tools/run-tests.mjs [--grep <pattern>] [--json] [--update-baseline] [--timeout <seconds>] [--page <path>]`;
const args = process.argv.slice(2);
const opts = { grep: '', json: false, update: false, timeout: 300, page: 'tests/all.html' };
for (let i = 0; i < args.length; i++) {
	const a = args[i];
	if (a === '--json') opts.json = true;
	else if (a === '--update-baseline') opts.update = true;
	else if (a === '--grep') opts.grep = args[++i] ?? '';
	else if (a === '--timeout') opts.timeout = Number(args[++i]);
	else if (a === '--page') opts.page = args[++i];
	else if (a === '-h' || a === '--help') { console.log(usage); process.exit(0); }
	else { console.error(`Unknown argument: ${a}\n${usage}`); process.exit(2); }
}

function readBaseline() {
	if (!fs.existsSync(baselineFile)) return [];
	return fs.readFileSync(baselineFile, 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'));
}

// Runs in the page before any script: wrap mocha.run to record every result.
// `window.mocha` is first the <div id="mocha">, so wait for the real function.
function initScript() {
	window.__results = { passes: [], failures: [], pending: [], done: false };
	const timer = setInterval(() => {
		if (typeof window.mocha?.run !== 'function' || window.mocha.__wrapped) return;
		const run = window.mocha.run.bind(window.mocha);
		window.mocha.run = (...a) => {
			const runner = run(...a);
			runner.on('pass', t => window.__results.passes.push(t.fullTitle()));
			runner.on('pending', t => window.__results.pending.push(t.fullTitle()));
			runner.on('fail', (t, err) => window.__results.failures.push({
				title: t.fullTitle(),
				error: String((err && err.message) || err).split('\n')[0].slice(0, 300),
			}));
			runner.on('end', () => { window.__results.done = true; });
			return runner;
		};
		window.mocha.__wrapped = true;
		clearInterval(timer);
	}, 1);
}

const logs = [];
let results, runnerError;
const session = await openPage({
	mounts: root,
	// The library is TypeScript; Vite strips the types as the page loads it.
	vite: true,
	initScript,
	onLog: (kind, text) => logs.push(`${kind}: ${text.slice(0, 300)}`),
});
try {
	const query = opts.grep ? `?grep=${encodeURIComponent(opts.grep)}` : '';
	await session.page.goto(`${session.baseUrl}/${opts.page}${query}`);
	await session.page.waitForFunction(() => window.__results?.done, null, { timeout: opts.timeout * 1000 });
	results = await session.page.evaluate(() => window.__results);
} catch (e) {
	runnerError = e.message.split('\n')[0];
} finally {
	await session.close();
}

const baseline = readBaseline();
const known = new Set(baseline);
const out = {
	passes: results?.passes.length ?? 0,
	failures: results?.failures.length ?? 0,
	pending: results?.pending.length ?? 0,
	grep: opts.grep || null,
	failing: results?.failures ?? [],
	newFailures: results?.failures.filter(f => !known.has(f.title)) ?? [],
	fixedKnownFailures: [],
	duplicateTitles: [],
	runnerError: runnerError ?? null,
};
if (results) {
	const all = [...results.passes, ...results.failures.map(f => f.title)];
	const seen = new Set();
	for (const t of all) { if (seen.has(t) && !out.duplicateTitles.includes(t)) out.duplicateTitles.push(t); seen.add(t); }
	// With --grep only part of the suite ran, so absent baseline entries are not "fixed".
	// A baseline entry is fixed only if the test ran and passed.
	const passed = new Set(results.passes);
	out.fixedKnownFailures = baseline.filter(t => passed.has(t));
}
if (!runnerError && out.passes + out.failures === 0) out.runnerError = 'No tests ran';

if (opts.update) {
	if (out.runnerError || opts.grep) {
		console.error('Refusing to update the baseline: ' + (out.runnerError || 'run was filtered with --grep'));
		process.exit(1);
	}
	const titles = [...new Set(out.failing.map(f => f.title))].sort();
	fs.writeFileSync(baselineFile, HEADER + titles.join('\n') + (titles.length ? '\n' : ''));
	console.log(`Wrote ${titles.length} known failures to ${path.relative(root, baselineFile)}`);
	process.exit(0);
}

const exitCode = out.runnerError || out.newFailures.length ? 1 : 0;
if (opts.json) {
	console.log(JSON.stringify({ ...out, logs, exitCode }, null, 2));
} else {
	if (out.runnerError) console.log(`RUNNER ERROR: ${out.runnerError}`);
	for (const l of logs.slice(0, 10)) console.log(`  ${l}`);
	console.log(`${out.passes} passed, ${out.failures} failed (${out.failures - out.newFailures.length} known, ${out.newFailures.length} new), ${out.pending} pending${opts.grep ? ` [grep: ${opts.grep}]` : ''}`);
	if (out.newFailures.length) {
		console.log(`\nNEW failures (not in tests/known-failures.txt):`);
		for (const f of out.newFailures) console.log(`  - ${f.title}\n      ${f.error}`);
	}
	if (out.fixedKnownFailures.length) {
		console.log(`\nKnown failures that now pass (fixed - remove from baseline, or run --update-baseline):`);
		for (const t of out.fixedKnownFailures) console.log(`  - ${t}`);
	}
	if (out.duplicateTitles.length) {
		console.log(`\nWarning: duplicate test titles (baseline matching is ambiguous):`);
		for (const t of out.duplicateTitles) console.log(`  - ${t}`);
	}
	if (!exitCode) console.log('OK');
}
process.exit(exitCode);
