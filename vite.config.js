// Library build: an ES module and a UMD build that sets the global `ABCJS`.
// See "Building" in README.md for the files it writes.
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// One-line banner from package.json metadata. The full license text ships as LICENSE.md.
const banner = `/*! ${pkg.name} v${pkg.version} | ${pkg.license} | ${pkg.homepage}\n` +
	` * A fork of abcjs (https://github.com/paulrosen/abcjs) by Paul Rosen, Gregory Dyke and contributors. */`;

// The UMD global is the module namespace: ABCJS.renderAbc etc., plus ABCJS.default.
const umd = { format: 'umd', name: 'ABCJS', exports: 'named' };

export default defineConfig({
	// Only the library is built; there is no public/ or index.html.
	publicDir: false,
	build: {
		outDir: 'dist',
		sourcemap: true,
		lib: { entry: 'index.js' },
		rolldownOptions: {
			output: [
				{ format: 'es', entryFileNames: 'abcjs-basic.mjs', banner, minify: false },
				{ ...umd, entryFileNames: 'abcjs-basic.js', banner, minify: false },
				// The minifier drops `banner`; `postBanner` is added after minifying.
				{ ...umd, entryFileNames: 'abcjs-basic-min.js', postBanner: banner, minify: true, sourcemap: false },
			],
		},
	},
});
