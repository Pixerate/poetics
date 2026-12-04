---
"@poetics/cli": minor
---

`poetics index` ends a dry run with the whole command that records it: the dry run's own arguments plus `--write`, and `--rationale "<why>"` when a version needs one. A plan with nothing to write says "Nothing to record". `formatIndexPlan` takes the dry run's arguments, and `indexWriteCommand` is exported.
