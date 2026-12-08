# Benchmark tasks

Each task is run by an agent against a fixture in [`../fixtures`](../fixtures/README.md),
once with Poetics and once without. The harness scores each run with checks it runs
itself, and compares task success, what Poetics recorded, and tokens used. Every skill
and tool-description change is gated on these. The format and the agent protocol are
set out in [ADR 0031](../../docs/decisions/0031-eval-tasks-and-agent-protocol.md).

## Running

```bash
cp evals/tasks/agent.example.json evals/tasks/agent.json   # then set its command
pnpm eval:tasks                                            # every task, both arms, one run each
pnpm eval:tasks --only regression-cart-total --runs 3 --echo
```

| Flag | Meaning |
| --- | --- |
| `--agent <file>` | The agent config. Default `evals/tasks/agent.json` (gitignored). |
| `--only <id>` | One task. |
| `--arms with,without` | Which arms to run. Default both. |
| `--runs <n>` | Runs per task and arm. The agent varies, so use several when comparing. |
| `--keep` | Keep each workspace and the deployed tools, and print the workspace's path, to read what the agent did. |
| `--echo` | Show the agent's stderr while it runs. |

Each session first builds Poetics and deploys it, and each fixture, into a temporary folder
outside the checkout, so no workspace can reach the tasks' checks or change the fixtures'
installed packages. Results go to `results.md` and `results.json` here, which are gitignored because they name a
local command. Commit a run deliberately, and only compare runs made by the same agent.

## The agent command

Poetics names no runtime or model ([ADR 0023](../../docs/decisions/0023-agent-runtimes.md)).
`agent.json` gives a `label` for the results, a `command` run without a shell, an
optional `timeoutSeconds` (default 900), an optional `sandbox` (default `true`; see below), and an
optional `env`: the names of environment variables the agent's runtime needs, such as its API key. The command usually is a small wrapper script
around whatever agent CLI you use. It runs in the task's workspace and reads one request
on stdin:

```json
{
  "protocol": 1,
  "task": { "id": "regression-cart-total", "kind": "regression" },
  "arm": "with",
  "prompt": "Customers report that the cart total is ten times too small. …",
  "workdir": "/tmp/poetics-eval-regression-cart-total-with-…/work",
  "mcp": { "command": ["/tmp/poetics-eval-…/bin/poetics-mcp"] }
}
```

The wrapper should:

1. Run the agent non-interactively in `workdir` with `prompt`, letting it edit files and run commands.
2. When `mcp` is present (the arm with Poetics only), register it as a stdio MCP server, in
   whatever way the agent's runtime configures one.
3. Exit 0 when the agent finished, and optionally print one JSON line on stdout:
   `{"tokens": {"input": 1234, "output": 567}, "turns": 12}`. Everything else it prints is ignored.

A wrapper in shell, given an agent CLI that takes a prompt as an argument:

```sh
#!/bin/sh
request=$(cat)
prompt=$(printf '%s' "$request" | jq -r .prompt)
exec your-agent-cli --non-interactive "$prompt" >&2
```

## The sandbox

An agent with a shell can read any file its user can, including the tasks' checks in this
checkout. So on macOS the harness runs the agent command through `sandbox-exec`, with a profile
that hides the checkout and every `poetics-eval-` folder in the system temporary directory, apart
from the run's own folder and the deployed tools ([ADR 0034](../../docs/decisions/0034-eval-agent-sandbox.md)). Everything else,
such as the agent's own configuration and the network, is as your account has it. The agent's
`TMPDIR` is a folder inside its run.

The agent's environment holds only `HOME`, `USER`, `LOGNAME`, `SHELL`, `LANG`, `TERM`, `TZ`, the
`LC_*` locale, `PATH` (without any folder inside the checkout), `TMPDIR`, and the variables
`agent.json` lists in `env`. Nothing else from the shell that runs `pnpm eval:tasks` reaches the
agent, so its credentials stay out of the agent's output and its model. If your agent's runtime
reads a key from the environment, list it in `env`.

When the agent times out or exits, the harness ends everything it started, so a wrapper's agent or
an MCP server cannot outlive the run.

Elsewhere, or with `"sandbox": false` in `agent.json`, the agent runs without a sandbox, and
`results.md` says so. Don't compare those runs with sandboxed ones. The network stays open, and
this repository is public, so still read what each run did before trusting its result.

Turn off your agent's web search and fetch tools in its wrapper. An agent that is unsure what
"done" means looks for the task: with the checkout hidden, Gemini CLI agents searched the web for
the prompt's wording and the fixture's package name, which can lead to this repository's checks
and, even when it does not, can use up the run's time. How to turn them off depends on the
runtime, so the harness leaves it to the wrapper ([ADR 0023](../../docs/decisions/0023-agent-runtimes.md)).

## What each arm gets

Both arms get an `AGENTS.md` asking the agent to test what it changes and to run `pnpm check`
and `pnpm test`. In the arm with Poetics,
`poetics` and `poetics-mcp` are first on the command's `PATH`, and the workspace has a store,
`.agents/skills/` and a Poetics section in `AGENTS.md`. The skills name only `poetics` commands
([ADR 0033](../../docs/decisions/0033-skills-name-only-poetics-commands.md)), so the workspace
gets no scripts of its own.

The workspace's `.git/info/attributes` marks `pnpm-lock.yaml`, and in the arm with Poetics
`.agents/skills/**`, as `-diff`. They are committed as usual, but `git log -p` and `git show`
print "Binary files differ" for them instead of tens of thousands of characters the agent would
then carry in every later call. The file is local to the repository, so nothing committed says so.

## Task format

A task is a folder: `task.json`, validated by
[`schemas/eval-task.schema.json`](../../schemas/eval-task.schema.json), and `prompt.md`, the
prompt word for word.

| Field | Meaning |
| --- | --- |
| `id` | The folder's name. |
| `fixture` | A folder under `evals/fixtures/`. |
| `kind` | `feature`, `refactor` or `regression`. |
| `setup` | Optional `{ "patch", "rationale" }`: a patch in the task's folder, applied after the store is seeded and recorded with the rationale, so the agent starts from history. |
| `checks` | Run in both arms; the run passes when all pass. `{ "name", "run": [argv] }` passes on exit 0. `{ "name", "file", "matches" \| "notMatches" \| "exists": false }` checks a file against a JavaScript regular expression, case-sensitive. |
| `poetics` | Checked only in the arm with Poetics. `{ "name", "verify": true }`: `poetics verify --since <baseline>` passes. `{ "name", "unit", "file"?, "expect" }`: the unit with that name at the baseline, followed by uid, has the expected `name`, `file`, `newVersion`, added `lineage` kinds, or an added version whose rationale matches `rationaleMatches` (case-insensitive). |
| `judged` | What the task asks that no check can decide. Listed in the results as not scored. |

| Task | Fixture | What it measures |
| --- | --- | --- |
| [`feature-sale-badge`](feature-sale-badge) | svelte-app | A small feature in a component, recorded as a version |
| [`refactor-move-format-price`](refactor-move-format-price) | react-app | A move and a rename that keep the unit's uid, with lineage |
| [`regression-cart-total`](regression-cart-total) | svelte-app | Finding a planted regression from its symptom, with history behind it |
