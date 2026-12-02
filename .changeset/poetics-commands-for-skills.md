---
"@poetics/cli": minor
"@poetics/store": minor
---

`poetics verify` now validates `.poetics/` against the JSON Schemas and store rules, using the schemas `@poetics/store` now ships. New `poetics uid [count]` and `poetics gotchas [--check]` commands replace this repository's scripts, so the skills name only `poetics` commands (ADR 0033).
