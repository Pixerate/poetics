---
"@poetics/cli": minor
"@poetics/store": minor
"@poetics/testlink": patch
---

`poetics verify` reads recorded test runs (ADR 0040, ADR 0041). A fresh passing run clears `unverified` without a changed test, a recorded failure is reported even when a test changed, and evidence that matches no current code is reported as `stale-evidence`. The new `policy.requireEvidence` setting makes `unverified` an error that only a recorded pass clears. `@poetics/testlink` now records a file that did not load against units linked to a test in it by name.
