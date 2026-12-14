// Resolves an oracle side (the working tree or a git ref) to a source tree and
// bundles that tree's CommonJS sources (index.js + src/) into one browser script.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Paths exported from a ref. Anything index.js requires must be in here.
const EXPORT_PATHS = ['index.js', 'version.js', 'src'];

function git(root, args, opts = {}) {
	try {
		return execFileSync('git', args, { cwd: root, encoding: opts.encoding ?? 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 30 });
	} catch (e) {
		if (e.code === 'ENOENT') throw new Error('git is not installed here; rebuild the dev image with `just image`');
		throw new Error(`git ${args.join(' ')}: ${String(e.stderr || e.message).trim()}`);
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
	if (fs.existsSync(path.join(dir, '.complete'))) return dir;
	const present = git(root, ['ls-tree', '--name-only', sha, '--', ...EXPORT_PATHS]).split('\n').filter(Boolean);
	if (!present.includes('index.js')) throw new Error(`${spec} (${sha.slice(0, 10)}) has no index.js; the oracle needs a CommonJS index.js and src/`);
	fs.mkdirSync(cacheRoot, { recursive: true });
	const tmp = fs.mkdtempSync(path.join(cacheRoot, `.tmp-${sha.slice(0, 12)}-`));
	try {
		const tar = git(root, ['archive', '--format=tar', sha, '--', ...present], { encoding: 'buffer' });
		execFileSync('tar', ['-x', '-C', tmp], { input: tar });
		fs.writeFileSync(path.join(tmp, '.complete'), sha + '\n');
		fs.rmSync(dir, { recursive: true, force: true });
		fs.renameSync(tmp, dir);
	} catch (e) {
		fs.rmSync(tmp, { recursive: true, force: true });
		throw e;
	}
	return dir;
}

const REQUIRE_RE = /\brequire\(\s*(['"])([^'"\n]+)\1\s*\)/g;

/**
 * Bundle `<dir>/index.js` and everything it requires (relative paths only) into one
 * classic script that assigns the library's exports to `window[globalName]`.
 * Requires that do not resolve (for example commented-out ones) throw only if executed.
 */
export function bundle(dir, globalName = '__oracleAbcjs') {
	const modules = new Map();
	const resolve = (from, request) => {
		if (!request.startsWith('.')) return null;
		const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), request));
		for (const c of [base, base + '.js', base + '.json', base + '/index.js']) {
			const file = path.join(dir, c);
			if (fs.existsSync(file) && fs.statSync(file).isFile()) return c;
		}
		return null;
	};
	const queue = ['index.js'];
	while (queue.length) {
		const id = queue.shift();
		if (modules.has(id)) continue;
		const source = fs.readFileSync(path.join(dir, id), 'utf8');
		const deps = {};
		if (!id.endsWith('.json')) {
			for (const m of source.matchAll(REQUIRE_RE)) {
				const target = resolve(id, m[2]);
				if (target) { deps[m[2]] = target; queue.push(target); }
			}
		}
		modules.set(id, { source, deps });
	}
	const parts = ['(function () {', 'var defs = {};'];
	for (const [id, { source, deps }] of modules) {
		const body = id.endsWith('.json') ? `module.exports = ${source};` : source;
		parts.push(`defs[${JSON.stringify(id)}] = [function (module, exports, require) {\n${body}\n}, ${JSON.stringify(deps)}];`);
	}
	parts.push(`var cache = {};
function load(id) {
	if (cache[id]) return cache[id].exports;
	var def = defs[id];
	var module = cache[id] = { exports: {} };
	def[0].call(module.exports, module, module.exports, function (request) {
		var target = def[1][request];
		if (!target) throw new Error("oracle bundle: cannot require '" + request + "' from " + id);
		return load(target);
	});
	return module.exports;
}
window[${JSON.stringify(globalName)}] = load("index.js");
})();`);
	return { code: parts.join('\n'), moduleCount: modules.size };
}
