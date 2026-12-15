# Changelog

All notable changes to abcjs-clank are listed here.

abcjs-clank forked from abcjs 6.7.3 (commit `dfdc2234`, tag `clank-fork-point`).
For changes before the fork, see upstream's
[RELEASE.md at 6.7.3](https://github.com/paulrosen/abcjs/blob/v6.7.3/RELEASE.md).

## 0.3.0 (2026-12-15)

No default soundfont, a pluggable note source, and a note cache per soundfont.

### Changed

- **BREAKING:** the synth no longer has a default soundfont. `CreateSynth.init` rejects with `{ status: "NoSoundFont", message }` unless `options.soundFontUrl` is given, so the library never fetches from `paulrosen.github.io` by itself.
  The volume multiplier now defaults to 1.0 and `programOffsets` to none for every URL.
  To get upstream's behaviour back, pass the URL of the font and:
  - FluidR3_GM or MusyngKite: `soundFontVolumeMultiplier: 3.0`.
  - The abcjs font: `soundFontVolumeMultiplier: 0.4` and `programOffsets: synth.abcjsSoundFontProgramOffsets` (new).
- Notes are loaded with `fetch` instead of `XMLHttpRequest`, and a note that failed to load is tried again on the next request instead of staying failed.
- The DOM is built with DOM APIs instead of `innerHTML` (no markup is parsed any more). The resulting elements are the same.

### Fixed

- Changing `soundFontUrl` loads that soundfont's notes instead of playing the previous font's cached ones (upstream [#906](https://github.com/paulrosen/abcjs/issues/906)).

### Added

- `NoteSource` and `options.noteSource`: where the synth gets each note's sound from, as an alternative to `soundFontUrl`. `synth.urlNoteSource(baseUrl)` (also a named export) is the built-in one for the mp3 layout, and `soundFontUrl` uses it, one source per URL. `clearSoundFontCache(url?)` drops the loaded notes.
- `"sideEffects": false` in `package.json`, so bundlers can drop unused parts such as the synth.

- `synth.abcjsSoundFontProgramOffsets`: the instrument offsets of upstream's "abcjs" soundfont.

## 0.2.0 (2026-12-15)

The library is now strict TypeScript, shipped as source.

### Fixed

These bugs also exist upstream; see `UPSTREAM-BUGS.md`.

- Multi-measure rests such as `Z4` now keep barlines and line breaks aligned across staves.
- `sprintf` formats with a width, such as `%5d`, no longer throw (`str_repeat` was missing).
- A key the key table does not know, such as `HP` or `Fb`, keeps its accidentals with a `perc` or `none` clef.
- Transposing into Db, Eb or Ab locrian, or Db or Ab phrygian, spells the key with sharps instead of needing double flats.
- Transposed notes with accidentals, such as `^^F`, get a `name` that matches their pitch.
- `middle=` without a value in a `V:` line warns instead of throwing.
- A `V:` line's `score=` with a missing close quote warns instead of throwing.

### Added

- ESLint (`pnpm lint`) with the recommended rules of ESLint and typescript-eslint, and a strict TypeScript check (`pnpm typecheck`). CI runs both. The code was cleaned up to pass without changing behaviour.

### Changed

- The library is now TypeScript: `index.ts`, `version.ts` and everything under `src/` (including the API, tablature and synth modules). Behaviour is unchanged; bugs found on the way are in `UPSTREAM-BUGS.md`.
- **BREAKING:** the TypeScript sources replace `types/index.d.ts`. The package ships `index.ts` and `src/` as its types (`exports["."]`, `main`, `module` and `types` point at `index.ts`), and the hand-written declarations are gone.
  The public types are stricter: upstream's `any` is replaced by precise types, and the tune model, render and parse options, tablature options, timing callbacks and synth classes are exported by name. Code that relied on the loose types can fail to type check.
  Consumers need a bundler or a TypeScript setup that reads `.ts` files: Node does not strip types from files inside `node_modules`.
  `getMidiFile` with ABC text returns an array with one file for each tune, as it always did at runtime; the old types said a single file.
- **BREAKING:** the package is native ESM (`"type": "module"`) and uses `import`/`export` throughout.
  `require('@bno84/abcjs-clank')` no longer works. Use `import abcjs from '@bno84/abcjs-clank'`; the default export is the same `abcjs` object as before.
  Its top-level members are also named exports, for example `import { renderAbc, synth } from '@bno84/abcjs-clank'`.
- **BREAKING:** no `dist/` bundles. The package ships its TypeScript source (`index.ts`, `version.ts` and `src/`).
  Import it with a bundler or an ESM-aware runtime. The UMD global `ABCJS`, `abcjs-basic.mjs`, `abcjs-basic.js` and `abcjs-basic-min.js` are gone, and so is the `dist/*` export.
- `package.json` has `exports` for the package root, `abcjs-audio.css` and `package.json`, and a `files` list instead of `.npmignore`.
- The tests load the sources through Vite instead of `@tarp/require`, and the oracle bundles each side with esbuild, so it compares ESM and CommonJS versions alike.

### Removed

- The devDependencies `webpack`, `webpack-cli`, `babel-loader`, `@babel/core`, `@babel/preset-env`, `terser-webpack-plugin` and `@tarp/require`, with `webpack.config.js` and `.babelrc`, and the `build` and `prepack` scripts. Vite stays, as the test server.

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
