# AGENTS.md

Guidance for AI agents (and humans) working in this repo.

## What this is

abcjs-clank is a fork of [abcjs](https://github.com/paulrosen/abcjs), the browser renderer for ABC music notation, by Paul Rosen, Gregory Dyke and contributors (MIT).
It is published as `@bno84/abcjs-clank` and is working towards its own 1.0.0.

The fork point is upstream 6.7.3, commit `dfdc2234`, marked by the signed tag `clank-fork-point`.
Upstream history is kept; everything after that tag is the fork.

## Goals of the fork

Every change should serve one of these. If it serves none, question it.

1. **Strip down.** Remove what we don't use: features, build targets, demos, tooling and indirection.
   Smaller is better, as long as the main consumer keeps working.
2. **Modernize the stack.** Move towards native ESM, a current build and test toolchain, and maintained dependencies.
   Behaviour must not change by accident: compare against upstream before and after.
3. **Fix the bugs we care about, and track upstream.** The maintainer picks which bugs matter.
   Review new upstream commits and backport them selectively. Don't chase upstream parity for its own sake.
4. **Pass the ComfyUI registry's security scanner.** The library must not fetch remote resources by default.
   For example, soundfonts must come from a URL or loader the caller supplies, never from a hardcoded `paulrosen.github.io` default.
   Avoid patterns scanners flag: hardcoded remote URLs, `eval` or `new Function`, and `innerHTML` with dynamic content.

## Main consumer

[ComfyUI-ABCPreview](https://github.com/bno84/ComfyUI-ABCPreview) (local: `../ComfyUI-ABCPreview`) bundles this library from `index.js` with esbuild into `web/vendor/abcjs.mjs`, and also ships `abcjs-audio.css` and `LICENSE.md`.
It uses rendering, synth playback (`SynthController`, `CreateSynth`) and timing.
It serves its own soundfonts from a backend route.
Don't break what it uses without coordinating a change there.

## Attribution

- Keep the original MIT notice ("Copyright (c) 2009-2026 Paul Rosen and Gregory Dyke") verbatim in `LICENSE.md` and in the license header of `index.js`, which build banners and consumers' bundles carry.
- The README credits upstream and links the upstream docs (`https://codeberg.org/abcjs/abcjs-docs`, `https://docs.abcjs.net`), which still describe most of the API.
- Keep upstream authorship intact: no history rewrites, and no squashing of upstream code into our commits.

## Upstream

- Remote `upstream` is `paulrosen/abcjs`. Its tags are fetched as `upstream/*`, for example `upstream/v6.7.3`, so plain `v*` tags are ours alone.
- Backport with `git cherry-pick -x` so the upstream commit is referenced. Record backports in `CHANGELOG.md`.
- When skipping an upstream change on purpose (for example, it touches something we removed), note why in the changelog or the commit that handles it.

## Comparing with upstream

The oracle (`just oracle`, see `tools/oracle/README.md`) renders ABC with two versions, by default the working tree and `clank-fork-point`, and reports what differs in parsing, layout, SVG, audio and timing.
Run `just oracle corpus` before and after refactors, and use `--b upstream/main` to review what upstream changed.

## Constraints

- The host has no Node or npm. Build and test in containers.
  The tooling is being overhauled, so check the README and `tests/README.md` for current commands.
- Tests run Mocha in headless Chromium. Some upstream tests already failed at the fork point and are tracked as a known-failure baseline.
  A change must not add new failures. If it fixes a known failure, remove it from the baseline in the same change.

## Conventions

- Conventional commit titles, for example `fix(synth): …` or `feat(parse)!: …`. Mark breaking changes with `!` and a `BREAKING CHANGE:` footer.
- Commit bodies: a short summary, then `### Why`, an optional `### Testing`, and an `Assisted-by: MODEL-ID` trailer for agent-assisted commits.
  Write messages with `git commit -F <file>` so the `#` headers survive.
- Commits are made as bno84 and are signed. The identity comes from the user's git config; don't change it.
- Update `CHANGELOG.md` (Unreleased) for user-visible changes, removals and backports.
- Never push, tag releases or publish to npm without the maintainer's explicit go-ahead.
