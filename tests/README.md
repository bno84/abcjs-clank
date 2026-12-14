# Automated Tests

The tests are browser-based Mocha suites, loaded by `tests/all.html`. The page
imports the library sources, which are partly TypeScript, so it needs a server
that strips the types. To run the tests in a browser, start Vite's dev server
with `pnpm exec vite` and open <http://localhost:5173/tests/all.html>.

To run just some of the tests, use the query parameter:
```
?grep=test-name
```
where `test-name` is any part of the test name. All the tests that match will be run.

## Running headless

```shell
pnpm test                     # the whole suite
pnpm test --grep triplet      # only matching tests
pnpm test --json              # machine-readable result
```

`tools/run-tests.mjs` serves the repository root through Vite (`serveVite` in
`tools/browser/index.mjs`), runs `tests/all.html` in
headless Chromium and prints a summary. Install the browser once with
`pnpm exec playwright install chromium` (add `--with-deps` on Debian/Ubuntu for its system libraries).

### Known failures

`tests/known-failures.txt` lists the full titles (suite path + test) of failures
that already existed upstream at the fork point. The runner exits non-zero only
for failures that are not listed, or when the runner errors or no tests run.
Listed tests that now pass are reported as "fixed"; remove them from the file.
`--update-baseline` rewrites the file from a full run; use it deliberately and
review the diff.

## Linting

`pnpm lint` also covers the tests. They are linted as classic browser scripts
that share one global scope, with Mocha, Chai and `abcjs` as globals. A helper
from `helpers.js` used in another file needs a `/* global name */` comment there.

## Comparing versions

To check that a change keeps behaviour the same as another version (by default
the fork point), use the oracle: `pnpm corpus`. See
[tools/oracle/README.md](../tools/oracle/README.md). Its corpus in
`tests/oracle-corpus/` is generated from these tests, plus frozen entries from
the removed demo pages.
