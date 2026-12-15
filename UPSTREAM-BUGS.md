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
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `findLineBreaks` in `src/parse/wrap_lines.ts:264`
- Reproduce: `pnpm oracle tests/oracle-corpus/visual-layout--abcGrandStaffInlineMeter.abc --options '{"wrap":{"minSpacing":1.8,"maxSpacing":2.7,"preferredMeasuresPerLine":4},"staffwidth":500}'` reports the error on both sides, in every channel except parse and warnings.

`renderAbc` throws a `TypeError` for a tune with a grand staff (`%%score {R|L}`) and inline meter changes (`[M:4/4]`) when `wrap` is set. The stack is `findLineBreaks` (`wrap_lines.js:133` upstream, `wrap_lines.ts:264` in the fork), `wrapLines`, `Parse.parse`, `doLineWrapping` (`abc_tunebook_svg.js`). The failing expression is `lineBreaks[lbi]` in the loop over bars, where `lineBreaks` is undefined. The cause is not investigated.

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

## `%%beginps` without `%%endps` on the next line hangs

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `addDirective` in `src/parse/abc_parse_directive.ts`
- Reproduce: `timeout 10 pnpm oracle --abc 'X:1\nK:C\n%%beginps\nC|\nD|' --channels parse` does not finish. With `%%endps` right after `%%beginps`, it does. There is no corpus entry, because the oracle would hang.

To skip PostScript, the `beginps` case reads the next line, then loops while that line does not start with `%%endps`. The loop reads further lines but never assigns them to `line`, so it never ends. It stops only when the line after `%%beginps` is `%%endps` or empty.

## Font directive with nothing after `*`: `Cannot read properties of undefined (reading 'type')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `getFontParameter` in `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%titlefont *\nK:C\nC|'` reports the error on both sides, in every channel.

A `*` in a font directive keeps the current font face, and a size number can follow it. After the `*`, the parser reads the type of the next token without checking that there is one, so a lone `*` throws.

## Text that starts with a font change to an unset font: `Cannot read properties of undefined (reading 'text')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseFontChangeLine` in `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%setfont-1 Times 12\nK:C\nC|\nW:$2two'` reports the error on both sides, in every channel. `W:a$2two` does not throw.

With `%%setfont-n` defined, text is split at `$`. For `$n` with a font that is not set, the parser appends the text to the previous part. At the start of the text there is no previous part, so it throws.

## Some directive values are dropped or accepted without a warning

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%barnumbers 2.0\nL:1\nK:C\nC|C|C|C|C|' --channels parse,warnings --dump tmp/oracle` shows no bar numbers and no warning; `%%barnumbers 2` numbers bars 2 and 4. The other cases below reproduce the same way.

These directives silently use or ignore a bad value:
- `%%vskip foo`: the measurement error is rounded to NaN, so there is no warning and no space.
- `%%scale 0` and `%%scale x`: `setScale` returns an error that the caller drops. The scale is unchanged and there is no warning. Negative scales are accepted.
- `%%stretchlast 5`: the range check is `>= 0 || <= 1`, which is always true, so any number is accepted.
- An integer written with a decimal point (`2.0`) gives null. This affects `%%barsperstaff`, `%%barnumbers`, `%%setbarnb`, `%%MIDI` integer parameters (`%%MIDI program 2.0` gives `[null]`) and `%%MIDI drummap` (`%%MIDI drummap ^g 42.0`).
- `%%MIDI drum dzd x 2`: a parameter that is not a number is added as undefined.

## Some directive warnings have no line position: `Music Line:2:NaN`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%maxstaves x\nK:C\nC|' --channels warnings --dump tmp/oracle`. Also `%%visualtranspose x`, and the `format` option with `{"partsbox":"x","freegchord":"x","fontboxpadding":"x"}` (`Music Line:0:NaN`).

These warnings are passed without the line and the column. The message shows `NaN` as the column and underlines a placeholder `SPACE` in place of the line.

## `format` option with an empty `fontboxpadding` or `stafftopmargin`: `Cannot read properties of undefined (reading 'floatt')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `globalFormatting` in `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\nC|' --options '{"format":{"fontboxpadding":""}}'` reports the error on both sides, in every channel. The same happens for `stafftopmargin`.

