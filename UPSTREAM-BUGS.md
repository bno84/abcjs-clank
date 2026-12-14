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

## Percussion clef with a non-standard key: `Cannot read properties of null (reading 'forEach')`

- Status: fixed in the fork, [`6b6a727b`](https://github.com/bno84/abcjs-clank/commit/6b6a727b)
- Affects: upstream 6.7.3 (`clank-fork-point`), `transpose.keySignature` in `src/parse/abc_transpose.js`
- Reproduce: `pnpm test --grep "Key and Voice"` on the commit before the fix, or `pnpm oracle --abc 'X:1\nK:HP clef=perc\nCD|'`, which reports the error on both sides before the fix.
- Corpus: `parse-key-voice--L11`, `--L17` and `--L23`.

With a `perc` or `none` clef, a key that the key table does not know, such as the bagpipe keys `HP` and `Hp`, or `Fb`, got `null` accidentals, and parsing threw. With other clefs such a key stays as it is. The fork does the same for these clefs.

## Transposing into some locrian and phrygian keys: `Cannot read properties of null (reading 'length')`

- Status: fixed in the fork, [`2ac8f1cd`](https://github.com/bno84/abcjs-clank/commit/2ac8f1cd)
- Affects: upstream 6.7.3 (`clank-fork-point`), `transpose.keySignature` in `src/parse/abc_transpose.js`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C loc\nCDEF|' --options '{"visualTranspose":1}'` reports the error on both sides before the fix.
- Corpus: `parse-key-voice--L30` and `--L34`, with `--options '{"visualTranspose":1}'`.

`visualTranspose` or `%%transpose` spelled the new key with flats, except for minor keys. Db, Eb and Ab locrian, and Db and Ab phrygian, would need double flats and are not in the key table, so parsing threw. The fork spells them with sharps: C#, D# and G# locrian, C# and G# phrygian.

## Transposed notes with accidentals get the wrong name

- Status: fixed in the fork, [`b4aa05e5`](https://github.com/bno84/abcjs-clank/commit/b4aa05e5)
- Affects: upstream 6.7.3 (`clank-fork-point`), `transpose.note` in `src/parse/abc_transpose.js`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\n^^F __B|' --options '{"visualTranspose":2}' --channels parse --dump tmp/oracle`; the B side has the names `"^^C,,,"` and `"_C,,,"`.
- Corpus: `parse-key-voice--L41` and 15 other entries with double or quarter tone accidentals, with `--options '{"visualTranspose":2}'`. Only the parse channel (pitch `name`) and the svg channel (`data-name`) differ.

With `visualTranspose`, the `name` of a transposed pitch did not match its `pitch` in two cases. A two-character accidental, such as `^^F`, was read as part of the note, which was then not in the note table: the name became a note of the lowest octave, or "undefined". A note that moves to the next letter to avoid a triple accidental kept its old letter, such as "_E" for a D flat. Upstream's transpose tests expected these names; the fork corrects the expectations.

## Voice with `middle=` but no value: `Cannot read properties of undefined (reading '0')`

- Status: fixed in the fork, [`fc2c5696`](https://github.com/bno84/abcjs-clank/commit/fc2c5696)
- Affects: upstream 6.7.3 (`clank-fork-point`), `parseVoice` in `src/parse/abc_parse_key_voice.js`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\nV:1 middle=\nC|'` reports the error on both sides before the fix. After a clef in the same line (`V:1 clef=bass m`), the error is "str.substring is not a function".
- Corpus: `parse-key-voice--L48` and `--L50`.

A `V:` line with `middle=` or `m` without a value warned, and then parsed the missing value anyway, which threw. The fork keeps the clef's position after the warning.

## Voice with an unclosed quote in `score=`: `Cannot read properties of undefined (reading 'length')`

- Status: fixed in the fork, [`93388861`](https://github.com/bno84/abcjs-clank/commit/93388861)
- Affects: upstream 6.7.3 (`clank-fork-point`), `parseVoice` in `src/parse/abc_parse_key_voice.js`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\nV:1 score="_B\nC|'` reports the error on both sides before the fix.
- Corpus: `parse-key-voice--L57`.

For `score=`, the V: line parser checked for a `warn` from the voice tokenizer, which it never returns, instead of its `err` for a missing close quote, so it read the missing value and threw. The other voice properties warn "Missing close quote", and so does `score=` in the fork.

## Transposed quarter tone accidentals are lost

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `transpose.note` in `src/parse/abc_transpose.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\n^/F _/G|' --options '{"visualTranspose":2}' --channels parse --dump tmp/oracle`; the pitches have no `accidental`, and names that start with "undefined".

The transposition computes accidentals in whole half steps and has no entry for `quartersharp` and `quarterflat`. The result is NaN, so the transposed note loses its accidental, and its name gets "undefined" instead of an accidental. Found while typing `src/parse`.

## Unsupported keys give no warning

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseKey` in `src/parse/abc_parse_key_voice.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:D\nDE|\nK:Fb\nDE|' --channels warnings` reports no warnings; the second line keeps the key of D.

`parseKey` warns "Unsupported key signature" when `standardKey` returns undefined, but it returns the current key instead, so an unknown key such as `Fb` silently keeps the previous key. Found while typing `src/parse`.

## `K: middle=C` is ignored

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseKey` in `src/parse/abc_parse_key_voice.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C middle=C\nC|' --channels parse --dump tmp/oracle`; the clef's `verticalPos` is 0, as without `middle=`. `middle=D` gives -5.

`parseKey` sets the clef position only `if (pitch.position)`, and the position of `C` is 0. Found while typing `src/parse`.
