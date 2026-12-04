# 0034. The eval harness runs the agent in a sandbox that hides the checkout

- Status: Accepted (2026-12-04)
- Date: 2026-12-03

## Context

[ADR 0031](0031-eval-tasks-and-agent-protocol.md) keeps every link, shim and
script an agent can see out of the checkout, because the checkout holds each
task's checks and setup patch. That stops an agent from finding the checkout
by following what it is given. It does not stop one from looking. The first
runs with a real agent showed this. In `feature-sale-badge`, in both arms, the
agent was unsure what "done" meant. So it searched the home folder for files
named `poetics`, or followed `which poetics` back to the deployed tools.
Either way it found the checkout, read
`evals/tasks/feature-sale-badge/task.json`, and tested its edit against the
task's patterns before finishing. The agent command also inherited the
harness's environment, in which pnpm names the checkout (`INIT_CWD`,
`npm_package_json`, and `node_modules/.bin` on `PATH`). An agent with a shell
can read any file its user can, so a task's checks cannot be kept from it by
where files are put.

The inherited environment also leaked secrets. When the harness was started
from inside another agent's session, the agent under test ran `env`. Its
output, which went to its model, held that session's API key and the user's
email. Whatever starts the harness may hold credentials, and none of them are
the agent's business.

Options considered:

- **Leave it to the agent command.** The wrapper could sandbox the agent its
  own way. Then whether a run is fair depends on each user's wrapper, and the
  results cannot say.
- **Allow only what the agent needs.** An agent runtime reads its own
  configuration, credentials and caches from places Poetics cannot know
  ([ADR 0023](0023-agent-runtimes.md)), so a list of allowed paths would name
  runtimes.
- **Hide what the agent must not see.** The harness knows what that is: the
  checkout, and the other eval folders in the temporary directory, where
  earlier runs' workspaces may be kept. Everything else stays as the user's
  account has it.

## Decision

**The harness runs the agent command in a sandbox that hides the checkout.**
On macOS it runs the command through `sandbox-exec`, with a profile that
denies reading or writing:

- the checkout;
- every folder in the system temporary directory whose name starts with
  `poetics-eval-`, apart from the run's own folder and the folder the tools
  are deployed in. Those are other runs' workspaces, the staged fixtures and
  other sessions.

The rest of the temporary directory stays usable, because macOS tools such as
`mktemp` write there whatever `TMPDIR` says. The agent's `TMPDIR` is a folder
of its own inside the run's folder. The MCP server and anything else the
agent starts inherit the sandbox.

**The agent gets an environment of named variables only.** It gets `HOME`,
`USER`, `LOGNAME`, `SHELL`, `LANG`, `TERM`, `TZ` and the `LC_*` locale, plus
the variables `agent.json` lists in `env`, such as the runtime's API key.
Nothing else passes, so the harness's credentials, `npm_*` and `INIT_CWD`
stay behind. A variable whose value names the checkout is dropped even if
listed, `PATH` loses every folder inside the checkout, and `TMPDIR` is the
agent's own, as above. This names no runtime: the user lists what their own runtime needs
([ADR 0023](0023-agent-runtimes.md)).

**A timeout ends everything the agent started.** The agent command runs in a
process group of its own. When it times out, or when it exits, the harness
ends the whole group, so an agent started by a wrapper, or an MCP server left
running, cannot outlive the run. Before this, a wrapper's agent ran on after
the limit and kept the run open until it finished.

**A run that cannot be sandboxed says so.** Where there is no supported
sandbox (any system but macOS for now), or when `agent.json` sets
`"sandbox": false`, the agent runs without one. `results.md` then marks the
session as not sandboxed. Results from sandboxed and unsandboxed sessions are
not comparable.

## Consequences

- An agent can no longer read a task's checks, setup patch or fixtures from
  the checkout, or another run's workspace, however it searches.
- An agent whose runtime reads its key or settings from the environment fails
  until `agent.json` lists those variables in `env`. That failure is
  deliberate: nothing reaches the agent that the user did not name.
- The harness's own tests that run Poetics from source cannot be sandboxed,
  because their tools are in the checkout. They set `"sandbox": false`.
- The sandbox does not cut the network, because the agent's model is usually
  reached over it. The repository is public, so an agent could still fetch a
  task's checks from it. Reading what each run did stays part of judging
  results.
- Linux has no sandbox yet. Bubblewrap (`bwrap`) could hide the checkout the
  same way with an empty `tmpfs` over it.
- This answers the question in ADR 0031 of whether the session folder should
  hide the checkout's path (#135). The path may still appear in text, but the
  sandbox makes it lead nowhere.
