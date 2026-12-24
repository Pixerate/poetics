---
"@poetics/cli": minor
"@poetics/core": minor
"@poetics/store": minor
"@poetics/testlink": minor
---

Add `poetics evidence recheck` for CI (ADR 0043). It runs the tests a change needs that no recorded run shows passing on exactly the same files, runs a random sample of the others again, and fails if any result is not as recorded. `policy.recheck` sets the sample and the paths that always run. Evidence gains an optional `tree`, one hash of every file that may affect a test, and the Vitest reporter writes to `POETICS_EVIDENCE_DIR` when it is set.
