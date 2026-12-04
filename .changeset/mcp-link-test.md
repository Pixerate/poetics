---
"@poetics/mcp": minor
"@poetics/cli": patch
---

The MCP server serves `poetics_link_test`: it links a test file (and optionally a test name in it) to a unit with `"via": "explicit"`, refusing a file that is not in the repository, and returns the link and the unit's links. The `unverified` warnings from `poetics verify` offer it again as the way to link a test that is not beside its unit.
