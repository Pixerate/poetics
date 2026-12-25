---
"@poetics/cli": minor
---

Update installed skills nobody edited. After an upgrade, `poetics init --agents --write` replaces skill files that are still as an earlier version shipped them, in `.agents/skills/` and any copy in `.claude/skills/`, and keeps the ones you edited. `poetics verify` warns when installed skills are out of date.
