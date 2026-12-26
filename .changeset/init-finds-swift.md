---
"@poetics/cli": minor
---

`poetics init` finds Swift code and sets up its adapter, `@poetics/adapter-swift`, when it is installed. Without it, `init` leaves Swift out and says how to add it, or changes nothing when all the code is Swift. The exported `Adapter` type is gone: `InitConfig` lists adapters as the config does.
