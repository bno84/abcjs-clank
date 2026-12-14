// The oracle's regression corpus: ABC strings extracted from tests/**/*.test.js,
// committed as tests/oracle-corpus/<name>.abc so that runs are comparable across
// commits. Regenerate with `pnpm oracle corpus-update`. Entries whose source file
// no longer exists (such as those from the removed examples/) are kept as they are.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as acorn from 'acorn';

export const CORPUS_DIR = path.join('tests', 'oracle-corpus');

// A tune header (X:) or a key line (K:) at the start of a line, and a few notes' worth of text.
const looksLikeAbc = s => /(^|\n)[ \t]*[XK]:/.test(s) && s.length >= 8;

// The value of an expression built only from string literals and `+`, or null.
function constString(node) {
	if (!node) return null;
	if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
	if (node.type === 'BinaryExpression' && node.operator === '+') {
		const l = constString(node.left), r = constString(node.right);
		return l === null || r === null ? null : l + r;
	}
	if (node.type === 'ParenthesizedExpression') return constString(node.expression);
	return null;
}

function nameOf(parent, node) {
	if (!parent) return null;
	if (parent.type === 'VariableDeclarator' && parent.init === node && parent.id.type === 'Identifier') return parent.id.name;
	if (parent.type === 'AssignmentExpression' && parent.right === node) {
		const l = parent.left;
		if (l.type === 'Identifier') return l.name;
		if (l.type === 'MemberExpression' && !l.computed) return l.property.name;
	}
	if (parent.type === 'Property' && parent.value === node) return parent.key.name ?? String(parent.key.value);
	return null;
}

// Maximal constant-string expressions that look like ABC, with a name and line.
function fromScript(code, lineOffset = 0) {
	const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowReturnOutsideFunction: true, allowHashBang: true });
	const found = [];
	const visit = (node, parent) => {
		if (!node || typeof node.type !== 'string') return;
		const value = constString(node);
		if (value !== null) {
			if (looksLikeAbc(value)) found.push({ value, name: nameOf(parent, node), line: node.loc.start.line + lineOffset });
			return;
		}
		for (const k of Object.keys(node)) {
			if (k === 'loc') continue;
			const c = node[k];
			if (Array.isArray(c)) c.forEach(x => visit(x, node));
			else if (c && typeof c.type === 'string') visit(c, node);
		}
	};
	visit(ast, null);
	return found;
}

function listFiles(root, dir, filter) {
	const out = [];
	const walk = d => {
		for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const rel = path.posix.join(d, e.name);
			if (e.isDirectory()) walk(rel);
			else if (filter(rel)) out.push(rel);
		}
	};
	walk(dir);
	return out;
}

const sha256 = s => createHash('sha256').update(s).digest('hex');

// Committed entries whose source file is gone: [{name, source, abc}].
// Extraction can't reproduce them, so corpus-update keeps them unchanged.
function retainedEntries(root) {
	const index = path.join(root, CORPUS_DIR, 'SOURCES.tsv');
	if (!fs.existsSync(index)) return [];
	const out = [];
	for (const line of fs.readFileSync(index, 'utf8').split('\n')) {
		if (!line || line.startsWith('#')) continue;
		const [name, source] = line.split('\t');
		const file = source.replace(/:\d+$/, '');
		const abcFile = path.join(root, CORPUS_DIR, name + '.abc');
		if (fs.existsSync(path.join(root, file)) || !fs.existsSync(abcFile)) continue;
		out.push({ name, source, abc: fs.readFileSync(abcFile, 'utf8') });
	}
	return out;
}

/**
 * Extract the corpus from the working tree: [{name, source, abc}], deduplicated by content.
 * Committed entries whose source file no longer exists are kept, after the extracted ones.
 */
export function extractCorpus(root) {
	const files = listFiles(root, 'tests', f => f.endsWith('.test.js'));
	const retained = retainedEntries(root);
	const entries = [];
	const byContent = new Set();
	const names = new Set(retained.map(e => e.name));
	for (const file of files) {
		const text = fs.readFileSync(path.join(root, file), 'utf8');
		const found = fromScript(text);
		const stem = file.replace(/^tests\//, '').replace(/\.test\.js$/, '').replace(/\//g, '-');
		for (const f of found) {
			const digest = sha256(f.value);
			if (byContent.has(digest)) continue;
			byContent.add(digest);
			const base = `${stem}--${(f.name || `L${f.line}`).replace(/[^\w.-]+/g, '_')}`;
			let name = base;
			for (let n = 2; names.has(name); n++) name = `${base}-${n}`;
			names.add(name);
			entries.push({ name, source: `${file}:${f.line}`, abc: f.value });
		}
	}
	for (const e of retained) if (!byContent.has(sha256(e.abc))) entries.push(e);
	return entries;
}

/** Rewrite tests/oracle-corpus/ from the extracted entries. */
export function writeCorpus(root, entries) {
	const dir = path.join(root, CORPUS_DIR);
	fs.mkdirSync(dir, { recursive: true });
	for (const f of fs.readdirSync(dir)) if (f.endsWith('.abc')) fs.rmSync(path.join(dir, f));
	for (const e of entries) fs.writeFileSync(path.join(dir, e.name + '.abc'), e.abc);
	const index = entries.map(e => `${e.name}\t${e.source}`).join('\n') + '\n';
	fs.writeFileSync(path.join(dir, 'SOURCES.tsv'), '# name\tsource file:line (regenerate: pnpm oracle corpus-update)\n' + index);
}

/** Load the committed corpus: [{name, abc}] sorted by name. */
export function loadCorpus(root) {
	const dir = path.join(root, CORPUS_DIR);
	if (!fs.existsSync(dir)) throw new Error(`no corpus in ${CORPUS_DIR}; run \`pnpm oracle corpus-update\``);
	return fs.readdirSync(dir).filter(f => f.endsWith('.abc')).sort()
		.map(f => ({ name: f.slice(0, -4), abc: fs.readFileSync(path.join(dir, f), 'utf8') }));
}
