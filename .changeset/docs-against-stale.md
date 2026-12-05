---
"@poetics/core": minor
"@poetics/cli": minor
"@poetics/mcp": minor
---

Docs left behind by an interface change are flagged (ADR 0035). `poetics verify` warns `stale-docs` when an `interface` version follows the version a unit's docs were written against (`docsAgainst`, or the unit's first version when it has none). `poetics_verify` lists those docs under `staleDocs` with `reason: "interface-changed"`, and docs that differ from the code's with `reason: "differs"`. `@poetics/core` exports `docsOutdated`.
