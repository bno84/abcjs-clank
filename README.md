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
- Modernize the build and test tooling.
- Fix bugs that matter to this fork's users, and backport fixes from upstream.
- Load resources such as soundfonts without hardcoded remote defaults.

## Documentation

The API is still largely the same as upstream abcjs, so the upstream documentation applies:

- Documentation site: <https://docs.abcjs.net>
- Documentation source: <https://codeberg.org/abcjs/abcjs-docs>

Differences from upstream are listed in [CHANGELOG.md](CHANGELOG.md).

## Development setup

There are two ways to work on this repo:

- **Node.js 24 and npm** on your machine. Use the `npm` commands below.
  The tests also need a Playwright Chromium: `npx playwright install --with-deps chromium`.
- **[Podman](https://podman.io/), [podman-compose](https://github.com/containers/podman-compose) and [just](https://just.systems/)**, without Node on the host.
  `compose.yaml` defines a `dev` container (`tools/Containerfile`) with Node and Chromium, and the `justfile` runs the npm scripts in it.
  Run `just` to list the recipes, and `just image` after changing the Containerfile or the Playwright version.

The oracle compares rendering between two versions (`npm run oracle`, or `just oracle`); see [tools/oracle/README.md](tools/oracle/README.md).

## Building

```shell
npm ci
npm run build   # or: just build
```

This writes `dist/abcjs-basic.js` and `dist/abcjs-basic-min.js`.
The package entry point is `index.js`; TypeScript types are in `types/index.d.ts`.

## Tests

```shell
npm test        # or: just test
```

This runs the browser suite headless and fails only on failures not listed in
`tests/known-failures.txt`. See [tests/README.md](tests/README.md).

## License

MIT, see [LICENSE.md](LICENSE.md).
The original copyright of Paul Rosen and Gregory Dyke is kept, alongside the fork's.
