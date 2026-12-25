# 0046. The CLI ships the skills, and `poetics init --agents` only adds files

- Status: Accepted; amended by [0049](0049-unedited-skills-are-updated.md): skills nobody edited are updated
- Date: 2026-12-25

## Context

A repository that adopts Poetics gets the CLI and the MCP server from npm, but
the skills that tell an agent when to use them existed only here.
`poetics init --agents` was planned to install them, with a pointer in
`AGENTS.md` and the MCP server registered
([ADR 0023](0023-agent-runtimes.md) settled where they go).

Three things were open: how the skills reach the adopting repository, what
happens to files it already has, and how the MCP server is started there.

Options considered for shipping:

- **A package of their own, `@poetics/skills`,** as the plan said. It could be
  released alone, but the skills name the CLI's commands and flags
  ([ADR 0033](0033-skills-name-only-poetics-commands.md)), so skills from one
  version with a CLI from another can tell an agent to run what is not there.
- **Inside `@poetics/cli`,** copied from `.agents/skills/` at build time, as
  the store ships its schemas. The skills always match the CLI that installs
  them.

Options considered for a skill the repository already has, when it differs:

- **Overwrite it.** Upgrades are easy, and local edits are lost.
- **Record a hash of each installed file,** to tell an edited skill from an old
  one. Upgrades of unedited skills would be automatic, at the cost of another
  file to keep.
- **Leave it, and say so.**

## Decision

**`@poetics/cli` ships the skills.** Its build copies `.agents/skills/` to
`packages/cli/skills/`, which is not in git. There is no `@poetics/skills`
package.

**The command only adds.** It creates missing skill files, appends a section to
`AGENTS.md` unless the file already names `poetics-orient`, and adds a
`poetics` entry to `.mcp.json` unless there is one. A skill that differs from
the CLI's is kept and listed; deleting it and running the command again takes
the CLI's. A `.mcp.json` that is not plain JSON is left alone and the entry is
printed instead. Like `poetics init`, it is a dry run without `--write`. Unlike
it, it works in a repository that already has a config.

**The skills for React and Svelte are installed only where that adapter is
configured,** since an agent reads every installed skill's description.

**Only installed packages are run.** The server entry is
`npx --no-install poetics-mcp`, and the skills say
`npx --no-install poetics`. Without the flag, `npx` in a repository that has
not installed the CLI would fetch and run whatever package holds the name
`poetics` on npm, which is not ours. The command lists the packages that are
still to be installed.

**The skills name nothing that exists only in this repository.** Links to
`docs/`, and ADR numbers, are gone from them: elsewhere the links are broken
and the numbers belong to someone else's decisions. A test keeps them out.

## Consequences

- A skill change needs a changeset for `@poetics/cli`, as it now reaches
  adopters in a release.
- After an upgrade, unedited skills are listed as different and have to be
  deleted to be replaced. If that proves a chore, recording hashes is the next
  step.
- `.mcp.json` is one convention among several. A runtime that keeps its servers
  elsewhere needs the entry copied by hand, as does a repository whose package
  manager keeps no `node_modules`.
