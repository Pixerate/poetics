# 0042. `poetics test` runs the linked tests a change reaches, or everything when it cannot tell

- Status: Accepted (2026-12-23)
- Date: 2026-12-23

## Context

[ADR 0040](0040-test-evidence.md) plans a `poetics test` that "runs the tests
linked to the units a change reaches, and the whole suite when those units have
unresolved uses". That leaves open what counts as changed, and what to do about
code and files the graph does not hold:

- A unit's hash does not cover private code beside it, such as an unexported
  constant it reads.
- An exported constant or class is not a unit, so nothing records who uses it.
  In this repository, 23 of 96 files in scope export one.
- A test helper, fixture, build config or lockfile can affect any test.

Selecting too few tests is worse than too many: it passes a broken change.

## Decision

- **Every unit in a changed file counts as changed.** The tests are those linked
  to these units and to everything that depends on them, plus the test files
  that changed themselves.
- **The whole suite runs, and `poetics test` says why,** when:
  - code outside a file's units changed, and the file exports something that is
    not a unit, or has no units;
  - a file outside the code in scope changed, unless it is a test file or matches
    `test.ignore` (Markdown by default). The store's own files are ignored, except
    `config.json`;
  - no linked test reaches a changed file that has units;
  - a unit the change reaches has a use the indexer could not resolve.
- **The project's own command runs the tests:** `test.command`, run without a shell
  from the repository root, with the test files as its last arguments, or none for
  the whole suite. Poetics has no default, since it does not choose a runner.
- **It only runs tests.** To record evidence, the command includes the reporter.

## Consequences

- A change to one function runs a handful of test files: the median here is 5 of
  74. A change that also touches a fixture or a dependency runs everything.
- **It is a fast check while working, not a replacement for CI.** It misses a test
  that uses the changed code but is linked to no unit the change reaches, and code
  with no unit, such as a class, that calls it. In this repository, 58 of 62 package
  files select every test file that imports them directly. Linking the missing tests
  (`poetics_link_test`) closes that gap.
- Files a command adapter reads ([ADR 0025](0025-out-of-process-adapter-contract.md))
  are judged by their units alone, since only the adapter can parse the rest.
