---
"@poetics/mcp": minor
"@poetics/cli": minor
"@poetics/store": minor
"@poetics/core": minor
---

The MCP server serves `poetics_set_docs` (ADR 0035). It writes a unit's docs as its doc comment in the source: a TSDoc block above the declaration that keeps existing tags, or a Svelte component's `<!-- @component -->` comment. It then stores them with the new unit field `docsAgainst`, the `contentHash` of the latest version. The CLI exports `writeDocs` and `withDocComment`. The store's `setDocs` is implemented, the unit schema gains `docsAgainst`, and `checkStore` reports a `docsAgainst` that matches none of the unit's versions.
