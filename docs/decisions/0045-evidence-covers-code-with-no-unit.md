# 0045. A recorded run goes stale when code with no unit that the unit may use changes

- Status: Accepted (2026-12-24)
- Date: 2026-12-24

## Context

[ADR 0040](0040-test-evidence.md) calls a unit verified while a passing run was
recorded against its current closure hash. That hash covers units only. Edit an
unexported constant beside a function, or an exported one it imports, and the
function's old run still verified it. `poetics test`
([ADR 0042](0042-which-tests-a-change-needs.md)) and the CI re-check
([ADR 0043](0043-what-ci-re-checks.md)) already allow for such code;
`poetics verify`, `poetics_unit` and context packs did not.

Options considered, with the share of units that one merge makes stale, over the
21 of this repository's last 28 merges that changed code:

- **Compare `tree`, as the re-check does.** Exact, but any edit to any file, or any
  merge, makes every run stale.
- **Count code with no unit against every unit,** as `poetics test` does when it runs
  the whole suite. 12 of the 21 merges made every unit stale, mostly for an edit to
  a file that nearly nothing imports. A warning that common is ignored.
- **Count it only against units that can reach it through imports.** At most 10% of
  units, against 6% before, and usually under 5%.
- **Resolve each use of such code to its declaration.** More exact still, but it
  changes what the indexer records for every unit.

## Decision

The closure hash in evidence, and the one it is compared with, also covers:

- **the rest of the unit's own file:** private code, exports that are not units, and
  imports, since pointing one at another file changes what the unit uses;
- **the same for every file it can reach through imports whose exports are not all
  units,** or which has no units. The search passes through such files and through
  re-exports, and stops at a file of nothing but units, whose own closures cover
  what they use.

Comments and formatting do not count. The hash is computed from the code, not the
store, so recording a unit does not make a run stale. The schema does not change.

## Consequences

- Runs recorded by an earlier version look stale. Record them again, or delete them
  with `poetics evidence prune --write`.
- An edit to one private helper asks for a new run of every unit in its file, some of
  which may not use it. That is the safe side to err on.
- **It still misses** test helpers and fixtures, files out of scope, a use the indexer
  could not resolve, a unit that only code with no unit uses (such as a constant
  computed by calling one), and private code in files a command adapter reads.
  `poetics evidence recheck` compares every file, so CI should use that.
- The hash is not the `closureHash` of the plan's composition graph, which covers
  units only and says which units a change affects.
