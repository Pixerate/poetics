# 0053. Swift tests are linked by reading them with the code

- Status: Accepted
- Date: 2026-12-26
- Extends: [ADR 0048](0048-tests-are-linked-by-what-they-use.md) to command adapters

## Context

ADR 0048 links a unit to the tests of its package that use it, but only for
TypeScript. Every Swift unit was reported as having no tests, `poetics test`
could not choose any, and links had to be written by hand.

A command adapter already resolves what each unit uses. Options considered:

- **A new request in the adapter protocol** that asks what a test file uses. It
  could see everything in the file, but every adapter would have to add it.
- **Match names in the text.** Names such as `request` or `body` are common, so
  most matches would be wrong.
- **Send the tests in the same batch as the code,** and follow the edges from the
  units found in them.

## Decision

**Tests are read with the code, and a unit is linked to each test file with an
edge to it.** Test types and methods are `internal` in Swift, so they are already
units to the adapter. The protocol does not change. ADR 0048's other rules hold:
only direct use counts, and only tests of the same package.

- **A Swift test file** is one in a folder whose name ends in `Tests`, and whose own
  name ends in `Test`, `Tests`, `Spec` or `Specs`. Mocks and helpers beside the tests
  hold no tests, so changing one still runs the whole suite.
- **A Swift file's package** is the folder of the nearest `Package.swift`. An app
  target with none belongs to the repository's root.
- **Tests stay out of the store.** They are read only to find links.
- **The adapter's `include` must match the tests,** as `**/*.swift` does. The
  config's own `include` should not.

## Consequences

- Units linked in the trials: 78 of 232 in an SDK, 212 of 1093 in Alamofire, and 74
  of the 1243 in the packages of IceCubesApp that have tests.
- A use the adapter cannot resolve makes no link. Alamofire has the most, since many
  of its methods share a name, such as `request`. Link those by hand.
- A use in a test file's `private` code is missed unless it is in a type or method
  that is not private. Counting them all would have added 0, 4 and 11 links.
- `index` runs the adapter a second time when there are Swift tests to look at.
- `poetics test` now passes Swift test files to `test.command`, which `swift test`
  does not take. A project says how to run them with a script of its own.
- Other languages' adapters get the same links once their test files are recognised.
