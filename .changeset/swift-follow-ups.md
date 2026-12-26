---
"@poetics/cli": patch
---

`poetics init` recommends installing the Swift adapter as an optional dependency, as any other kind makes `npm install` fail on Windows. `poetics test` asks for a missing `test.command` when a shared file changed and other code needs it, instead of running only an adapter's tests.
