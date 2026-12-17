# 0039. The MCP server serves thirteen tools, and `poetics_verify` becomes `poetics_status`

- Status: Accepted (2026-12-10)
- Date: 2026-12-10

## Context

[ADR 0038](0038-fewer-mcp-tools.md) set out to cut the per-turn cost of the
MCP tool list, about 2.8K tokens a turn with gemini-cli, by retiring three
tools that repeat another. Its measurements stand. One of its premises does
not: it said `poetics_verify` repeats `poetics verify`, and on that basis
retired the MCP tool in favour of a CLI `--scope` flag.

The two answer different questions:

- **`poetics verify`** (the CLI) asks whether a change is recorded. It looks
  only at what changed since a ref: code that does not match the store,
  history that was rewritten, versions with no links, stale docs after an
  interface change, TODOs with no reference and assumptions with no check
  that the change adds, and the store's own files.
- **`poetics_verify`** (the MCP tool) reports the state of a path scope,
  changed or not: units whose code moved on from their latest version, code
  with no unit, units whose code is gone, docs whose words differ from the
  doc comment, notes whose units changed since they were checked, units with
  no linked tests, uses the graph could not resolve, and the store's files.

Retiring the MCP tool would lose that report, which `poetics-review` uses,
and a `--scope` flag would not restore it, since the CLI checks only changed
files. Moving the report into the CLI means moving the code view, impact
graph and index it is built from out of `@poetics/mcp`, which depends on
`@poetics/cli`, not the reverse.

The double calls ADR 0038 measured are real all the same: in 16 of 18 eval
runs, the agent called `poetics_verify` and `poetics verify` together right
after `poetics index --write`. The shared name is the likely cause. Agents
read the MCP tool as the same check, run through another door.

## Decision

This record supersedes ADR 0038.

**`poetics_verify` is renamed `poetics_status`.** Its result is unchanged.
Its description says what it reports, and that whether a change is recorded
is `poetics verify`'s question, not its own.

**The server stops serving `poetics_tests_for`.** `poetics_unit` returns each
linked test with `verified`, whether the test was recorded against the
unit's current version, which was the only thing `poetics_tests_for` added.
Whether linked tests pass stays planned, as a field of `poetics_unit`.

**`poetics_history` becomes `poetics_unit` with `history`,** a number of
versions. `poetics_unit` then also returns that many of the newest versions,
with change class, rationale and provenance, newest first, as
`poetics_history` with `limit` did.

**`poetics verify` gains no `--scope`.** The skills that named the retired
and renamed tools name their replacements. The tools test caps the
serialized tool list at its new size.

The plan's rule that every capability is an MCP tool stays as it was: no
capability leaves the MCP server.

## Consequences

- Two fewer tools, about 2/15 of the list's 2.8K tokens a turn, or about
  13K tokens a run. That is under 1% of a run with Poetics: the eval cannot
  see it.
- Whether the rename stops the double verify calls is untested. If it does,
  it saves about 1.7 calls a run, about 55K tokens at the eval's median
  context size. The next eval run should count `poetics_status` calls
  against the 1.72 calls a run that `poetics_verify` had.
- Clients that call `poetics_verify`, `poetics_tests_for` or
  `poetics_history` by name get "Unknown tool" and need updating: a `minor`
  change to `@poetics/mcp`. Nothing outside this repository is known to call
  them.
- If the double calls continue, the next step is ADR 0038's: move the scope
  report into the CLI as `poetics verify --scope`, and retire the MCP tool.
  That move is a refactor across packages, and it needs its own record.
