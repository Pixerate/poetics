---
"@poetics/cli": minor
"@poetics/store": patch
---

Add `poetics evidence prune`, which deletes recorded test runs that match no current code (ADR 0040); a dry run without `--write`. `poetics verify` names it in its warnings about stale evidence.
