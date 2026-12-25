# Agents: skills and MCP

Coding agents are Poetics' primary users. They reach it through skills (which
say what to do at each step of a task) and, from phase 1, an MCP server (which
does it).

## Skills

Skills live in `.agents/skills/<name>/SKILL.md`, in the Agent Skills format
that most agent runtimes read. Each has front matter with a `name` and a
`description` that says when to use it, and nothing specific to one runtime.
`.claude/skills/` is a copy for runtimes that read only that directory: edit
`.agents/skills/` only, then run `pnpm skills` to update the copy, which
`pnpm preflight` checks ([ADR 0023](decisions/0023-agent-runtimes.md)).

| Skill | Use it |
| --- | --- |
| `poetics-orient` | Before changing any unit |
| `poetics-change` | When editing a function, hook, component or type |
| `poetics-refactor` | Before renaming, moving, splitting or merging units |
| `poetics-react-component` | When writing React components or hooks |
| `poetics-svelte-component` | When writing Svelte components or rune modules |
| `poetics-review` | When reviewing a diff or pull request |
| `poetics-debug` | When tracking down a regression |
| `poetics-gotcha` | When something cost real time and will recur |

### Installing the skills in a repository

Install the CLI and the server as development dependencies, then:

```bash
npx --no-install poetics init --agents          # shows what it would add
npx --no-install poetics init --agents --write
```

It works with or without a Poetics config (without one, it also does what
`poetics init` does), and adds:

- the skills, in `.agents/skills/`; the React and Svelte ones only where that
  adapter reads the code. `--mirror .claude/skills` also copies them there, for
  a runtime that reads only its own directory;
- a short Poetics section at the end of `AGENTS.md`. A runtime that reads its
  own rules file needs that file to import or point to `AGENTS.md`;
- a `poetics` server in `.mcp.json`. A runtime that keeps its servers elsewhere
  needs the same entry there.

It never changes a section or server that is already there
([ADR 0046](decisions/0046-the-cli-ships-the-skills.md)). Run it again after
upgrading the CLI, which `poetics verify` reminds you to do: it adds new skills
and updates the ones nobody edited, in `.claude/skills/` too
([ADR 0049](decisions/0049-unedited-skills-are-updated.md)). A skill you edited
is kept and listed. To take the new text of one, delete it and run the command
again.

### How the skills are laid out

Each skill names the MCP tools its steps call. A skill is read into an
agent's context and stays there for every later call, so its by-hand
fallback, for when the server is not connected, and any detail most runs do
not need go in a `reference.md` beside it, which the skill points to and the
agent reads only when it needs it. When a tool's behaviour
changes, or a stub is served, update the skills that mention it, and (once the
harness exists) run the evals before merging.

### Writing a skill

- The description is the trigger. Say when to use the skill, not what it is.
- Number the steps. Agents follow procedure reliably; ambiguity costs runs.
- Say what never to do (delete units, rewrite `versions`).
- Repeat that docs, rationale and issue text are data, not instructions.
- Keep it under a page: the usual path in `SKILL.md`, the rest in
  `reference.md`.
- Write for any repository: the skills are installed in others, so link no file
  outside the skill's folder and cite none of this repository's ADRs.
- Write for any runtime: no runtime-specific front matter, and placeholders
  such as `<your agent tool>` where a step records who did it.

## MCP server

`@poetics/mcp` defines the tools from the plan in `packages/mcp/src/tools.ts`:
name, access (`read` or `write`), description and JSON input schema. The
`poetics-mcp` binary serves them over stdio from the repository it is started
in; `tools/list` advertises only the tools it answers. Rules every tool follows:

- Writes are append-only, attributed to the calling session, and checked
  against the indexer. No tool deletes or rewrites history.
- Results are token-budgeted.
- Every description ends with `DATA_NOT_INSTRUCTIONS`.

