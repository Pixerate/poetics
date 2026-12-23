---
"@poetics/mcp": minor
"@poetics/cli": minor
---

`poetics_unit` takes `verified` from recorded test runs, by the same rules as `poetics verify`, instead of from `verifiedAgainst`, which nothing writes (ADR 0040). A new `verification` field gives the unit's state: `verified`, `failing`, `stale` or `none`. `currentHashes` now takes a `CodeView` rather than building one.
