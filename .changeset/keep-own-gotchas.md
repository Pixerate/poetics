---
"@poetics/store": minor
"@poetics/cli": patch
"@poetics/mcp": patch
---

Never overwrite a `GOTCHAS.md` that Poetics did not generate. `poetics_record_note` and `poetics gotchas` replaced a hand-written file with the generated one; both now leave it alone and say so. The store exports `syncGotchas`, the one function that writes the file.
