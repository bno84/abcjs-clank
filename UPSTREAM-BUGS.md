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

## Multi-measure rests put the staves out of sync

- Status: fixed in the fork, [`59f8605d`](https://github.com/bno84/abcjs-clank/commit/59f8605d)
- Affects: upstream 6.7.3 (`clank-fork-point`), multi-voice layout and line wrapping
- Reproduce: `pnpm oracle tests/oracle-corpus/multimeasure-rest-alignment.abc --options '{"lineBreaks":[[3]]}'` or `pnpm test --grep "Multi-measure rest alignment"`.
- Corpus: `multimeasure-rest-alignment`, `visual-mouse-click--abcMultiple` and `visual-tablature--kitchenSink` differ in parse, layout, svg and timing. Audio and warnings match upstream.

When one staff has a `Z4` opposite four measures of notes, the engraver assigns the rest one whole note of spacing and the wrapper counts just one written bar. Later notes can land on an earlier system than their counterparts on the other staff. The fork splits the rest at barlines written in another voice before layout and wrapping. Each fragment retains the source range of the original rest. Shared stretches of silence remain compressed.

## Guitar tablature with a capo: `Cannot read properties of null (reading 'graces')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike
- Reproduce: `pnpm oracle tests/oracle-corpus/parse-tie-slur--abcMultipartOneStaffChordTie.abc --options '{"tablature":[{"instrument":"guitar","capo":2}]}'` (also `visual-misc--abcChordClass`). Every rendering channel reports the error on both sides.

With a guitar tablature and `capo` set, `renderAbc` throws a `TypeError` for these tunes (chords with ties). The tab mapping apparently returns `null` for a note and the caller reads `.graces` from it. The cause is not investigated.

## MIDI export of a title with font changes: `str.charCodeAt is not a function`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `create` in `src/midi/abc_midi_create.ts` and `encodeString` in `src/synth/abc_midi_renderer.js`
- Reproduce: `abcjs.synth.getMidiFile(abc, {midiOutputType: 'encoded'})` with the ABC of `tests/oracle-corpus/visual-misc--abcSetFont.abc`.

A title with font changes (`T:the Title $1bold$0 reg`) is parsed into an array of text runs. The MIDI export passes `metaText.title` to the renderer as the track name, and `encodeString` calls `charCodeAt` on it, which throws a `TypeError`. Found while typing the tune model.

## Transposing `K:none`: `Cannot read properties of undefined (reading 'toUpperCase')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `transposePitch` in `src/str/output.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:none\nCDEF|' --transpose 1 --dump tmp/oracle`; both sides report the error in the transpose channel.

`strTranspose` gives a tune in `K:none` the root of `transposeKey("C", steps)`, which can have two characters, such as `Db`. `letters.indexOf("Db")` is -1, so the note letter is `undefined` and the function throws, or for some octaves writes `undefined` into the ABC. Found while typing `src/str`.