For these two options, the value is tokenized and the first token's `floatt` is read without checking that there is a token. An empty string has none.

## `%%accentAbove`, `%%germanAlphabet` and `%%lineThickness` are unknown directives

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `addDirective` in `src/parse/abc_parse_directive.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%accentAbove\n%%germanAlphabet\n%%lineThickness 3\nK:C\nC|' --channels warnings --dump tmp/oracle` warns "Unknown directive: accentabove" and so on.

The directive name is lowercased before the switch, but these three cases are written in camel case, so they can never match. The formatting fields they would set (`accentAbove`, `germanAlphabet`, `lineThickness`) are never set from ABC.

## Meter and tempo errors show a TypeError as the warning

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `setMeter` and `setTempo` in `src/parse/abc_parse_header.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:(\nK:C\nC|' --channels warnings --dump tmp/oracle` warns "TypeError: Cannot read properties of undefined (reading 'type')". So do `M:3/` and `Q:1/`.

The meter and tempo parsers read the next token without checking that there is one. The resulting TypeError is caught by the code that reports field errors, so the warning is the TypeError's text, not a message about the field.

## Relative tempo (`Q:C3=40`) writes NaN durations

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `calcTempo` in `src/parse/abc_parse_header.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:3/2\nQ:C3=40\nK:C\nC|' --channels parse --dump tmp/oracle`: the tempo's `duration` is `[1.5, NaN]`. With `M:3` (no denominator), `Q:C=40` gives `[NaN]`.

`calcTempo` scales the durations with a loop bounded by `Number(duration)`, not by the array's length. For a one-element array that is its first value, so after scaling, a value above 1 lets the loop write one more element, from a missing duration. A meter without a denominator makes the note length NaN.

## Empty chord with a tie: `Cannot read properties of undefined`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseMusic` in `src/parse/abc_parse_music.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\nC-[]|'` reports "reading 'type'" on both sides, in every channel. `'X:1\nK:C\n[]- C|'` reports "reading 'forEach'".

An empty chord `[]` has no pitches. When a tie ends at it, the parser reads the type of its rest, which it does not have. A tie after it adds a tie to each of its missing pitches. Without ties, an empty chord is dropped.

## Unclosed decoration inside a chord: `Cannot read properties of null (reading 'indexOf')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseMusic` in `src/parse/abc_parse_music.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\n[!C E]|'` reports the error on both sides, in every channel.

A `!` that is not closed is taken as a line break, which has no decoration name (null). Outside a chord, the parser handles that. Inside a chord, it checks the name for `style=` and throws.

## Decorations on bar lines ignore `%%ornament` and the other placements

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `parseMusic` in `src/parse/abc_parse_music.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%ornament below\nK:C\n!fermata!C !fermata!| D|' --channels parse --dump tmp/oracle`: the notes have `positioning`, the bar has none, so its fermata is drawn in the default place.

For a bar, the parser adds the placements (`%%ornament`, `%%dynamic`, `%%gchord`, `%%volume`) and the changed fonts (`measurefont`, `repeatfont`) to the pending note, not to the bar. The pending note is then discarded, so they are lost.

## Triplet with an invisible rest: `Cannot read properties of undefined (reading 'parent')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, the engraver (`src/write`)
- Reproduce: `pnpm oracle --abc 'X:1\nL:1/8\nK:C\n(3x A B c|'` reports the error on both sides, in every channel except parse and warnings. With the rest in the middle (`(3A x B c|`), the error is "reading 'stemDir'".

The parse output looks right; `renderAbc` throws. The cause is not investigated.

## Chord grid of a tune book: a tune without a grid gets the previous tune's

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `Parse.parse` and `getTune` in `src/parse/abc_parse.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:4/4\nL:1/4\nK:C\n"C"C4|\n\nX:2\nM:3/4\nL:1/4\nK:C\n"G"G3|' --options '{"chordGrid":"withMusic"}' --dump DIR`. The second tune's `chordGrid` is the first tune's (`[ref $[0].chordGrid]`), next to the warning "Chord grid only works for 2/2 and 4/4 time."

One parser parses every tune of a book, and `tune.chordGrid` is not cleared between tunes. When `chordGrid()` throws for a tune, the field keeps the previous tune's grid, and `getTune` copies it. `tune.lineBreaks` is not cleared either, but every tune sets it again.

