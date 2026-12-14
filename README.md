# abcjs-clank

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

```shell
pnpm build
```

Vite (`vite.config.js`) writes:

- `dist/abcjs-basic.mjs`: an ES module, with a source map.
- `dist/abcjs-basic.js`: a UMD build that sets the global `ABCJS` for a plain `<script>` tag, with a source map.
- `dist/abcjs-basic-min.js`: the same UMD build, minified.

They target modern browsers.

## Using the package

The package is native ESM. Its entry point is the unbundled `index.js`, which bundlers such as esbuild or Vite take as is:

```js
import abcjs from '@bno84/abcjs-clank';           // the abcjs object, as in upstream
import { renderAbc, synth } from '@bno84/abcjs-clank'; // or its members
```

The stylesheet for the synth controls is `@bno84/abcjs-clank/abcjs-audio.css`, and the builds are under `@bno84/abcjs-clank/dist/`.
TypeScript types are in `types/index.d.ts`.

## Tests

```shell
pnpm test
```

This runs the browser suite headless and fails only on failures not listed in
`tests/known-failures.txt`. See [tests/README.md](tests/README.md).

## License

MIT, see [LICENSE.md](LICENSE.md).
The original copyright of Paul Rosen and Gregory Dyke is kept, alongside the fork's.
