---
"@poetics/adapter-typescript": minor
"@poetics/cli": minor
---

Warn when dependencies are not installed. `poetics index`, `init` and `backfill --snapshot` now name packages the code imports that are missing, since types from them are unknown and interface changes recorded without them may be wrong. Once they are installed, files indexed without them are read again instead of being answered from the cache.