## Chord grid: a voice with more measures than the first throws

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `chordGrid` in `src/parse/chord-grid.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:4/4\nL:1/4\nK:C\nV:1\n"C"C4|\nV:2\n"G"G4|"D"D4|A4|' --options '{"chordGrid":"withMusic"}'`. The tune gets the warning "Cannot read properties of undefined (reading 'lines')" and no chord grid.

The grid is built from the measures of every voice, but measures are looked up by the first voice's parts. A later voice with more measures reaches past them and throws; the parser reports the error message as a warning.

## Chord grid: annotations are dropped after a "no chord" chord

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `chordGrid` in `src/parse/chord-grid.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:4/4\nL:1/4\nK:C\n"^N.C.""_intro"C4|"G"G4|' --options '{"chordGrid":"withMusic"}' --dump DIR`. The first measure has the chord "N.C." and no `annotations`; "intro" is lost.

The loop that collects a note's annotations checks the first chord's name against the "no chord" synonyms (`chord.name`) instead of the current one (`ch.name`). When the first chord is "N.C.", "break", "tacet" and so on, no annotation of that note is kept.

## A font change in a repeated header field gives `[object Object]`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `addMetaText` in `src/parse/tune-builder.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%setfont-1 Times 12\nC:Bob\nC:$1Al\nK:C\nC|' --dump DIR`. The composer is "Bob[object Object]".

When a header field such as `C:` is repeated, the values are joined. If the first value is a plain string and the next has font changes, `addMetaText` should turn the string into a text part. Its check is `current === 'string'` instead of `typeof current === 'string'`, so the string is kept and the font runs are appended to it as text.

## A second voice adds an up stem to the first voice

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `createVoice` in `src/parse/tune-builder.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%score (1 2)\nL:1/4\nK:C\nV:1 stem=down\nc4|\nV:2\nC4|' --dump DIR`. The first voice starts with a stem "up" item, then its own stem "down".

When a second voice shares a staff and has no `stem=`, `createVoice` sets the first voice's stems up. It means to skip this when the first voice already has a stem item, but it checks the voice array's `el_type` instead of its items', so it always inserts one. Here the inserted "up" is followed by the voice's own "down".

## More closing slurs than open ones give a null slur number

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `addEndSlur` in `cleanUpSlursInLine`, `src/parse/tune-builder.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nK:C\nC2 [CE])) E|' --dump DIR`. The chord's `endSlur` is `[1, null]` (undefined, normalized to null).

`addEndSlur` pops one open slur for every closing parenthesis, without checking that one is left. Extra closings add `undefined` to the note's `endSlur`.

## Tune book: the last tune's id is "X:" when it has no line break

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `bookParser` in `src/parse/abc_parse_book.ts`
- Reproduce: `node -e "import('./src/parse/abc_parse_book.ts').then(m => console.log(m.default('X:1\nK:C\nC|\n\nX:2').tunes.map(t => t.id)))"` prints `[ '1', 'X:' ]`.

The id is `pure.substring(2, pure.indexOf("\n"))`. Without a line break `indexOf` is -1, `substring(2, -1)` swaps its arguments, and the id is the first two characters.

## The `lineBreaks` option is typed as a flat list

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `types/index.d.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nL:1/4\nK:C\nC|D|E|F|G|A|' --options '{"lineBreaks":[2,4]}'` lays the tune out as without the option; `{"lineBreaks":[[2,4]]}` breaks it after the third and fifth measures.

The typings declare `lineBreaks?: Array<number>`, but the parser reads one list of measure numbers per run of music lines (`number[][]`). A flat list, as typed, does nothing.

## Hint measures get `fill="null"`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `src/write/draw/absolute.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nL:1/4\nK:C\nCDEF|GABc|\nCDEF|]' --options '{"hint_measures":true}' --dump /tmp/hint` writes four elements with `fill="null"` into `inline.a.json` and `inline.b.json`. Corpus entries do not use `hint_measures`.

