---
"@poetics/adapter-typescript": minor
"@poetics/cli": minor
"@poetics/mcp": patch
"@poetics/testlink": patch
---

A recorded test run no longer verifies a unit after an edit to private code in its file, or to an exported constant or class it can import (ADR 0045). Runs recorded by an earlier version look stale: record them again, or delete them with `poetics evidence prune --write`. The TypeScript indexer's result now includes what each file imports.
