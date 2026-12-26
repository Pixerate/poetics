# 0054. An adapter can name the command that runs its language's tests

- Status: Accepted
- Date: 2026-12-26
- Extends: [ADR 0042](0042-which-tests-a-change-needs.md)

## Context

`test.command` is one command for the whole repository, and is given the test
files to run. Since [ADR 0053](0053-swift-tests-are-linked-through-the-adapter.md)
those can be Swift files. Vitest ignores Swift files when other files match, so a
change could pass with its Swift tests never run. `swift test` takes no file
names at all.

The two languages also differ in where their tests can run. Those of a SwiftUI
package need a Mac, so a change to TypeScript should not start them.

Options considered:

- **Leave it to a script** in `test.command` that sorts the files. Every project
  would write the same one, and it could not tell which language needs its whole
  suite.
- **Choose Swift tests with `swift test --filter`.** It selects by type and method
  name, not file. A name that matches nothing passes with nothing run, and most of
  the time goes on building, which it does not shorten.
- **A command for each adapter.**

## Decision

**An adapter's config entry can have a `test.command`, which runs every test of its
language:**

```json
{ "name": "swift", "command": ["poetics-swift"], "include": ["**/*.swift"], "test": { "command": ["swift", "test"] } }
```

- **It is given no file names,** and runs when the change needs any test the adapter
  reads. `test.command` no longer sees those files.
- **Reasons to run a whole suite stay with their language.** Code no linked test
  reaches, or a use that cannot be resolved, runs only the tests of that code's
  language. So does a file outside the code in scope that one adapter reads, such as
  `Package.swift`.
- **Any other file runs them all,** since nothing says which it matters to.
- **Every command runs, even after one fails,** so that one run shows every failure.
- **`poetics evidence recheck` and the pre-push hook run it too.** Nothing records
  evidence for these tests, so a re-check always runs them.
- **An adapter without one works as before:** its test files go to `test.command`.

`poetics test --json` lists these runs under `adapters`.

## Consequences

- A repository with only Swift needs no `test.command`. One with other code does: a
  change to a shared file stops and asks for it, rather than passing on the Swift
  tests alone.
- A change to a shared file such as `package.json` runs the Swift tests too, which
  fails on a machine that cannot. `test.ignore` can name files that matter to no
  test, but not files that matter to only one language.
- `policy.requireEvidence` cannot be met for Swift units until something records
  their runs.
