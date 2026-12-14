# Oracle: compare two versions of the library

The oracle renders the same ABC with two versions of abcjs-clank in headless
Chromium and reports exactly what differs. Use it to prove that a refactor
changes nothing, to see what a bug fix changes and nothing more, and to see what
a new upstream commit would change before backporting it.

- **Side A** defaults to the working tree, uncommitted changes included.
- **Side B** defaults to `clank-fork-point` (upstream 6.7.3).
- Either side can be `worktree` or any git ref (`--a REF`, `--b REF`).
  Refs are exported with `git archive` (`index.js`, `version.js`, `src/`) into
  the ignored `.cache/oracle/<sha>/`. HEAD and the working tree are never touched.

Each side's `index.js` and `src/` are bundled with esbuild (`sides.mjs`), so any
ref works without its own build: the native ESM working tree as well as older
CommonJS refs such as `clank-fork-point` and `v0.1.0`. Exported refs get an empty
`package.json`, so this repository's `"type": "module"` does not apply to them.

## Examples

```shell
pnpm oracle --abc 'X:1\nK:G\nGABc dedB|]'            # inline; \n is turned into newlines
pnpm oracle path/in/repo/tune.abc                      # files, relative to the repository root
cat ~/tune.abc | pnpm oracle -                         # stdin
pnpm corpus                                     # the whole regression corpus
pnpm corpus --filter tablature --text           # part of it, as a human summary
pnpm corpus --b upstream/main                   # what is new upstream
pnpm corpus --a HEAD~1 --b worktree             # a refactor, before and after
pnpm oracle --abc '…' --options '{"visualTranspose":2}' # also compares strTranspose(…, 2)
pnpm oracle --abc '…' --options '{"tablature":[{"instrument":"violin"}]}'
pnpm oracle --abc '…' --channels parse,audio --max-diffs 30
pnpm corpus --png tmp/oracle --dump tmp/oracle  # screenshots and raw data of differing entries
pnpm oracle --help
```

Exit codes: `0` everything same, `1` something differs, `2` error (bad arguments,
unknown ref, a side that does not load).

## Channels

Each channel is normalized for determinism and compared on its own.

| Channel     | What                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------- |
| `parse`     | Parsed tune objects (`renderEngine` without rendering, as `parseOnly` did): sorted keys, render and DOM fields dropped, repeated objects as `"[ref $.path]"`. |
| `warnings`  | Parser warnings per tune.                                                                    |
| `layout`    | SVG size per tune, and the bounding box (0.1 px) of each selectable element, keyed `t<tune>/<el_type>@<startChar>-<endChar>`. |
| `svg`       | Every SVG node as one line: sorted attributes, ids stripped, numbers rounded to 0.1. Line-diffed. |
| `audio`     | `setUpAudio` notes sorted by start (pitch, start, duration, volume, instrument, track), other events, and a hash of the MIDI file bytes. |
| `timing`    | `TimingCallbacks` note timings (milliseconds, measure, startChar, position).                  |
| `transpose` | `strTranspose` output; only with `--transpose N` or a non-zero `options.visualTranspose`.    |

`--options` goes to `renderAbc`, `renderEngine` (for parsing), `setUpAudio` and `getMidiFile`.
`abcjs.signature` and the version are never compared.

## Reading the output

One input:

```json
{"same":false,"a":{"ref":"worktree","sha":"0270a8be…","dirty":true},"b":{"ref":"clank-fork-point","sha":"dfdc2234…"},
 "input":{"name":"inline","chars":51},
 "channels":{"parse":{"same":true},"layout":{"same":true},
  "audio":{"same":false,"diffCount":3,"diffs":[{"path":"[0].sequence.notes[0].volume","a":110,"b":105}, …]}},
 "elapsedMs":180}
```

- `diffs` lists the first `--max-diffs` differences (10, or 3 with several inputs); `diffCount` is the total.
  For `svg` and `transpose` one diff is one changed block of lines, and `path` is the
  first changed node (`t0/svg:0/g:1/g[note]:4`, with `data-name` in brackets) and its line.
- Values longer than 160 characters are cut with `…(+N chars)`. `"(missing)"` means one side has no such key.
- `{"error": "…"}` as a value means that side threw. A channel that failed the same way on
  both sides is `same`, with the message in `error`: the input does not exercise it.
- `a.dirty` is true when the working tree has uncommitted changes in `index.js`, `version.js` or `src/`.

Several inputs (corpus mode or several files) give `totals`, per-channel `differ` counts,
`failedOnBoth` entry names, and `differing` with the diffs of the first `--max-entries`
entries; the rest are named in `moreDiffering`.

`--text` prints the same as a readable summary. `--png DIR` writes a side-by-side
screenshot per input (only differing ones with several inputs). `--dump DIR` writes
each side's full normalized data as `<name>.a.json` / `<name>.b.json` to diff with other tools.
Write those into `tmp/`, which is ignored.

## Corpus

`tests/oracle-corpus/*.abc` holds every ABC string found in `tests/**/*.test.js`
(string literals and `+` concatenations with an `X:` or `K:` line), deduplicated,
with stable names; `SOURCES.tsv` maps names to their origin. It is committed so
results are comparable across commits. After changing tests, regenerate it with
`pnpm oracle corpus-update` and review the diff. The whole corpus runs in one
browser in about 4 seconds.

`corpus-update` keeps entries whose source file no longer exists, unchanged and
under the same name, unless a test now contains the same ABC. This preserves the
`examples-*` entries, which came from the demo pages in the removed `examples/`.
To drop such an entry on purpose, delete its `.abc` file and its `SOURCES.tsv` line.

## Caveats

- Corpus entries run with default options (or one `--options` for all). Tests that
  rely on options, such as tablatures, are only exercised with matching `--options`.
- `layout` only covers selectable elements (notes, rests, bars, clefs, signatures and the like);
  text and other decorations show up in `svg`.
- Array diffs are index-aligned: one inserted note shifts every later index.
  Look at the first diff, or `--dump` and diff the files.
- Text measurement depends on the browser and its fonts. Both sides render in the same browser,
  so a comparison is fair, but don't compare raw output across machines.
- The sides are loaded from source, not from `dist/`; build problems are out of scope.
