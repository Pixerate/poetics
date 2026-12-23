---
"@poetics/testlink": minor
"@poetics/store": minor
"@poetics/cli": minor
"@poetics/mcp": patch
---

Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.
