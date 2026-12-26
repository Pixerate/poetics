# 0058. A Rust file can hold its own tests, so its adapter says what they use

- Status: Accepted
- Date: 2026-12-26
- Extends: [ADR 0053](0053-swift-tests-are-linked-through-the-adapter.md)

## Context

ADR 0053 finds test files by name and follows the edges of the units in them. Most
Rust tests have no file of their own: they are in a `#[cfg(test)] mod tests` at the
end of the code they test. That code is not a unit ([ADR 0055](0055-rust-units-include-private-code.md)),
so it has no edges.

Options considered:

- **Make test functions units,** and leave them out of the store. Every reader of an
  adapter's response would then have to tell the two apart.
- **Match names in the test module's text.** Methods share names, as in Swift.
- **Have the adapter say what each file's test code uses.** It already resolves uses.

## Decision

**A request with `tests` asks for `testUses` on each file: the keys of the units that its
test code uses directly.** An adapter that does not know the field ignores it, and one is
never sent it unasked, so old and new versions of either side work together. The protocol
version does not change.

- **Test code** is what is compiled only for tests, a file in a `tests` folder beside
  `src`, and a file that `#[cfg(test)] mod name;` declares. The calls in a macro defined in
  test code count, since many tests are made by one.
- **A file with no test in it links nothing,** so shared helpers do not, as in Swift.
  Neither do benchmarks.
- **Tests in a unit's own file come first.** When they use the unit, that file is the only
  one linked, as ADR 0048 does for a test beside the code. Otherwise it is every file of
  tests under the same `Cargo.toml` that uses it.
- **The link names the file,** which is then both code and test.
- **`poetics verify` compares the test module** with what it was, so that a change to a unit
  does not count as a change to the tests below it. Tests outside a module are taken to have
  changed whenever their file did.
- **An adapter's `test.command` still runs every Rust test**
  ([ADR 0054](0054-an-adapter-can-name-its-test-command.md)). Choosing among them would help
  little: in 25 of 27 trial edits to ripgrep and axum the change reached a use that could not
  be resolved, or code with no test, which needs them all.

## Consequences

- Units linked in the trials: 340 of 2,604 in ripgrep and 269 of 1,269 in axum. Many
  of ripgrep's tests run its program, which links nothing.
- Checked against rust-analyzer, about 98% of the links are right in ripgrep, axum
  and Helix, and 86%, 84% and 92% of those it finds are made.
- Examples in doc comments run as tests, but are not linked.
- A file whose name says it holds tests, such as `tests.rs`, is a test file in
  `poetics test` too.
- Stores made before this are linked with `poetics index --write --since <ref>`, as in
  ADR 0048.
- A run of Rust tests is still not recorded as evidence.
