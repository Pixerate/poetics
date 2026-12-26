---
"@poetics/store": minor
"@poetics/cli": minor
---

An adapter can name the command that runs its language's tests: `"test": { "command": ["swift", "test"] }` in its config entry. `poetics test`, `poetics evidence recheck` and the pre-push hook run it when a change needs any of those tests, and leave it alone for a change to another language's code.
