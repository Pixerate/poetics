# 0032. A revert is a new version, and may repeat an earlier content hash

- Status: Accepted (2026-12-03)
- Date: 2026-12-01

## Context

`checkStore` (run by `pnpm validate`) rejected any version whose
`contentHash` appeared earlier in the unit's history, except the rehash after
an adapter rule change ([ADR 0024](0024-rehash-after-rule-changes.md)). Code
is often reverted: a regression is fixed by putting back what was there
before. When `formatPrice` goes from `/ 100` to `/ 1000` and back, its third
version has the same normalised syntax tree as its first, so the same `b3:`
hash. `poetics index` recorded that version, `poetics verify` passed, and
`pnpm validate` failed with `versions[2] repeats contentHash b3:…`. Any agent
fixing such a regression with Poetics left a store that CI rejects. The eval
harness's regression task ([ADR 0031](0031-eval-tasks-and-agent-protocol.md))
hit exactly this.

Options considered:

- **Keep the rule, and have `poetics index` record a revert differently**:
  point back at the earlier version instead of appending, or perturb the
  hash. Pointing back rewrites history, which is append-only. A hash that is
  not the code's breaks drift detection, which compares the latest version's
  hash with the code's.
- **Allow a repeat only with lineage or a field naming the earlier version.**
  More to write and check, for a fact the hashes already show: the earlier
  version with the same hash is the one it reverts to.
- **Forbid only a repeat of the version straight before.** That repeat means
  no code changed, which is not a version (apart from the ADR 0024 rehash). A
  repeat further back is a real change: the code changed, then changed back,
  and each step has its own rationale.

## Decision

A version may repeat the `contentHash` of any version before it except the
one it directly follows; repeating that one is still an error unless it is
the ADR 0024 rehash. The same holds in `prehistory`, which reconstructs git
history and so meets reverts too. A revert is recorded like any other edit:
its change class, rationale and links say why the code went back.

Where code looks a version up by `contentHash`, it takes the latest version
with that hash, since that is the code as it is now:

- a note anchored at a hash stays confirmed when the code is reverted to it,
  in `pnpm validate` and `poetics_verify` alike;
- `linkedSignals` lists each version that links an issue, rather than
  collapsing versions that share a hash.

## Consequences

- `poetics index`, `poetics verify`, `pnpm poetics:check` and
  `pnpm validate` agree on reverts.
- The version chain is still checked by `parent`: each version's parent is the
  `contentHash` of the one before, so a revert's parent is the code it
  replaced, not the version it reverts to.
- `contentHash` alone no longer identifies a version within a unit. The
  `(uid, contentHash)` wording in `docs/plan.md` now says a version is
  identified by its place in the unit's list. The union merge driver planned
  in [ADR 0002](0002-hybrid-json-sqlite-store.md) must not union versions by
  `contentHash` alone; it can match on hash, parent and commit, or on
  position.
- [ADR 0010](0010-removed-versions.md)'s removed sentinel is unaffected: a
  removed version is always last, so its hash cannot repeat after it.
