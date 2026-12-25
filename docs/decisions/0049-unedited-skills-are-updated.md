# 0049. Installed skills nobody edited are updated, known by the hashes of shipped versions

- Status: Accepted
- Date: 2026-12-25

## Context

[ADR 0046](0046-the-cli-ships-the-skills.md) had `poetics init --agents` keep
every skill that differs from the CLI's, since it could not tell an edited skill
from an old one. In a trial, the first upgrade that changed a skill listed it as
kept though nobody had touched it. Until someone deletes such a file, agents
follow instructions written for another version. Nothing said so, either, unless
the command was run again.

Options considered for telling them apart:

- **Record a hash of each installed file in the repository,** as ADR 0046
  suggested. One more file to keep there, and it knows nothing of skills already
  installed.
- **Put a version in each skill's front matter.** An edit does not change it, so
  it cannot show that a file is unedited.
- **Ship the hash of every version with the CLI.** Nothing is added to the
  repository, and skills installed by any earlier release are known.

## Decision

**The CLI ships `skill-versions.json`,** the hash of every version of every skill
file. An installed file that matches one is as Poetics wrote it, and
`poetics init --agents --write` replaces it with this version's. A file that
matches none was edited, or is newer than the CLI, and is kept and listed as
before. Line endings are ignored.

- `pnpm skills` adds the current hashes and `--check` fails without them, so a
  skill cannot change without being listed. Hashes are only ever added. The first
  were read from the packages published to npm.
- A copy in `.claude/skills/` is updated too, without `--mirror`, but nothing is
  added there. Other mirrors are updated when `--mirror` names them.
- Files are judged one at a time: an edited `SKILL.md` does not hold back its
  `reference.md`.

**`poetics verify` warns once when installed skills are out of date,** and names
the command. Upgrading the package writes nothing by itself: the update is a
change to the repository, for someone to run and review.

This replaces the part of ADR 0046 that says the command only adds.

## Consequences

- An upgrade that changes skills shows up as one warning and one command.
- Someone who deliberately stays on an old skill has to edit it, by as little as a
  comment, for it to be left alone.
- The `AGENTS.md` section and the `.mcp.json` entry are still never changed.
- A skill that a later version drops is not removed. None has been so far.
