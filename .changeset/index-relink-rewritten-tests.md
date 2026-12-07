---
"@poetics/cli": patch
"@poetics/store": patch
---

`poetics index` finds a test written beside a moved or renamed unit at its new place and by its new name. If the unit links test files deleted since the base, the new test replaces them instead of joining a link that leads nowhere. `relinkTests` keeps links that end up the same once.