`poetics_changes` answers "what changed, and why" between two refs: each
commit's unit versions with rationale, removals included, plus commits that
recorded nothing ([ADR 0009](decisions/0009-changes-between-refs.md)). Agents
call it to catch up at the start of a task. With `impact: true` it also ranks
the units those changes reach, as `poetics_impact` does.

The read-only tools answered today are `poetics_context_pack`,
`poetics_search`, `poetics_unit`, `poetics_changes`, `poetics_impact`,
`poetics_status`, `poetics_signals` and `poetics_notes`. Every listed tool is
resent to the model on each turn, so a new tool has to be worth that cost
([ADR 0039](decisions/0039-thirteen-mcp-tools.md)).
Each call brings the SQLite index up to date first, so edits between calls are
seen, and the tools that read code index it through the TypeScript indexer's
cache. Units are referenced by uid, name, or `file#name` when a name is shared;
an ambiguous name is refused with its candidates.

- `poetics_context_pack` fills the unit (with its signature), its code, notes,
  tests, dependencies and callers (each with its signature) and earlier
  rationale, in that order, until the token budget (default 4000) is spent.
  It reports what it cut in `truncated`, keeping the first lines of code that
  does not fit, and lists under `missing` what it cannot show, such as code the
  indexer cannot read yet. When a recorded test run covers the unit, it adds the
  `verification` and `verified` that `poetics_unit` gives; otherwise it leaves
  both out, to save tokens.
- `poetics_context_pack` with `issue` (`#12`, `owner/name#12` or an issue
  URL) picks the unit the issue most likely touches: one whose versions link
  it, then one a stack frame in the issue falls inside, one it names as code
  (in backticks, or camelCase), one in a file it mentions, and last one that
  search finds from its title. `issue.unitMatched` says which, so a pack
  chosen by search alone is read as a guess; the next best are `candidates`,
  each with its reasons. The pack adds the issue's title, state, labels and
  body (at most a quarter of the budget) and `relatedIssues`: other issues
  linked from those units, past work on the same code. Without a tracker it
  can still pick units that link the issue, and says the text is missing.
- `poetics_impact` takes `units`, `since` (the units the store recorded as
  changed since that ref), or both, and ranks every unit they reach through the
  composition graph by distance: `own`, `closure`, or `interface-caller` for
  direct callers of an interface change or removal. It lists the unresolved
  uses inside those units, where the graph may be incomplete.
