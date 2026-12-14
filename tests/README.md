# Automated Tests

The tests are browser-based Mocha suites. Serve the repository root with any
static file server (loading the `.html` files from `file://` runs into CORS
issues) and open the `.html` file in a browser. That runs all of the tests
associated with that file. `all.html` runs the full suite.

To run just some of the tests, use the query parameter:
```
?grep=test-name
```
where `test-name` is any part of the test name. All the tests that match will be run.

## Running headless

```shell
npm test                      # or, in the dev container: just test
npm test -- --grep triplet    # just some tests
npm test -- --json            # machine-readable result
```

`tools/run-tests.mjs` serves the repository root, runs `tests/all.html` in
headless Chromium and prints a summary. The first `just` command builds the
dev image; rebuild it with `just image`. Outside the container, `npx playwright install chromium` is needed once.

### Known failures

`tests/known-failures.txt` lists the full titles (suite path + test) of failures
that already existed upstream at the fork point. The runner exits non-zero only
for failures that are not listed, or when the runner errors or no tests run.
Listed tests that now pass are reported as "fixed"; remove them from the file.
`--update-baseline` rewrites the file from a full run; use it deliberately and
review the diff.

## Comparing versions

To check that a change keeps behaviour the same as another version (by default
the fork point), use the oracle: `just oracle corpus`. See
[tools/oracle/README.md](../tools/oracle/README.md). Its corpus in
`tests/oracle-corpus/` is generated from these tests and the examples.
