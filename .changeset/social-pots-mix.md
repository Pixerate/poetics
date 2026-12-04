---
"@poetics/cli": patch
"@poetics/store": patch
---

`poetics verify`'s warnings now say what clears each one. The no-links, unverified, repeated-rationale and callers-not-updated warnings, and the store's warning for a dependency on a removed unit, name the links or test to add, the MCP tool that records it, and when the warning may be left. When there are warnings, the summary line says they do not fail verify.
