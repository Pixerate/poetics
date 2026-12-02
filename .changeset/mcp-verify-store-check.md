---
"@poetics/mcp": minor
---

`poetics_verify` now checks `.poetics/` against the schemas and store rules, like `poetics verify`. It lists the problems as `store`, and an error makes `ok` false. A unit file's problems are listed when its code is in scope (ADR 0033).
