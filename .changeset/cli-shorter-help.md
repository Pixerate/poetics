---
"@poetics/cli": minor
---

`poetics help` lists one short line per command. `poetics <command> --help`, `-h` and `poetics help <command>` print that command's usage and summary and exit 0, instead of rejecting `--help` as an unknown flag. `CommandSpec` gains `brief`.
