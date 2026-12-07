---
"@poetics/cli": minor
---

`poetics index` keeps stored docs in step with the doc comment: when a unit's comment has words its stored docs do not, the plan's new `docs` entries update them, with `docsAgainst` set to the version the plan records, and no version or rationale needed (ADR 0037). New units get `docsAgainst` too. The summary line gains a "redocumented" count.