With `hint_measures`, the first measure of the next line is repeated at the end of each line. `drawAbsolute` marks its elements by calling `setClass(elemset, "abcjs-hint", "", null)`. `setClass` writes its colour to the `fill` attribute, or to the one the element names in `highlight`, so the colour `null` becomes the text `"null"`. That is not a valid paint. The call was probably meant to add the class and leave the colour alone.

## A closing glissando without an opening one: `Cannot read properties of undefined (reading 'heads')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `dynamicDecoration` in `src/write/creation/decoration.ts`
- Reproduce: `printf 'X:1\nM:4/4\nK:C\nC D !glissando)!E F|\n' > /tmp/g.abc && pnpm oracle /tmp/g.abc` reports the error on both sides, in every channel except parse and warnings.

`!glissando)!` (and `!~)!`) ends a glissando at the start the engraver remembered. With no `!glissando(!` before it, the start is undefined, and the glissando element reads `heads` from it when the line is laid out. `!crescendo)!` and `!diminuendo)!` fall back to the first note of the voice; the glissando does not.

## Time signature: the denominator is measured with the numerator's length

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `src/write/creation/create-time-signature.ts`
- Reproduce: `printf 'X:1\nM:3/16\nK:C\nC D E|\n' > /tmp/t.abc && pnpm oracle /tmp/t.abc`. Both sides agree, so there is no difference to see; the width of the denominator glyphs is wrong in both.

The loop that adds up the width of a denominator's glyphs runs to the length of the numerator. A denominator longer than the numerator (`3/16`, `5/16`, `3/32`) is measured by its first digits only, so its box is too narrow and the next element is placed too close. A denominator shorter than the numerator (`12/8`) reads past its end; that width counts as 0, so the result is right by accident.

## Text in several fonts gets `class="undefined"`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `renderText` in `src/write/draw/text.ts`
- Reproduce: `pnpm oracle --abc 'X:1\n%%setfont-1 Times 12\nT:Hello $1World\nK:C\nC|' --dump DIR` writes a `<text>` element with `class="undefined"` into `inline.a.json` and `inline.b.json`. Without `add_classes`, any title, subtitle or other text with a font change does this.

A line of text with font changes is drawn by `renderText` through `richTextLine`, which writes its `klass` as the `class` attribute. The engraver only puts a `klass` on such a row when the classes are on (`add_classes`); otherwise it is undefined, and `setAttribute` turns it into the text "undefined". The plain text path leaves the attribute out when there is no class.

## Staff-extra elements are not kept out of the first measure

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `drawVoice` in `src/write/draw/voice.ts`
- Reproduce: `pnpm oracle --abc 'X:1\nM:4/4\nK:G\nCDEF|' --options '{"add_classes":true}' --dump DIR`. The clef, key signature and time signature have `abcjs-m0` in their class, as the first notes do.

`drawVoice` starts a measure for each child that is not a `staff-extra` element, so the clef and the signatures would not be counted as part of the first measure. It compares the type with `'staff-extra'`, but the types are `'staff-extra clef'`, `'staff-extra key-signature'` and `'staff-extra time-signature'`. The comparison never fails, so the check does nothing. This is a guess at the intent; the effect is only that these elements carry the measure class.

## getMeasureWidths passes the timeBasedLayout option as expandToWidest

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `EngraverController.getMeasureWidths` in `src/write/engraver-controller.ts`
- Reproduce: call `abcjs.tuneMetrics` (`src/api/tune-metrics.js`) with a `timeBasedLayout` option, and read the widths. The layout uses the normal spacing, not the grid.

`getMeasureWidths` calls `layout(renderer, tune, 0, space, this.timeBasedLayout)`, but the fifth parameter of `layout` is `expandToWidest`, and `timeBasedLayout` is the sixth. A set `timeBasedLayout` is read as a true `expandToWidest`, and the grid layout is never used. The fork keeps this by passing `!!this.timeBasedLayout` and `undefined`.

## Dragging with the mouse or keyboard never removes the dragging class

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `mouseUp` in `src/write/interactive/selection.ts`
- Reproduce: render with `dragging: true`, press the mouse on a note and release it. The svg keeps the class `abcjs-dragging-in-progress`.

`mouseUp` removes the class with `removeGlobalClass(this.renderer.svg, ...)`, but the renderer has a `paper`, not an `svg`, so the value is undefined and nothing is removed. `mouseDown` adds the class to `renderer.paper`. The fork keeps this by passing `undefined`.

