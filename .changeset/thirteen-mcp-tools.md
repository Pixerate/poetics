---
"@poetics/mcp": minor
---

The MCP server serves thirteen tools, not fifteen (ADR 0039). `poetics_unit` returns each linked test with `verified`, and takes `history`, a number of the newest versions to include, so `poetics_tests_for` and `poetics_history` are retired. `poetics_verify` is renamed `poetics_status`, with the same report, and its description says it is not the check that a change is recorded, which is `poetics verify`.
