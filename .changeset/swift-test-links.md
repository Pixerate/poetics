---
"@poetics/cli": minor
---

Swift units are linked to the test files that use them, as TypeScript units are. `poetics test` now selects those files, so a project with Swift tests needs a `test.command` that runs them.