## Keyboard selection reports the index as a string

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `keyboardSelection` in `src/write/interactive/selection.ts`
- Reproduce: render with `dragging: true`, focus a note and press Enter. The click listener gets `drag.index` as `"3"`, not `3`.

`keyboardSelection` takes the index from `ev.target.dataset.index`, which is a string, and stores it in `dragIndex` without parsing. Mouse selection stores a number.

## SynthController never sets `init`, so `afterResume` is always undefined

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `load` in `src/synth/synth-controller.ts`
- Reproduce: call `new abcjs.synth.SynthController().load("#audio", null, {displayPlay: true})` and click play. `CreateSynthControl` is created with `afterResume: self.init`, and `self.init` is undefined.

`load` passes `self.init` as `afterResume`, so the control is meant to run an init step after the audio context resumes. `SynthController` has no `init`, so the option is undefined and the step never runs. Loading happens in `go` instead. The fork keeps this and declares `init` as `undefined`.

## A multi-digit drum note length is read wrong

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `normalizeDrumDefinition` in `src/synth/abc_midi_flattener.ts`
- Reproduce: a tune with `%%MIDI drum d12 76 80` and `%%MIDI drumon` gives the first drum event a length of `102`, not `12`, in `setUpAudio`.

The digits of a length such as `d12` are added with `num = num*10 + event[k]`. `event[k]` is a string, so `+` concatenates: `0*10 + "1"` is `"01"`, then `"01"*10 + "2"` is `"102"`. A single digit (`d2`) works, because `0*10 + "2"` is `"02"`, which multiplies as 2. The fork keeps this with a cast.

## Tablature: a warning with existing warnings throws `Cannot read properties of undefined (reading 'push')`

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `setError` in `src/tablatures/abc_tablatures.ts`
- Reproduce: render a tune that already has warnings with `tablature: [{instrument: 'banjo'}]`. Not run; found by reading.

`setError` pushes to `tune.warning` when `tune.warnings` already exists. There is no `warning` field, so it throws. Without earlier warnings it sets `tune.warnings` correctly. The fork keeps this with a cast.

## Tablature: `firstStaffOnly` throws for a staff without tablature

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `layoutTablatures` in `src/tablatures/abc_tablatures.ts`
- Reproduce: render two lines of music with `tablature: [{instrument: '', firstStaffOnly: true}]`. Not run; found by reading.

An empty `instrument` leaves a `null` placeholder in the tablature list. From the second staff line on, `layoutTablatures` reads `tabs[kk].params` for every entry without checking for `null`. The first loop in the same function does check. The fork keeps this with a cast.

## Tablature: `hideTabSymbol` adds `undefined` to the voice, and `height` is never set

- Status: open
- Affects: upstream 6.7.3 (`clank-fork-point`) and the fork alike, `buildTabAbsolute` in `src/tablatures/render/tab-absolute-elements.ts`, `setRelative` in `src/tablatures/instruments/string-tablature.ts`
- Reproduce: render with `tablature: [{instrument: 'violin', hideTabSymbol: true}]`. Not run; found by reading.

With `hideTabSymbol`, `buildTabAbsolute` creates nothing and returns `undefined`, which the caller adds to the tablature voice's children. Separately, `StringTablature.setRelative` copies `this.height` to the bar's relative element, but `StringTablature` has no `height`, so the bar height becomes `undefined`. A rest with grace notes also adds them to the element of the previous note, through a function-scoped variable (`abs`), or throws without a previous note. The fork keeps all three.

## Synth: changing `soundFontUrl` keeps playing the old soundfont

- Status: fixed in the fork, [`1c91d425`](https://github.com/bno84/abcjs-clank/commit/1c91d425). Reported upstream as [#906](https://github.com/paulrosen/abcjs/issues/906).
- Affects: upstream 6.7.3 (`clank-fork-point`), `src/synth/sounds-cache.js`
- Reproduce: `pnpm test --grep "changed soundFontUrl"` on the commit before the fix.

Decoded notes are cached in one module-global object keyed by instrument and note name only. Once a note is cached, `init` with another `soundFontUrl` finds it and never loads the new font's version. The fork keeps one cache per soundfont URL.
