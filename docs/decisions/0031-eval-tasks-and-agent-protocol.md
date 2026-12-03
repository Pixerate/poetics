# 0031. Eval tasks are scored by checks the harness runs, and the agent command speaks JSON

- Status: Accepted (2026-12-01)
- Date: 2026-11-30
- Revised: 2026-12-01, after review: workspaces are isolated from the
  checkout, both arms get an `AGENTS.md`, and the protocol states the agent's
  `PATH`. 2026-12-02: the workspace gets no scripts
  ([ADR 0033](0033-skills-name-only-poetics-commands.md)). 2026-12-03: the
  agent runs in a sandbox that hides the checkout
  ([ADR 0034](0034-eval-agent-sandbox.md)). See [Revisions](#revisions).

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
- `file`: a path, with `matches` or `notMatches`, or `exists: false`.

Patterns are JavaScript regular expressions. `matches` and `notMatches` are
case-sensitive, because they are about code. `rationaleMatches` ignores case,
because it is about prose.

A `poetics` expectation is checked only in the arm that has Poetics:

- `verify`: `poetics verify --since <baseline>` exits 0.
- `unit`: the unit named `name` in the store at the baseline (optionally in
  `file`), found again by uid afterwards. `expect` lists what must hold:
  `name`, `file`, `newVersion` (a version was appended), `lineage` (the kinds
  that were added) and `rationaleMatches`.

`judged` lists the prose still to be read by a person, and the results say
so.

**Nothing an agent can reach leads back to the checkout.** The checkout
holds every task's checks and setup patch, so an agent that found it could
read the answers. It also holds the fixtures' installed packages, which an
agent that installs or edits a package would change for every later run. So
once per session, outside the checkout, the harness:

- builds Poetics and deploys the CLI and the MCP server with their
  dependencies (`pnpm deploy`), with the schemas, the skills, and the scripts
  the skills name;
- deploys each fixture from the repository's lockfile, with a `node_modules`
  of its own.

The shims, scripts and links an agent sees all lead into that session folder.
Some names there, such as pnpm's folder names for workspace packages, still
spell out the checkout's path. They are text, not links, and an agent would
have to rebuild the path to use them.

**Each run has a fresh workspace.** The harness copies the deployed fixture,
`node_modules` included, into a throwaway git repository, and writes an
`AGENTS.md` that asks the agent to run `pnpm check`. In the `with` arm it runs
`poetics init --write`, copies the skills to `.agents/skills/`, adds a Poetics
section to `AGENTS.md`. Then it commits, applies the setup patch (in the `with` arm, recording it with
`poetics index --write`), and commits the baseline. The `without` arm gets the
same fixture, `AGENTS.md` and patch, and nothing from Poetics, so the arms
differ only by Poetics and its instructions.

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
whatever way its runtime does. In that arm, `poetics` and `poetics-mcp` also
come first on the command's `PATH`. The command exits 0 when the agent finished,
and may write one JSON object on stdout: `{"tokens": {"input": n, "output":
n}, "turns": n}`, every field optional. Anything else it writes is ignored. A
timeout or a non-zero exit fails the run.

**Results name the agent.** The configuration has a `label` and the
`command`. `results.md` shows the label, and `results.json` the label and the
command, so results from different agents are never read as one. For each task
and arm, the results give the runs, how many passed every check, the
`poetics` expectations met, and the mean tokens and duration.

## Consequences

- The checks are repeatable, so a skill or tool-description change can be
  measured against them. The agent still varies between runs, so tasks run
  several times (`--runs`), and what counts as a regression is an open
  question below.
- Deploying takes a build and a few seconds per session, and each run copies
  the fixture's packages (cloned where the disk can). That is the price of a
  workspace that cannot reach the answers or the shared packages.
- What the tasks said in prose and cannot be checked is visible as `judged`
  instead of silently dropped. A judge command, configured like the agent,
  can score it later without changing the task format.
- The fixtures have no test runner, so "adds a test" is judged for now. A
  runner in the fixtures would make it a check.
- Writing the `with` arm showed that the skills name this repository's
  scripts (`pnpm validate`, `pnpm mint-uid`, `pnpm poetics:check`). The
  harness provides them, but a repository that adopts Poetics does not have
  them. `poetics init --agents` has to provide them, or the skills have to
  name `poetics` commands. [ADR 0033](0033-skills-name-only-poetics-commands.md)
  chose the second.
- The harness lives in `scripts/` beside the gate and the backfill eval, as
  `pnpm eval:tasks`. The `@poetics/evals` package in the plan waits until
  someone outside this repository needs to run it.
- Follows acceptance: the task schema, the three tasks in the new format, and
  `evals/tasks/README.md`, which gives example agent commands.
- Open questions, filed as issues:
  - How is a change gated? CI cannot run an agent without credentials, so
    someone runs the evals locally. Who runs them, on which changes, how many
    runs a comparison needs, and what drop counts as a regression? (#134)
  - Should the prose in `judged` be scored by a judge command, configured
    like the agent and kept out of the pass rate, or stay with people? (#136)
  - Should the session folder hide the checkout's path entirely, for example
    by packing Poetics with `pnpm pack` instead of deploying it? (#135)
    Answered by [ADR 0034](0034-eval-agent-sandbox.md): the path may still
    appear, but the sandbox makes it lead nowhere.

## Revisions

- 2026-12-01: Review found that an agent could reach the checkout, and with it
  every task's checks and setup patch, through the linked `node_modules` and
  the shims, and could change the fixtures' shared packages through the same
  link. Poetics and the fixtures are now deployed outside the checkout once
  per session. Only the `with` arm had an `AGENTS.md`, so the arms differed by
  more than Poetics; both now get one. The protocol now states the agent's
  `PATH`, the patterns' flavour and case, and the open questions.
- 2026-12-02: The skills now name only `poetics` commands
  ([ADR 0033](0033-skills-name-only-poetics-commands.md)), so the harness no
  longer gives the workspace `poetics`, `poetics:check`, `validate` and
  `mint-uid` scripts.
- 2026-12-03: The first runs with a real agent showed that an agent with a
  shell can find the checkout by searching, whatever it is linked to, and read
  a task's checks. The harness now runs the agent in a sandbox that hides the
  checkout and the other eval folders, and strips the checkout from its
  environment ([ADR 0034](0034-eval-agent-sandbox.md)).
