---
"@poetics/adapter-typescript": minor
"@poetics/cli": minor
"@poetics/mcp": patch
---

Link tests that are not beside the code. `poetics index` now links a unit with no test beside it to every test file in its package that uses it, such as those in a `test/` folder. To link the tests of an existing store, run `poetics index --write --since <ref>` with a ref from before they were written. Relative imports with no file extension now resolve in ES modules too, so uses through them are no longer missed.
