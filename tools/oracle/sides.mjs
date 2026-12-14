// Resolves an oracle side (the working tree or a git ref) to a source tree and
// bundles that tree's sources (index + src/: TypeScript, ESM JavaScript or CommonJS)
// into one browser script.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild';

// Paths exported from a ref. Anything the index imports must be in here. The
// entry and version are .js in older refs and .ts once the sources are TypeScript.
const EXPORT_PATHS = ['index.js', 'index.ts', 'version.js', 'version.ts', 'src'];
const ENTRIES = ['index.ts', 'index.js'];

function git(root, args, opts = {}) {
	try {
		return execFileSync('git', args, { cwd: root, encoding: opts.encoding ?? 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 30 });
	} catch (e) {
		if (e.code === 'ENOENT') throw new Error('git is not installed or not on PATH', { cause: e });
		throw new Error(`git ${args.join(' ')}: ${String(e.stderr || e.message).trim()}`, { cause: e });
	}
}

/**
 * @param {string} root repository root
 * @param {string} spec 'worktree' or any git ref
 * @returns {{ref: string, sha: string, dirty?: boolean, dir: string}}
 */
export function resolveSide(root, spec) {
	if (spec === 'worktree') {
		const sha = git(root, ['rev-parse', 'HEAD']).trim();
		const dirty = git(root, ['--no-optional-locks', 'status', '--porcelain', '--', ...EXPORT_PATHS]).trim() !== '';
		return { ref: 'worktree', sha, dirty, dir: root };
	}
	let sha = '';
	try { sha = git(root, ['rev-parse', '--verify', '--quiet', `${spec}^{commit}`]).trim(); } catch (e) { if (/not installed/.test(e.message)) throw e; }
	if (!sha) throw new Error(`unknown git ref: ${spec} (use a branch, tag or sha, or 'worktree')`);
	return { ref: spec, sha, dir: exportRef(root, sha, spec) };
}

// git archive the needed paths into .cache/oracle/<sha>/ once; later runs reuse it.
function exportRef(root, sha, spec) {
	const cacheRoot = path.join(root, '.cache', 'oracle');
	const dir = path.join(cacheRoot, sha);
	// A package.json without "type" stops the bundler from applying this repository's
	// "type": "module" to the export, so CommonJS refs stay CommonJS.
	const writeManifest = d => fs.writeFileSync(path.join(d, 'package.json'), '{}\n');
	if (fs.existsSync(path.join(dir, '.complete'))) {
		if (!fs.existsSync(path.join(dir, 'package.json'))) writeManifest(dir);
		return dir;
	}
	const present = git(root, ['ls-tree', '--name-only', sha, '--', ...EXPORT_PATHS]).split('\n').filter(Boolean);
	if (!ENTRIES.some(e => present.includes(e))) throw new Error(`${spec} (${sha.slice(0, 10)}) has no index.js or index.ts; the oracle needs an index and src/`);
	fs.mkdirSync(cacheRoot, { recursive: true });
	const tmp = fs.mkdtempSync(path.join(cacheRoot, `.tmp-${sha.slice(0, 12)}-`));
	try {
		const tar = git(root, ['archive', '--format=tar', sha, '--', ...present], { encoding: 'buffer' });
		execFileSync('tar', ['-x', '-C', tmp], { input: tar });
		writeManifest(tmp);
		fs.writeFileSync(path.join(tmp, '.complete'), sha + '\n');
		fs.rmSync(dir, { recursive: true, force: true });
		fs.renameSync(tmp, dir);
	} catch (e) {
		fs.rmSync(tmp, { recursive: true, force: true });
		throw e;
	}
	return dir;
}

/**
 * Bundle `<dir>/index.ts` (or `index.js`) and everything it imports into one classic
 * script that assigns the library's default export to `window[globalName]`. esbuild
 * strips TypeScript types, and handles both native ESM trees and the older CommonJS
 * ones (where the default is `module.exports`).
 */
export function bundle(dir, globalName = '__oracleAbcjs') {
	const entry = ENTRIES.find(e => fs.existsSync(path.join(dir, e)));
	if (!entry) throw new Error(`${dir} has no index.js or index.ts`);
	const result = esbuild.buildSync({
		stdin: {
			contents: `import abcjs from './${entry}';\nwindow[${JSON.stringify(globalName)}] = abcjs;\n`,
			resolveDir: dir,
			sourcefile: 'oracle-entry.js',
		},
		absWorkingDir: dir,
		bundle: true,
		format: 'iife',
		platform: 'browser',
		target: 'esnext',
		write: false,
		metafile: true,
		logLevel: 'silent',
	});
	return { code: result.outputFiles[0].text, moduleCount: Object.keys(result.metafile.inputs).length };
}
