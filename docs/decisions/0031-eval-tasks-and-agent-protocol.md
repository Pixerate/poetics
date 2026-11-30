# 0031. Eval tasks are scored by checks the harness runs, and the agent command speaks JSON

- Status: Proposed
- Date: 2026-11-30

## Context

[#25](https://github.com/Pixerate/poetics/issues/25) asks for a harness that
runs the benchmark tasks in `evals/tasks/` against the fixtures in
`evals/fixtures/`, with and without Poetics, and scores them.
[ADR 0023](0023-agent-runtimes.md) settled that the harness starts the agent
through a command the user configures, names no runtime or model, and judges
the result from the fixture afterwards. It left the protocol for that command
to be defined here.

The three tasks written ahead of the harness state their checks in prose
("the agent identifies formatPrice as the cause", "tsc passes"). Some prose
names a mechanical check, and some needs a reader. Their front matter is
YAML, and the repository has no YAML parser.

Options considered for checks:

- **Prose, read by a model.** Every check stays as written, but scoring then
  needs a model, which Poetics only reaches through a configured command, and
  the score varies between runs and judges. A change to a skill could not be
  gated on a number that moves by itself.
- **Mechanical checks only.** Commands whose exit code decides, and
  assertions on files and on the store. Repeatable and free, but some of what
  the tasks care about (did the agent name the cause?) is not mechanical.
- **Mechanical checks that score, with prose kept beside them.** The prose
  that cannot be checked is listed as `judged` and reported as not scored,
  until a judge command is worth adding.

Options considered for the task format:

- **Keep YAML front matter** and add a YAML dependency.
- **A folder per task:** `task.json` for the checks, validated by a schema
  like every other Poetics file, `prompt.md` for what the agent reads, and
  optionally a patch the harness applies first.

## Decision

**A task is a folder** under `evals/tasks/<id>/`:

- `task.json`, validated by `schemas/eval-task.schema.json`: `id`, `fixture`,
  `kind` (`feature`, `refactor` or `regression`), optional `setup`, `checks`,
  `poetics` and `judged`.
- `prompt.md`: the prompt, word for word, and nothing else.
- `setup.patch`, when `setup` names it: a change applied after the store is
  seeded and recorded with `setup.rationale`, so a regression has history
  behind it.

**Checks score; judged prose does not.** A check is one of:

- `run`: an argv array run in the workspace without a shell. It passes on
  exit 0.
- `file`: a path, with `matches` or `notMatches` (a regular expression), or
  `exists: false`.

A `poetics` expectation is checked only in the arm that has Poetics:

- `verify`: `poetics verify --since <baseline>` exits 0.
- `unit`: the unit named `name` in the store at the baseline (optionally in
  `file`), found again by uid afterwards. `expect` lists what must hold:
  `name`, `file`, `newVersion` (a version was appended), `lineage` (the kinds
  that were added) and `rationaleMatches`.

`judged` lists the prose still to be read by a person, and the results say
so.

**Each run has a fresh workspace.** The harness copies the fixture's source
into a throwaway git repository and links its installed `node_modules`. In the
`with` arm it runs `poetics init --write`, copies `.agents/skills/` and writes
an `AGENTS.md` that points to them. It gives the workspace `poetics`,
`poetics:check`, `validate` and `mint-uid` scripts, because the skills name
them. Then it commits, applies the setup patch (in the `with` arm, recording
it with `poetics index --write`), and commits the baseline. The `without` arm
gets the same fixture and patch, and nothing from Poetics.

**The agent command speaks JSON.** The harness runs the configured argv in the
workspace without a shell. On stdin it writes one request:

```json
{
  "protocol": 1,
  "task": { "id": "regression-cart-total", "kind": "regression" },
  "arm": "with",
  "prompt": "Customers report that …",
  "workdir": "/tmp/poetics-eval-…",
  "mcp": { "command": ["/…/poetics-mcp"] }
}
```

`mcp` is present only in the `with` arm: the command registers the server in
whatever way its runtime does. The command exits 0 when the agent finished,
and may write one JSON object on stdout: `{"tokens": {"input": n, "output":
n}, "turns": n}`, every field optional. Anything else it writes is ignored. A
timeout or a non-zero exit fails the run.

**Results name the agent.** The configuration has a `label` and the
`command`. `results.md` shows the label, and `results.json` the label and the
command, so results from different agents are never read as one. For each task
and arm, the results give the runs, how many passed every check, the
`poetics` expectations met, and the mean tokens and duration.

## Consequences

- A skill or tool-description change can be gated on a number that does not
  move by itself. The agent still varies between runs, so tasks run several
  times (`--runs`).
- What the tasks said in prose and cannot be checked is visible as `judged`
  instead of silently dropped. A judge command, configured like the agent,
  can score it later without changing the task format.
- The fixtures have no test runner, so "adds a test" is judged for now. A
  runner in the fixtures would make it a check.
- Writing the `with` arm showed that the skills name this repository's
  scripts (`pnpm validate`, `pnpm mint-uid`, `pnpm poetics:check`). The
  harness provides them, but a repository that adopts Poetics does not have
  them. `poetics init --agents` has to provide them, or the skills have to
  name `poetics` commands.
- The harness lives in `scripts/` beside the gate and the backfill eval, as
  `pnpm eval:tasks`. The `@poetics/evals` package in the plan waits until
  someone outside this repository needs to run it.
- Follows acceptance: the task schema, the three tasks in the new format, and
  `evals/tasks/README.md`, which gives example agent commands.
