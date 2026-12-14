# Upstream bugs

Bugs found in the fork that also exist in upstream abcjs. They are kept here to report upstream later.
Fixes in the fork are separate commits, so they can be ported.

## sprintf throws for a width: `str_repeat is not defined`

- Status: fixed in the fork, [`e97e394b`](https://github.com/bno84/abcjs-clank/commit/e97e394b)
- Affects: upstream 6.7.3 (`clank-fork-point`), `src/write/draw/sprintf.js`
- Reproduce: `pnpm test --grep sprintf` (tests `sprintf pads to a width` and `does not pad a value that is already wide enough`, on the commit before the fix). There is no corpus entry: no caller passes a width, so rendering is not affected.

`sprintf` pads to a width (`%5d`, `%05d`, `%-5d`) with a `str_repeat` helper, but the helper is commented out. Any format with a width throws a `ReferenceError`. The library only uses `%f`, so the bug is latent.

## wrap crashes: `Cannot read properties of undefined (reading '0')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `findLineBreaks` in `src/parse/wrap_lines.js:133`
- Reproduce: `pnpm oracle tests/oracle-corpus/visual-layout--abcGrandStaffInlineMeter.abc --options '{"wrap":{"minSpacing":1.8,"maxSpacing":2.7,"preferredMeasuresPerLine":4},"staffwidth":500}'` reports the error on both sides, in every channel except parse and warnings.

`renderAbc` throws a `TypeError` for a tune with a grand staff (`%%score {R|L}`) and inline meter changes (`[M:4/4]`) when `wrap` is set. The stack is `findLineBreaks` (`wrap_lines.js:133`), `wrapLines`, `Parse.parse`, `doLineWrapping` (`abc_tunebook_svg.js`). The failing expression is `lineBreaks[lbi]` in the loop over bars, where `lineBreaks` is undefined. The cause is not investigated.
