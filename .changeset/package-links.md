---
"@poetics/adapter-typescript": minor
"@poetics/cli": minor
"@poetics/mcp": minor
---

Link units across the packages of a monorepo. An import of another package in the repository now leads to its source instead of its built files, so impact, callers and affected tests cross packages, built or not. A use whose source cannot be found is listed as unresolved. The next `poetics index` may record `rehash` versions for units whose inferred types now print differently.
