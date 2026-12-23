---
"@poetics/cli": minor
"@poetics/store": minor
---

Add `poetics test`, which runs the tests a change affects with the command in `test.command`: those linked to the units it reaches, and the test files it changed. It runs the whole suite, and says why, when it cannot tell (ADR 0042). `--list` shows the tests without running them.
