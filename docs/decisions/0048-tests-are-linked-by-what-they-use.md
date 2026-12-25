# 0048. Tests kept away from the code are linked by what they use

- Status: Accepted
- Date: 2026-12-25

## Context

`poetics index` linked a test to a unit only when it sat beside the unit's file
and named the unit. Many projects keep tests in a `test/` folder, named after
what they check rather than a file. In a trial on such a repository none of its
216 units got a test, so `poetics test` could choose nothing and `poetics verify`
said of every change that it had no tests.

Options considered:

- **More name patterns** (`test/a.test.ts` for `src/a.ts`). None of the trial's
  tests match one: `urls.test.ts` tests functions declared in `index.ts`.
- **Coverage from a test run.** Exact, but it needs a run, and a setup per test
  runner, before anything is linked.
- **Ask the type checker which units a test uses.**

## Decision

**A unit with no test beside it is linked to every test file of its package that
uses it.** A use is resolved by the checker, through re-exports, namespace
imports and what is taken from a dynamic import. An import alone is not a use,
and neither is a matching word.

- **The test beside a unit still comes first.** When it names the unit it is the
  only one linked, since other tests mostly use the unit on the way to their own.
- **The test must be in the unit's package**, that of the nearest `package.json`,
  for the same reason.
- **Only direct use counts.** `poetics test` already follows the graph from a
  changed unit to the units that depend on it.
- When links are made does not change: when a unit is created, and when a test is
  added or changed since the base. A link someone removed stays removed until
  that test is edited.

A relative import that TypeScript cannot resolve is now also tried by bundlers'
rules. Tests and source in ES modules often write `./price` with no extension,
which Node's rules refuse, and each was a use nobody saw.

## Consequences

- In the trial, 48 of the 71 functions and components in its published packages are
  linked. The other 23 are used by no test in their package.
- A store made before this is linked by `poetics index --write --since <ref>`,
  with a ref from before the tests. `poetics backfill --snapshot` lists what is
  missing.
- A test may be linked to a unit it only uses as a helper, so `poetics test` may
  run more than it must, never less.
- Reading what tests use takes the checker, so `index` is slower when there are
  tests to look at: about a second in the trial.
- Source imports with no extension become edges too, so a store may gain
  `rehash` versions once, as in ADR 0047.
- Tests with no `.test.` or `.spec.` in their name, and languages read by a
  command adapter, are still linked by hand.
