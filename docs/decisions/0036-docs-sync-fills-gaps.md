# 0036. `poetics docs sync` fills gaps and never overwrites a doc comment

- Status: Accepted
- Date: 2026-12-05

## Context

The plan described `poetics docs sync` as writing stored docs into TSDoc and
`@component` comments. A unit's stored docs and its doc comment can disagree in
either direction:

- `poetics index` and backfill copy a doc comment into the store only when they
  create a unit, so a later edit to the comment leaves the store behind.
- Stored docs written by hand, or kept from code whose comment was later
  removed, may have no comment in the source at all.

Overwriting every comment with the stored text would undo edits people made in
the code, and [ADR 0001](0001-text-is-source-of-truth.md) says the code wins
when it and the store disagree. Pulling every comment into the store instead
would mark docs as reviewed against the latest version (`docsAgainst`,
[ADR 0035](0035-set-docs-writes-source.md)) when nobody looked at them.

## Decision

`poetics docs sync` writes a unit's stored docs as its doc comment only where
the code has none, with the writer `poetics_set_docs` uses: the text is read
back with the adapter and nothing is written unless it reads as the stored
docs. It never changes a doc comment the code has, and never changes the store.

- Units whose doc comment differs from their stored docs are listed (`differs`)
  for a person or `poetics_set_docs` to settle.
- Units are skipped, with why, when their code cannot be found, their file is
  read only by an out-of-process adapter, their docs were written against an
  earlier interface (`docsOutdated`), or the comment would not read back.
- Without `--write` it is a dry run. It exits 1 while anything differs or is
  skipped.

## Consequences

- Running it is always safe: the only text it adds is a comment where there
  was none.
- Settling a difference stays a choice made per unit, with `poetics_set_docs`
  or by hand.
- Units whose docs predate `docsAgainst` are written as they are; the
  `stale-docs` warning in `poetics verify` still catches interface changes
  after them.
