# 0037. `poetics index` keeps stored docs in step with the doc comment

- Status: Accepted
- Date: 2026-12-07

## Context

A unit's `docs` were copied from its doc comment only when `poetics index` or
backfill created the unit. Later edits to the comment never reached the store,
so 69 units in this repository had stored docs their comments had moved past,
and each had to be settled by hand. Doc comments never change a content hash
([ADR 0014](0014-rehash-versions.md)), so a docs-only edit records no version
and nothing else noticed it.

[ADR 0001](0001-text-is-source-of-truth.md) says the code wins when it and the
store disagree. [ADR 0035](0035-set-docs-writes-source.md) ties stored docs to
the version they were written against (`docsAgainst`), and
[ADR 0036](0036-docs-sync-fills-gaps.md) has `poetics docs sync` write stored
docs only where the code has no comment.

## Decision

`poetics index` plans a docs update for every unit it finds in the code, moved
or not, whose doc comment has words its stored docs do not:

- The store takes the comment, and `docsAgainst` becomes the content hash the
  unit has once the plan is written: the comment is taken as written for the
  code it sits on. The update is applied after the plan's versions.
- It needs no version and no rationale, like a test link or a
  reclassification. The plan lists it (`docs`, "redocumented").
- A unit whose code has no doc comment keeps its stored docs, for
  `poetics docs sync` to write in. Only words count: rewrapping is no change.
- A new unit's docs get `docsAgainst` too, set to its first version.
- `declareLineage` writes no docs: they wait for `poetics index`, which records
  any code change they would be written against.

## Consequences

- Stored docs follow the code without anyone settling them, and the
  `differs` kind of stale docs only appears between edits and the next index.
- An interface change whose comment was left alone keeps its old
  `docsAgainst`, so `poetics verify`'s `stale-docs` warning still fires; one
  whose comment was edited with it does not.
- Updating a comment in the code is now enough to update the docs; agents can
  still use `poetics_set_docs` to write both at once.
