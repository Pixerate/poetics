---
"@poetics/cli": minor
---

`poetics init --agents` installs the agent skills in `.agents/skills/`, points to them from `AGENTS.md` and adds the MCP server to `.mcp.json`. It never changes anything already there, and is a dry run without `--write`. `--mirror <dir>` also copies the skills to a runtime's own directory.
