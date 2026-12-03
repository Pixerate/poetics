# 0033. The skills name only `poetics` commands, and the store package ships its schemas

- Status: Accepted (2026-12-03)
- Date: 2026-12-02

## Context

The skills in `.agents/skills/` are written for any repository that adopts
Poetics. They told agents to run `pnpm validate`, `pnpm mint-uid`,
`pnpm gotchas` and `pnpm poetics:check`. Those are this repository's scripts,
and they run files in `scripts/`. A repository that adopts Poetics has none of
them, so an agent following a skill there hits a missing script. Writing the
eval harness showed this ([ADR 0031](0031-eval-tasks-and-agent-protocol.md)),
and the harness had to supply stand-in scripts for the arm with Poetics.

Validation had a second gap. `scripts/validate.ts` reads the schemas from this
repository's `schemas/` folder, and no published package ships them. So a
repository that installed Poetics could not check its store against the
schemas at all.

Options considered:

- **`poetics init --agents` writes the scripts** into the adopting
  repository's `package.json`. The scripts would still need code to run, so
  that code would have to ship anyway. It also ties the skills to `pnpm` and
  to script names that a repository may already use.
- **The skills name `poetics` commands, and the CLI covers what the scripts
  did.** One set of commands works in every repository, whatever its package
  manager.

## Decision

**The skills name only `poetics` commands.** Each skill that runs the CLI says
once that `poetics` is run through the package manager (`npx poetics`, or
`pnpm poetics` in this repository).

**`poetics verify` validates the store.** Before it compares the change, it
runs the store check that `scripts/validate.ts` runs: the config, lock, units
and notes against the schemas, then the rules a schema cannot express. Its
problems are findings of kind `store`, with the same severities. The plan
already gave this job to `verify` ([dogfooding](../dogfooding.md)). So
`poetics verify` replaces both `pnpm validate` and `pnpm poetics:check` in the
skills.

**`@poetics/store` ships its schemas.** The store's build copies the schema
files it validates against (`SCHEMA_FILES`) from `schemas/` into
`packages/store/schemas/`, which the package publishes. `loadBundledSchemaSet`
reads them from there. When the package is run from source in this
repository, it reads `schemas/` instead. `schemas/` stays the only copy in
git.

**Two new commands replace the remaining scripts:**

- `poetics uid [count]` prints new uids for hand-written unit and note files.
- `poetics gotchas [--check]` generates `GOTCHAS.md` from `.poetics/notes/`.
  With `--check`, it exits 1 if the file is out of date.

This repository's `pnpm mint-uid` and `pnpm gotchas` scripts now run those
commands, and `scripts/mint-uid.ts` and `scripts/gotchas.ts` are removed.
`pnpm validate` stays, because it checks only the store and needs no git
history.

## Consequences

- A repository that adopts Poetics can follow every skill with the CLI alone.
  The eval harness no longer adds scripts to the workspace in the arm with
  Poetics, so that workspace's `package.json` is the fixture's own.
- `poetics verify` now fails on an invalid store file even when the change
  recorded itself properly, so in this repository `pnpm poetics:check`
  reports some of what `pnpm validate` reports.
- The schemas a published `@poetics/store` checks against always match its
  code, because they are copied at build time.
- The MCP server's `poetics_verify` runs the same store check, and lists its
  problems as `store`. A unit file's problems are listed when its code is in
  the call's scope. Problems in the config, lock and notes, and in unit files
  it cannot read, are always listed. An error makes `ok` false.
- Skills that told agents to run `pnpm test`, `pnpm vitest` or `pnpm check`
  now refer to the repository's own test and check commands.
