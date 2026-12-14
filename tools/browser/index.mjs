// Reusable helpers: serve directories statically, launch headless Chromium,
// open a page. Used by tools/run-tests.mjs; meant to be shared by other tools.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.ttf': 'font/ttf',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.mid': 'audio/midi',
	'.abc': 'text/plain; charset=utf-8',
	'.txt': 'text/plain; charset=utf-8',
	'.map': 'application/json',
};

/**
 * Serve directories over HTTP on 127.0.0.1.
 * @param {string | Record<string, string>} mounts A directory served at "/", or a map of
 *   URL prefix -> directory, e.g. {'/clank': '/repo', '/upstream': '/tmp/up'}. The longest
 *   matching prefix wins. Requests cannot escape their directory.
 * @param {{port?: number, host?: string}} [options] port 0 (default) picks a free port.
 * @returns {Promise<{url: string, port: number, close: () => Promise<void>}>} url has no trailing slash.
 */
export async function serveStatic(mounts, { port = 0, host = '127.0.0.1' } = {}) {
	if (typeof mounts === 'string') mounts = { '/': mounts };
	const table = Object.entries(mounts)
		.map(([prefix, dir]) => [prefix.replace(/\/+$/, ''), path.resolve(dir)])
		.sort((a, b) => b[0].length - a[0].length);
	const server = http.createServer((req, res) => {
		let pathname;
		try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { pathname = ''; }
		const hit = table.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + '/'));
		if (!hit) { res.writeHead(404); return res.end(); }
		const file = path.join(hit[1], pathname.slice(hit[0].length));
		const inside = file === hit[1] || file.startsWith(hit[1] + path.sep);
		let stat;
		try { stat = inside ? fs.statSync(file) : null; } catch { stat = null; }
		if (!stat || !stat.isFile()) { res.writeHead(404); return res.end(); }
		res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
		fs.createReadStream(file).pipe(res);
	});
	await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
	const actual = server.address().port;
	return {
		url: `http://${host}:${actual}`,
		port: actual,
		close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(() => resolve()); }),
	};
}

/**
 * Launch headless Chromium (Playwright). Pass launch options through, e.g. {args: [...]}.
 * @returns {Promise<import('playwright').Browser>}
 */
export function launchBrowser(options = {}) {
	return chromium.launch({ headless: true, ...options });
}

/**
 * Serve `mounts`, launch Chromium and open a page. Call `close()` when done.
 * @param {{
 *   mounts: string | Record<string, string>,
 *   path?: string,               URL path (plus query) to open; omit to open about:blank
 *   initScript?: Function | string, added via page.addInitScript before any page script
 *   onLog?: (kind: string, text: string) => void, kind: console-error | console-warning | pageerror | requestfailed
 *   waitUntil?: 'load' | 'domcontentloaded' | 'commit',
 *   port?: number,
 *   launchOptions?: object,
 * }} options
 * @returns {Promise<{page: import('playwright').Page, browser: import('playwright').Browser,
 *   server: {url: string, port: number, close: Function}, baseUrl: string, close: () => Promise<void>}>}
 */
export async function openPage({ mounts, path: urlPath, initScript, onLog, waitUntil = 'load', port, launchOptions } = {}) {
	const server = await serveStatic(mounts, { port });
	let browser;
	try {
		browser = await launchBrowser(launchOptions);
		const page = await browser.newPage();
		if (onLog) {
			page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') onLog('console-' + m.type(), m.text()); });
			page.on('pageerror', e => onLog('pageerror', e.message));
			page.on('requestfailed', r => onLog('requestfailed', r.url()));
			page.on('response', r => { if (r.status() >= 400) onLog('requestfailed', `${r.status()} ${r.url()}`); });
		}
		if (initScript) await page.addInitScript(initScript);
		const close = async () => { await browser.close().catch(() => {}); await server.close(); };
		if (urlPath !== undefined) await page.goto(server.url + '/' + urlPath.replace(/^\/+/, ''), { waitUntil });
		return { page, browser, server, baseUrl: server.url, close };
	} catch (e) {
		await browser?.close().catch(() => {});
		await server.close();
		throw e;
	}
}
