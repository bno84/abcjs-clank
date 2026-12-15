# abcjs-clank 🤖

A JavaScript library that renders [ABC music notation](https://abcnotation.com/) as sheet music in the browser and plays it back with Web Audio.

abcjs-clank is a fork of [abcjs](https://github.com/paulrosen/abcjs), created by Paul Rosen and Gregory Dyke and built up by its contributors since 2009.
Nearly all of the code here is their work; the fork changes it for its own goals.
It is maintained by bno84 and published on npm as `@bno84/abcjs-clank`.

## Fork point

The fork starts at upstream abcjs 6.7.3, commit `dfdc2234`.
The signed tag `clank-fork-point` marks that commit.
Upstream history is kept, and the fork's changes build on top of it.
Version numbers restart at 0.1.0 and work toward 1.0.0.

## Goals

- Strip the project down to the library, its types and its tests.
- Modernize the stack: native ESM and TypeScript, current build and test tooling, and clean linting.
- Fix bugs that matter to this fork's users, and backport fixes from upstream.
- Load resources such as soundfonts without hardcoded remote defaults.

## Documentation

The API is still largely the same as upstream abcjs, so the upstream documentation applies:

- Documentation site: <https://docs.abcjs.net>
- Documentation source: <https://codeberg.org/abcjs/abcjs-docs>

Differences from upstream are listed in [CHANGELOG.md](CHANGELOG.md).

## Development setup

You need [pnpm](https://pnpm.io/) 12 (pinned in `packageManager` in `package.json`).
pnpm installs the Node.js version declared in `devEngines.runtime` (24.x) and runs the scripts with it.

```shell
pnpm install
pnpm exec playwright install chromium   # once, for the tests and the oracle
```

All commands are `package.json` scripts. The oracle (`pnpm oracle`, `pnpm corpus`) compares rendering between two versions; see [tools/oracle/README.md](tools/oracle/README.md).

## Building

There is no build step and no `dist/` output. The package ships its TypeScript source (`index.ts` and `src/`), and consumers import it through a bundler or a tool that reads `.ts`.
The sources use only erasable syntax, so bundlers such as esbuild and Vite take the `.ts` files as they are.

## Using the package

The package is native ESM. Its entry point is the unbundled `index.ts`, which bundlers such as esbuild or Vite take as is. There are no prebuilt bundles, and Node does not strip types inside `node_modules`:

```js
import abcjs from '@bno84/abcjs-clank';           // the abcjs object, as in upstream
import { renderAbc, synth } from '@bno84/abcjs-clank'; // or its members
```

Playback needs a soundfont: pass `options.soundFontUrl` to `CreateSynth.init` (or `SynthController.load`). There is no default, so `init` rejects with `{ status: "NoSoundFont" }` without one.
The URL is the base of `<instrument>-mp3/<note>.mp3` files. Notes are fetched once per soundfont URL and kept, so setting the same URL again reuses them and a different URL loads its own. `synth.clearSoundFontCache(url?)` drops them.
To get notes from elsewhere, pass `options.noteSource` instead: an object with `getNote(instrument, noteName, ctx)` (resolves to an `AudioBuffer`), `peek(instrument, noteName)` (the promise of a note asked for before, or `undefined`) and `clear()`. `synth.urlNoteSource(baseUrl)` is the built-in one; wrap or replace it, for example by a source that reads a SoundFont file. `noteSource` wins over `soundFontUrl`.
For a smaller bundle, import by name (`import { renderAbc } from ...`): the package is marked side-effect free, so the synth is left out unless used. The default export holds everything.
For the soundfonts from [midi-js-soundfonts](https://github.com/paulrosen/midi-js-soundfonts), also pass `soundFontVolumeMultiplier` (3.0 for FluidR3_GM and MusyngKite, 0.4 for abcjs plus `programOffsets: synth.abcjsSoundFontProgramOffsets`).

The stylesheet for the synth controls is `@bno84/abcjs-clank/abcjs-audio.css`.
The sources are the types: `index.ts` exports the public API, the tune model (`TuneObject`, `VoiceItem` and the rest of `src/data/model.ts`), the render and parse options, and the synth classes with their option types.

TypeScript projects that type check the package need `allowImportingTsExtensions` (the sources import `.ts` files) and `strict`.
Settings stricter than the package's own `tsconfig.json`, such as `noPropertyAccessFromIndexSignature`, can report errors inside the package.

## Tests

```shell
pnpm test
```

This runs the browser suite headless and fails only on failures not listed in
`tests/known-failures.txt`. See [tests/README.md](tests/README.md).

## Linting and type checking

```shell
pnpm lint         # ESLint; fails on any error or warning (pnpm lint:fix applies the automatic fixes)
pnpm typecheck    # tsc with the strict settings in tsconfig.json; it emits nothing
```

The rules are in `eslint.config.js`, with a comment for each deviation from the recommended sets.
The type check covers the TypeScript sources (`index.ts`, `version.ts` and `src/`).
ESLint applies the strict type-aware rules of typescript-eslint to them. The conventions for converting a module are in [AGENTS.md](AGENTS.md#constraints).
CI runs both.

## License

MIT, see [LICENSE.md](LICENSE.md).
The original copyright of Paul Rosen and Gregory Dyke is kept, alongside the fork's.
