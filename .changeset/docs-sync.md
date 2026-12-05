---
"@poetics/cli": minor
---

Add `poetics docs sync [--write]`: writes each unit's stored docs as its TSDoc or `@component` comment where the code has none, lists units whose comment differs from the stored docs, and never overwrites a comment (ADR 0036). Exports `planDocsSync`, `applyDocsSync` and `formatDocsSync`.
