---
"@poetics/store": patch
"@poetics/mcp": patch
---

Accept a version that reverts code to an earlier one: `checkStore` now only rejects a version that repeats the `contentHash` of the version straight before it, so `pnpm validate` agrees with `poetics verify` on reverts. Notes anchored at a hash stay confirmed when the code is reverted to it, and `linkedSignals` lists every version that links an issue (ADR 0032).
