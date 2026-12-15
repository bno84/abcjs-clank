# Changelog

All notable changes to abcjs-clank are listed here.

abcjs-clank forked from abcjs 6.7.3 (commit `dfdc2234`, tag `clank-fork-point`).
For changes before the fork, see upstream's
[RELEASE.md at 6.7.3](https://github.com/paulrosen/abcjs/blob/v6.7.3/RELEASE.md).

## Unreleased

### Fixed

- Multi-measure rests such as `Z4` now keep barlines and line breaks aligned across staves.

### Added

- ESLint (`pnpm lint`) with the recommended rules of ESLint and typescript-eslint, and a strict TypeScript check (`pnpm typecheck`). CI runs both. The code was cleaned up to pass without changing behaviour.

### Changed

- The library is now TypeScript: `index.ts`, `version.ts` and everything under `src/` (including the API, tablature and synth modules). Behaviour is unchanged; bugs found on the way are in `UPSTREAM-BUGS.md`.
- **BREAKING:** the TypeScript sources replace `types/index.d.ts`. The package ships `index.ts` and `src/` as its types (`exports["."]`, `main`, `module` and `types` point at `index.ts`), and the hand-written declarations are gone.
  The public types are stricter: upstream's `any` is replaced by precise types, and the tune model, render and parse options, tablature options, timing callbacks and synth classes are exported by name. Code that relied on the loose types can fail to type check.
  Consumers need a bundler or a TypeScript setup that reads `.ts` files: Node does not strip types from files inside `node_modules`.
  `getMidiFile` with ABC text returns an array with one file for each tune, as it always did at runtime; the old types said a single file.
- **BREAKING:** the package is native ESM (`"type": "module"`): `index.js`, `version.js` and `src/` use `import`/`export`.
  `require('@bno84/abcjs-clank')` no longer works. Use `import abcjs from '@bno84/abcjs-clank'`; the default export is the same `abcjs` object as before.
  Its top-level members are also named exports, for example `import { renderAbc, synth } from '@bno84/abcjs-clank'`.
- **BREAKING:** no `dist/` bundles. The package ships only its ESM source (`index.js` and `src/`) until a TypeScript step needs a build.
  Import it with a bundler or an ESM-aware runtime. The UMD global `ABCJS`, `abcjs-basic.mjs`, `abcjs-basic.js` and `abcjs-basic-min.js` are gone, and so is the `dist/*` export.
- `package.json` has `exports` for the package root, `abcjs-audio.css` and `package.json`, and a `files` list instead of `.npmignore`.
- The tests load `index.js` as a native module instead of through `@tarp/require`, and the oracle bundles each side with esbuild, so it compares ESM and CommonJS versions alike.
- `types/index.d.ts`: `startTie` on a note's pitches is a `TieProperties`, as elsewhere, instead of `{}`. `TimingEvent` is a type alias of `NoteTimingEvent` instead of an empty interface extending it.

### Removed

- The devDependencies `webpack`, `webpack-cli`, `babel-loader`, `@babel/core`, `@babel/preset-env`, `terser-webpack-plugin` and `@tarp/require`, with `webpack.config.js` and `.babelrc`, and `vite` with `vite.config.js` and the `build` and `prepack` scripts.

## 0.1.0 (2026-12-14)

The first version of the fork: upstream 6.7.3, stripped down, with new test tooling.

### Added

- A headless browser test runner (`pnpm test`) with a known-failure baseline in `tests/known-failures.txt`, and GitHub Actions CI.
- An oracle (`pnpm oracle`, `pnpm corpus`) that renders ABC with two versions of the library, such as the working tree and the fork point, and reports per channel what differs, with a regression corpus in `tests/oracle-corpus/`.
- The timing, svg-per-line and synth tests, which only the removed manual pages loaded, now run in the suite.

### Changed

- The project uses pnpm (`packageManager` in `package.json`) instead of npm. `package-lock.json` is replaced by `pnpm-lock.yaml`, and the build scripts call webpack directly. Node 24 is declared in `devEngines.runtime`, so pnpm installs it, and CI uses `pnpm/setup`.
- The package is renamed to `@bno84/abcjs-clank`, and the version restarts at 0.1.0.
- `abcjs.signature` now starts with `abcjs-clank` instead of `abcjs-basic`.
- bno84 is the package `author`. Paul Rosen and Gregory Dyke are listed first among the `contributors` as the original authors of abcjs.
- `index.js` no longer has a license header comment, and the unused `license.js` is gone. The build banner is a short notice from `package.json` metadata, and no `.LICENSE` file is extracted. The full license ships as `LICENSE.md`.
- `dist/` is no longer committed. Run `pnpm build` to create it.
- The README, license and changelog describe the fork and credit the original authors.

### Removed

- **BREAKING:** the deprecated animation API, `abcjs.startAnimation`, `abcjs.pauseAnimation` and `abcjs.stopAnimation` (`src/api/abc_animation.js`).
  Use `TimingCallbacks` instead.
- **BREAKING:** `parseOnly`, deprecated upstream.
  Use `renderAbc("*", abc)` for the first tune, or pass one `"*"` per tune to get them all, for example `renderAbc(Array(numberOfTunes(abc)).fill("*"), abc)`.
- **BREAKING:** the interactive editor, `abcjs.Editor` and `abcjs.EditArea` (`src/edit/`), with their types.
- **BREAKING:** the `abcjs.test` export, which exposed the internal `Parse` and `EngraverController`.
- The demo pages in `examples/` and the manual test pages in `tests/` other than `tests/all.html`.
  Their ABC stays in the oracle corpus, which `pnpm oracle corpus-update` no longer prunes.
- Dead code: the unreachable `src/write/draw/` helpers `horizontal-line.js`, `print-vertical-line.js` and `tab-line.js`,
  the outdated `src/write/README.md`, and unused internal constants, methods and variables (for example `spacing.INDENT`).
- The Greasemonkey plugin build (`plugin.js`, `src/plugin/`, `dist/abcjs-plugin-min.js`) and its examples.
- The `docs/` redirect stubs, VuePress leftovers, docs submodule and deploy script.
  The documentation now lives at <https://codeberg.org/abcjs/abcjs-docs>.
- The Docker scaffolding and upstream's release helper script.
- The font generator tools.
- Upstream's browser-opening `test` script, and the `test-server` and `build:analyze` scripts, with their
  devDependencies `concurrently`, `http-server`, `opener` and `webpack-bundle-analyzer`.
- Upstream's funding, code of conduct, contributing and security files,
  which pointed to upstream's own contacts and processes.