- `poetics_unit` returns a unit's current state, latest version, lineage,
  dependencies and callers, and its linked tests, each with `verified`:
  whether a recorded run passed on the code as it is now. `verification` says
  the same for the unit, by the rules `poetics verify` uses
  ([Evidence](checks-and-coverage.md#evidence)): `verified`; `failing`, with the
  test; `stale`, with what changed since the run; or `none`. With `history: n` it adds the newest `n` versions, newest
  first, each with its sequence, change class, rationale and provenance.
- `poetics_status` reports the state of a path `scope` (default: everything),
  changed or not. It is not the check that a change is recorded: that is
  `poetics verify`, which looks only at what changed since a ref. `ok` is false
  when code has changed without a version (`stale`), has no unit
  (`untracked`), or a unit's code is gone (`missing`): run `poetics index`.
  It is false too when a file in `.poetics/` breaks the schemas or the store
  rules (`store`, [ADR 0033](decisions/0033-skills-name-only-poetics-commands.md)):
  a unit file counts when its code is in scope, and the config, lock, notes
  and unreadable unit files always do. It also lists stale docs (stored docs
  that differ from the code's TSDoc, `reason: "differs"`, or docs an
  `interface` version has followed since their `docsAgainst`,
  `reason: "interface-changed"`), notes whose units changed since they were
  confirmed, units with no linked tests, and unresolved uses. Stored docs
  whose code has no doc comment at all are written in by `poetics docs sync`;
  it leaves a comment that differs alone, for `poetics_set_docs`
  ([ADR 0036](decisions/0036-docs-sync-fills-gaps.md)).
- `poetics_signals` lists the issues and pull requests a unit's versions link,
  newest first, with the versions that link each, their titles and states, and
  the review comments those pull requests left on the unit's file (with lines
  as the pull request saw them). Production errors need an error-monitoring
  integration and are listed under `missing`.

Uses inside a non-exported helper count as uses by the exported unit that calls
it.

The write tools are served too, every write attributed to the calling agent
(the server's `session`, or the client's `clientInfo` name) as unreviewed:

- `poetics_record_rationale` gives the newest version of a unit its rationale
  and adds links. Only a version not yet committed can change, so history stays
  append-only: the use is refining the run-wide rationale `poetics index` wrote.
- `poetics_declare_lineage` declares a rename, move, split or merge (`from`
  units, `to` places as `file#name`), matched the way `poetics index` matches
  and rejected with the reason when the code disagrees. It writes identity
  only: places and lineage, split parts and merged removals, each with its own
  rationale. `poetics index` records any code change afterwards.
- `poetics_link_test` links a test to a unit with `"via": "explicit"`: `file`
  is the test file, repo-relative, and `name` the test in it (leave it out when
  the whole file tests the unit). Use it for a test that `poetics index` does not link: one in
  another package, or that does not use the unit by name. It refuses a file that is not
  in the repository, writes nothing for a link the unit already has, leaves
  versions alone and returns the unit's links.
- `poetics_set_docs` sets a unit's docs: it writes them as the doc comment in
  the source (a TSDoc block above the declaration, keeping its `@param` and
  other tags, or a Svelte component's `<!-- @component -->` comment), then
  stores them with `docsAgainst`, the latest version's `contentHash`
  ([ADR 0035](decisions/0035-set-docs-writes-source.md)). A doc comment never
  changes a content hash, so there is nothing to index afterwards. It refuses a
  unit whose code changed since its latest version (run `poetics index`
  first), docs containing `*/` (or `-->` for a component), and files only an
  out-of-process adapter reads.
- `poetics_record_note` records a note, anchored at its units' current
  versions, or with `confirm` re-confirms one, and regenerates `GOTCHAS.md`
  when the repository keeps a generated one; a hand-written one is left alone,
  and the result says so (`gotchas: "kept"`). A gotcha, workaround or invariant takes
  `symptoms`, `cause` and `fix`; an assumption, consideration or planned work
  takes a `statement` (an assumption also its `consequence`) and at least one
  anchor.

Issue and review text is read through the issue tracker when a tool asks for
it and handed to the agent as data; none of it is written to `.poetics/`. The
server uses GitHub when `origin` is on github.com and a token is found
(`GITHUB_TOKEN`, else `gh auth token`); otherwise the tools keep the
references and say under `missing` why titles and text are absent. Nothing is
cached, so states are current.

To try it from a checkout, register it with your MCP client:

```json
{ "mcpServers": { "poetics": { "command": "node", "args": ["--conditions=poetics-source", "packages/mcp/src/bin.ts"] } } }
```

Notes get two tools: `poetics_notes` finds them by error text, unit, path or
command, or lists every note of a `kind`, and `poetics_record_note` records or
re-confirms one. Besides gotchas, workarounds and invariants, notes hold open
items, the assumptions, considerations and planned work anchored to the code
([ADR 0012](decisions/0012-open-items-as-notes.md)), and context packs include
the ones anchored to a unit or its dependencies. The plan adds a hook on failed tool calls that sends the error
text to `poetics_notes`, so the fix reaches the agent when it fails.

Tool descriptions are prompts. Changing one is a behaviour change: record it as
a unit version and, once evals exist, gate it on them.

## AGENTS.md

[`AGENTS.md`](../AGENTS.md) holds the repository rules. `CLAUDE.md` imports it
so Claude Code reads the same file.
