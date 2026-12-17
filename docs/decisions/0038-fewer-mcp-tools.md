# 0038. The MCP server serves twelve tools, not fifteen

- Status: Superseded by [0039](0039-thirteen-mcp-tools.md)
- Date: 2026-12-10

## Context

Every tool the MCP server lists is sent to the model again on every turn,
whether the agent calls it or not. The eval tasks
([ADR 0031](0031-eval-tasks-and-agent-protocol.md)) measure what that costs.
With gemini-cli 0.62.0 on the eval fixtures, the first request of a run
with Poetics carries about 15.8K input tokens, against 11.0K without. A run
with Poetics takes about 36 turns.

To split that gap by source, we sent one prompt that calls no tools
("Reply with the single word OK") to copies of one workspace, taking one
Poetics source away at a time:

| Source | Input tokens on the first request |
| --- | --- |
| The 15 MCP tool definitions | 2,810 |
| The skill listing (names and descriptions of 9 skills) | 1,450 |
| `.poetics/` in the workspace's file listing | 250 |
| The Poetics section of `AGENTS.md` | 120 |
| **Total** | **4,630** |

The tool definitions are the largest part, about 190 tokens a tool. That is
more than their length suggests, because the runtime adds its own wrapping
to each tool. Over 36 turns they cost about 100K tokens a run, about 8% of
what a run with Poetics costs. Shortening the descriptions earlier (10.2K
to 7.1K characters) saved about 600 tokens a turn. What is left is mostly
each tool's name, schema and wrapping, which only fewer tools can remove.

The 18 most recent runs with Poetics (feature, refactor and regression
tasks, 3 runs each on two commits) called the tools this often:

| Tool | Calls a run | Runs that called it |
| --- | --- | --- |
| `poetics_verify` | 1.72 | 17 of 18 |
| `poetics_context_pack` | 1.06 | 18 |
| `poetics_notes` | 0.94 | 11 |
| `poetics_search` | 0.44 | 6 |
| `poetics_impact` | 0.39 | 7 |
| `poetics_unit` | 0.33 | 4 |
| `poetics_record_rationale` | 0.33 | 6 |
| `poetics_history` | 0.28 | 5 |
| `poetics_changes` | 0.17 | 3 |
| `poetics_signals` | 0.11 | 2 |
| `poetics_tests_for`, `poetics_declare_lineage`, `poetics_link_test`, `poetics_set_docs`, `poetics_record_note` | 0 | 0 |

Three tasks cannot show which tools are unneeded: none of them has a
look-alike to declare, a note to record or docs to set. Low use alone is
therefore no reason to drop a tool. But three tools repeat what something
else already does:

- **`poetics_verify` repeats `poetics verify`.** The skills name the CLI
  command for the check ([ADR 0033](0033-skills-name-only-poetics-commands.md)),
  and agents run both. In 16 of the 18 runs, the agent called both right
  after `poetics index --write`, usually the MCP tool first. Two rounds of
  skill wording, and a write that printed verify's result itself, did not
  stop this. An agent that changes code needs the CLI anyway, because
  versions are written only by `poetics index --write`.
- **`poetics_tests_for` repeats `poetics_unit`.** Both return the unit's
  linked tests. `poetics_tests_for` adds only whether each test was verified
  against the unit's current version. It does not report whether the tests
  pass, although the plan says it will.
- **`poetics_history` is a second view of the unit `poetics_unit` returns.**
  It takes the same unit reference, plus an optional `limit`, and returns
  the version chain.

Options considered:

- **Keep fifteen tools.** This costs about 2.8K tokens a turn, and it keeps
  the duplicate verify calls, about 1.7 extra calls a run.
- **List a core set, and list the rest only on request** (a server flag, or
  `tools/list_changed` once a skill needs them). Runtimes differ in whether
  they reread the tool list during a session. A skill that names a tool the
  agent cannot see fails in a way the agent cannot recover from.
- **One tool that takes an operation name.** This saves the per-tool
  wrapping, but its schema becomes a union of every operation's arguments,
  so it stays long. Models also choose arguments less reliably from a union
  than from a tool named for the job.
- **Drop the tools that repeat another, and merge the two views of a unit.**
  Nothing is lost, and the skills change only where they name the dropped
  tools.

## Decision

**The server stops serving `poetics_verify`.** The check is `poetics verify`.
It gains `--scope <path>`, which limits its findings to a path, as the MCP
tool's `scope` did, for `poetics-review` and `poetics-gotcha`. The plan's
rule that every capability is an MCP tool before it is a CLI command gains
an exception. A check that follows a CLI write, and that only an agent able
to run the CLI can act on, may be CLI-only.

**The server stops serving `poetics_tests_for`.** `poetics_unit` returns
each linked test with `verified`, whether the test was verified against the
unit's current version, which was the only thing `poetics_tests_for` added.
Whether linked tests pass stays planned, as a field of `poetics_unit`.

**`poetics_history` becomes `poetics_unit` with `history`.** `history: true`
returns the whole version chain, newest first, with rationale and
provenance, beside the unit's current state. A number returns that many of
the newest versions, as `limit` did.

The skills that name these tools (`poetics-review`, `poetics-gotcha`,
`poetics-orient` and its `reference.md`, `poetics-debug`) name their
replacements instead. The
tools test caps the serialized tool list at its new size, so a tool added
later has to justify its cost against this cap.

The skill listing (1.45K tokens) and the skill bodies an agent activates
(about 2.7 skills a run, each kept for every later turn) are a separate
cost with their own trade-offs. They are not part of this decision.

## Consequences

- The tool definitions shrink by about a fifth, an estimated 500–600 tokens
  a turn, or about 20K tokens a run. Removing the duplicate verify should
  save about 1.7 calls a run, each resending the whole context, about 55K
  tokens at the eval's median context size. Together that is about 6% of a
  run with Poetics, which the eval can only confirm over more runs than 3
  per arm. The eval after this change should report turns by type, not only
  tokens.
- An agent connected to the MCP server but unable to run commands can no
  longer verify. It could not record a change either, since that needs
  `poetics index --write`, so it loses a report it could not act on.
- `poetics_unit` takes a new argument and returns a field per test: a
  `minor` change to `@poetics/mcp`. `poetics verify --scope` is a `minor`
  change to `@poetics/cli`. Clients that call the three retired tools by name
  get "Unknown tool" and need updating. Nothing outside this repository is
  known to call them.
- On acceptance, `docs/plan.md` (the MCP tool table and the agents-first
  rule), `docs/agents.md` and the skills above are updated in the same
  change as the code.
- The remaining tool list is a floor for the current design: twelve tools,
  each used on some path. Further cuts in per-turn cost come from the skill
  listing and skill bodies, or from fewer turns, not from the tool list.
