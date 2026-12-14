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
