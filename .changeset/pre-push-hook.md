---
"@poetics/cli": minor
---

Add `poetics hook pre-push`, a git hook that stops a push when the change is not recorded or a test it needs fails (ADR 0044), and `poetics hook install`, which writes it to `.git/hooks` without replacing another hook. Tests known to pass on exactly the same files are not run again.
