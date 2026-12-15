# AGENTS.md

Guidance for AI agents working in this repo.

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
   Sources become native TypeScript: erasable syntax only, so Node and the tooling run them without a compile step. The package ships those `.ts` sources, so they are the types: no hand-written or generated `.d.ts`. The sources are all converted and `types/index.d.ts` is gone.
   The public API gets strict types. Replacing upstream's `any` with precise types is a welcome breaking change.
   Linters and the type checker pass cleanly, with no blanket disables.
   Behaviour must not change by accident: compare against upstream before and after.
3. **Fix the bugs we care about, and track upstream.** The maintainer picks which bugs matter.
   Review new upstream commits and backport them selectively. Don't chase upstream parity for its own sake.
4. **Pass the ComfyUI registry's security scanner.** The library must not fetch remote resources by default.
   For example, soundfonts must come from a URL or loader the caller supplies, never from a hardcoded `paulrosen.github.io` default.
   Avoid patterns scanners flag: hardcoded remote URLs, `eval` or `new Function`, and `innerHTML` with dynamic content.

## Main consumer

[ComfyUI-ABCPreview](https://github.com/bno84/ComfyUI-ABCPreview) (local: `../ComfyUI-ABCPreview`) bundles this library from `index.ts` with esbuild into `web/vendor/abcjs.mjs`, and also ships `abcjs-audio.css` and `LICENSE.md`.
It uses rendering, synth playback (`SynthController`, `CreateSynth`) and timing.
It serves its own soundfonts from a backend route.
Don't break what it uses without coordinating a change there.

## Upstream and attribution

- Keep the original MIT notice ("Copyright (c) 2009-2026 Paul Rosen and Gregory Dyke") verbatim.
- Keep upstream authorship intact: no history rewrites, and no squashing of upstream code into our commits.
- Remote `upstream` is `paulrosen/abcjs`. Its tags are fetched as `upstream/*`, for example `upstream/v6.7.3`, so plain `v*` tags are ours alone.
- Backport with `git cherry-pick -x` so the upstream commit is referenced. Record backports in `CHANGELOG.md`.
- When skipping an upstream change on purpose (for example, it touches something we removed), note why in the changelog or the commit that handles it.
- Fix bugs that also exist upstream in their own commit, touching only the fix and its reproduction (a test, or an oracle corpus entry). Log them in `UPSTREAM-BUGS.md` in a follow-up commit, including open ones, for reporting upstream later.

## Comparing with upstream

The oracle (`pnpm oracle`, see `tools/oracle/README.md`) renders ABC with two versions, by default the working tree and `clank-fork-point`, and reports what differs in parsing, layout, SVG, audio and timing.
Run `pnpm corpus` before and after refactors, and use `--b upstream/main` to review what upstream changed.

## Constraints

- The library is native ESM (no CommonJS) with no build step: the package ships its source. It is being converted to TypeScript, one directory at a time.
- TypeScript conventions: erasable syntax only (no enums, namespaces or parameter properties), `import type` for types, and import specifiers that name the real file, `.ts` included (also in `.js` files that import a converted module). Turn JSDoc types into TypeScript types, and export a data shape's `interface` or `type` from the module that owns the data.
  No `any`: use precise types, or `unknown` and narrowing. Typing must not change behaviour: prefer a cheap real check over a non-null assertion, but where satisfying the checker would change behaviour, keep the behaviour and use a narrow assertion with a comment.
- Use pnpm, not npm. All commands are `package.json` scripts; the tooling is still being overhauled, so check the README for current ones.
- Tests run Mocha in headless Chromium, served through Vite so the page can load the TypeScript sources. Some upstream tests already failed at the fork point and are tracked as a known-failure baseline.
  A change must not add new failures. If it fixes a known failure, remove it from the baseline in the same change.
- `pnpm lint` and `pnpm typecheck` must pass. Fix findings instead of disabling rules. Where a fix would change behaviour, use a targeted `// eslint-disable-next-line <rule> -- <reason>`.

## Conventions

- Conventional commit titles, for example `fix(synth): …` or `feat(parse)!: …`. Mark breaking changes with `!` and a `BREAKING CHANGE:` footer.
- Commit bodies: a short summary, then `### Why`, an optional `### Testing`, and an `Assisted-by: MODEL-ID` trailer for agent-assisted commits.
  Write messages with `git commit -F <file>` so the `#` headers survive.
- Update `CHANGELOG.md` (Unreleased) for user-visible changes, removals and backports.
