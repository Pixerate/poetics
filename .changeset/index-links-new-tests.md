---
"@poetics/cli": minor
"@poetics/store": patch
---

`poetics index` links a test file added or changed beside a unit that names it (`a.ts` and `a.test.ts`, `A.svelte` and `A.test.ts`), as it already did when creating a unit, and reports it as `= <unit> tests: + <file>` with a `linked` count. `IndexPlan` gains `linked`. The store's `linkTest` is implemented. The `unverified` warnings now name the sibling test path to write, instead of the `poetics_link_test` MCP tool, which is still a stub.
