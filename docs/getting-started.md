# Getting started

## Prerequisites

- **Node.js 24.15 or newer.** `.nvmrc` pins the major; `engine-strict` refuses
  older versions. Node runs the TypeScript scripts directly (type stripping) and
  provides the built-in `node:sqlite` module.
- **pnpm 12.** The version is pinned in `package.json` (`packageManager`);
  `corepack enable` picks it up.
- **git**, for history and the change check.

## Install

```bash
corepack enable
```

```bash
pnpm install
```

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm test` | Run every unit test once (Vitest) |
| `pnpm test:watch` | Vitest in watch mode |
| `pnpm typecheck` | `tsc -b` over all packages, then type-check tests and scripts |
| `pnpm check` | `sv check` on the Svelte fixture, `tsc` on the React fixture |
| `pnpm test:evidence [<vitest args>]` | Run the tests and record the run in `.poetics/evidence/` ([Recording evidence](testing.md#recording-evidence)) |
| `pnpm validate` | Validate `.poetics/` (units, notes and evidence) against `schemas/` and the store rules |
| `pnpm gotchas [--check]` | `poetics gotchas`: generate `GOTCHAS.md` from `.poetics/notes/`, or check it is up to date. Never overwrites a `GOTCHAS.md` that Poetics did not generate |
| `pnpm skills [--check]` | Copy `.agents/skills/` to `.claude/skills/`, or check the copy matches |
| `pnpm poetics help [<command>] [--json]` | One line per command; with a command (or `poetics <command> --help`), its usage and what it does |
| `pnpm poetics log <unit> [--json]` | Every version of a unit, newest first, with hash, commit, author, rationale and links. A unit is a uid, a name, or `file#name` when a name is shared |
| `pnpm poetics why <unit> [--json]` | The rationale chain that led to a unit's current version, oldest first |
| `pnpm poetics changes [from] [to] [--json]` | What changed and why: every recorded unit change between two refs, grouped by commit (default: your branch since it forked, plus uncommitted work) |
| `pnpm poetics:check [--since <ref>] [--json]` | `poetics verify`: validate `.poetics/` against the schemas `@poetics/store` ships, and check a change recorded itself in it (default: working tree vs `HEAD`) ([ADR 0033](decisions/0033-skills-name-only-poetics-commands.md)) |
| `pnpm poetics test [--since <ref>] [--list] [--json]` | Run the tests a change affects (default: working tree vs `HEAD`), or list them ([Running the affected tests](testing.md#running-the-affected-tests)) |
| `pnpm poetics:coverage [--json]` | `poetics coverage`: coverage of the code by `.poetics/`, failing below `policy.coverage` |
| `pnpm build` | Build every package to `dist/` |
| `pnpm preflight` | Everything CI runs, in order |
| `pnpm reindex [--fresh]` | Rebuild the local SQLite index at `.poetics/cache/index.db` |
| `pnpm mint-uid [count]` | `poetics uid`: print new uids for hand-written unit and note files |
| `pnpm poetics index [--since <ref>] [--write] [--rationale <text>] [--agent <tool> [--model <id>]] [--json]` | Record what changed since a ref (default `HEAD`): versions classified from their hashes, moves and renames with lineage, new units with fresh uids and removed ones, test links that follow test files git saw renamed, links to a test file added or changed beside a unit that names it (at its new place and by its new name, replacing links to test files deleted since the ref), units an adapter now sees as a different kind or framework (a function the React adapter claims as a component), and stored docs updated from a doc comment whose words changed ([ADR 0037](decisions/0037-index-keeps-docs-in-step.md)), which need no rationale, and `rehash` versions for unchanged code whose interface hash an adapter's rules now compute differently ([ADR 0024](decisions/0024-rehash-after-rule-changes.md)), which bring their own. A dry run without `--write`, whose last line gives the command that records it (its own arguments plus `--write`, and `--rationale "<why>"` when a version needs one); the rationale defaults to the commit messages since the ref. Issue references (`#N`, `owner/repo#N`) in each commit's message are linked to the versions of units in the files that commit touched, and those in `--rationale` to every version. It warns when packages the code imports are not installed: install them first, since types that come from them are unknown and interface hashes would be wrong. Exit 1 while look-alike matches are queued for you to declare |
| `pnpm poetics init [--agents [--mirror <dir>]] [--write] [--json]` | Adopt Poetics in a repository: detect React and Svelte from dependencies and files, and Swift and Rust from their files, write `.poetics/config.json` scoped to each package's `src/`, ignore `.poetics/cache/`, and create units with a snapshot backfill. A dry run without `--write`; refuses a repository that already has a config. `--agents` also sets up coding agents ([Installing the skills](agents.md#installing-the-skills-in-a-repository)), and works in a repository that already has a config |
| `pnpm poetics backfill --snapshot \| --history [<from>] [<to>] [--include-removed] [--offline] [--draft [--draft-private]] [--write] [--json]` | Create a unit for every export with none, its rationale inferred from the repository's own commits, changesets, TSDoc, tests and docs, with a computed confidence, `high` only for evidence about that unit alone ([ADR 0011](decisions/0011-backfill.md), [ADR 0018](decisions/0018-backfill-confidence-is-unit-specific.md)). The unit's TSDoc leads the change's text ([ADR 0019](decisions/0019-backfill-rationale-leads-with-the-doc-comment.md), [ADR 0022](decisions/0022-backfill-thin-commit-evidence.md)), and a commit is about one unit only if it introduced one export when it was made. A dry run without `--write`; existing units are never written to, and their gaps are listed. `--history` walks the first-parent history and gives each unit its versions from before it was recorded (`prehistory`), following renames and moves with identity matching and stopping where a match would only be queued. `<from>` and `<to>` limit the walk to the commits after `<from>` up to `<to>` (default: the root to `HEAD`): code that exists at `<from>` starts there, so a later walk from further back extends it, and units recorded after `<to>` are left for a walk that reaches them. `--include-removed` also recovers exports deleted before anyone recorded them, as unit files whose last version is `removed`. Pull requests named in merge and squash subjects are always linked; with a token (`GITHUB_TOKEN`, or `gh auth token`) and an `origin` on github.com, the pull requests containing each commit are linked too, with the issues they close, and raise confidence when a review comment falls on its lines ([ADR 0018](decisions/0018-backfill-confidence-is-unit-specific.md)). Their text is never written to `.poetics/`; responses are cached in `.poetics/cache/github.json`. `--offline` makes no calls. `--draft` drafts each version's rationale with the command configured in `backfill.draft.command` (see [Drafting rationale](#drafting-rationale)) |
| `pnpm poetics hash <file>[#name] [--json]` | The indexer's `contentHash` and `interfaceHash` for a file's units, for a hand-written version |
| `pnpm poetics rehash [--write] [--agent <tool> [--model <id>]]` | Append `rehash` versions replacing provisional `git:` hashes with `b3:` ones ([ADR 0014](decisions/0014-rehash-versions.md)), and interface hashes made under older adapter rules with current ones ([ADR 0024](decisions/0024-rehash-after-rule-changes.md)); a dry run without `--write`, exit 1 if any unit has unrecorded changes |
| `pnpm poetics hook install [--write] [--json]` | Install a pre-push hook that checks the change and runs its tests ([Checking a push](testing.md#checking-a-push)); a dry run without `--write` |
| `pnpm poetics evidence recheck [--since <ref>] [--list] [--json]` | Run the tests a change needs that no recorded run covers, and a random sample of the rest ([Re-checking evidence in CI](testing.md#re-checking-evidence-in-ci)) |
| `pnpm poetics evidence prune [--write] [--json]` | Delete recorded test runs that are out of date ([Clearing out old evidence](testing.md#clearing-out-old-evidence)); a dry run without `--write` |
| `pnpm poetics docs sync [--write] [--json]` | Write each unit's stored docs as its TSDoc or `@component` comment where the code has none, read back to check; list units whose comment differs from the stored docs, to settle with `poetics_set_docs`, and skip those it cannot write, with why. It never overwrites a comment ([ADR 0036](decisions/0036-docs-sync-fills-gaps.md)). A dry run without `--write`; exit 1 while anything differs or is skipped |
| `pnpm gate [--fetch] [--rounds N] [--seed N] [--only name] [--adapters a,b]` | The identity gate (phases 1 to 3): scripted refactors, including `memo` wraps of React components and renames of Svelte component files, on pinned real repositories, recorded by `poetics index` and checked uid by uid; writes `evals/gate/results.md` ([evals/gate](../evals/gate/README.md)). `--fetch` downloads the corpus first |
| `pnpm lone-scan [--fetch] [--only name] [--commits N]` | The lone-pair history scan: walks each gate corpus's real history and lists every file left with one unit removed and one created, the shape identity matching's stage 6 decides, with its score and whether it keeps its base name, for a person to judge; writes `evals/lone-scan/results.md` ([evals/lone-scan](../evals/lone-scan/README.md)). `--fetch` clones each corpus's full history first |
| `pnpm eval:backfill [--draft]` | The backfill eval (#16): runs the snapshot backfill on a clone of this repository with its unit files removed and scores each inferred rationale against the one recorded in the same commit; writes `evals/backfill/results.md` ([evals/backfill](../evals/backfill/README.md)). `--draft` drafts through `backfill.draft.command`. `--corpus [--fetch] [--only name]` instead backfills the late-adopting repositories in `evals/backfill/corpus.json`, snapshot and history, and writes `evals/backfill/corpus-results.md` |
| `pnpm changeset` | Describe a change for the next release |

Run the demo site (Poetics on this repository) in a browser:

```bash
pnpm site:dev
```

Run the Svelte fixture in a browser:

```bash
pnpm --filter @poetics-fixtures/svelte-app dev
```

## Drafting rationale

`poetics backfill --draft` drafts each reconstructed version's rationale
instead of quoting its commit message ([ADR 0017](decisions/0017-drafting-through-a-command.md),
proposed). Poetics names no model or provider: it runs a command you
configure, which can wrap any model API, a local model or an agent CLI.

```json
{
  "backfill": {
    "draft": { "command": ["node", "scripts/draft-rationale.mjs"], "timeoutSeconds": 120 }
  }
}
```

The command runs from the repository root without a shell, once per version.
It reads one JSON request on stdin, with `protocol`, `instructions`, `unit`,
`change`, `commit`, `code`, `previous`, `evidence` (each item with an `id`)
and `doNotQuote`. It writes one JSON draft on stdout:

```json
{ "rationale": "Why it changed, in one to three sentences.", "cites": ["e1"], "diffOnly": false }
```

Poetics keeps the extracted rationale when the command fails, or when the draft:

- cites evidence it wasn't given;
- sets `diffOnly` when it cites something (`diffOnly` must be true exactly when nothing is cited);
- copies eight or more words from evidence in `doNotQuote`.

A draft from the diff alone lowers confidence to `low`. Pull request and review text is sent only for a
public repository, or with `--draft-private`, and is never quoted. Drafts are
cached in `.poetics/cache/drafts.json`, so a dry run and the `--write` after
it run the command once. The code and evidence go wherever your command
sends them, so pick one your team is allowed to share the repository with.

## Adapters for other languages

Languages the TypeScript checker cannot read, such as Swift and Rust, are read by a
command adapter: a separate program that speaks the adapter protocol
([ADR 0025](decisions/0025-out-of-process-adapter-contract.md)). List it in
`adapters` beside the built-in ones:

```json
{
  "version": 1,
  "adapters": [
    "typescript",
    { "name": "swift", "command": ["poetics-swift"], "include": ["**/*.swift"], "timeoutSeconds": 120 }
  ],
  "include": ["Sources/**", "src/**"]
}
```

There are adapters for Swift, [`poetics-swift`](https://github.com/Pixerate/poetics-swift),
and for Rust, [`poetics-rust`](https://github.com/Pixerate/poetics-rust). Install the
one you need from npm, ready built for macOS and Linux
([ADR 0050](decisions/0050-the-swift-adapter-ships-through-npm.md),
[ADR 0057](decisions/0057-the-rust-adapter-ships-through-npm.md)):

```bash
npm install --save-optional @poetics/adapter-swift
```

```bash
npm install --save-optional @poetics/adapter-rust
```

They are optional dependencies because they have no Windows build: as any other kind,
they would make `npm install` fail there.

Poetics looks for the command in the repository's `node_modules/.bin`, then on
your `PATH`. Install it before `poetics init`, which then sets it up for the
code it finds. Without it, `init` leaves that language out and says how to add it,
or changes nothing when there is no other code.

Rust units include private code
([ADR 0055](decisions/0055-rust-units-include-private-code.md)).

Swift tests are linked to the code they use, as TypeScript ones are
([ADR 0053](decisions/0053-swift-tests-are-linked-through-the-adapter.md)), when
they are in a folder such as `Tests/` or `AppTests/` and named like
`CartTests.swift`. Keep them out of the config's `include`, but inside the
adapter's. To run them with `poetics test`, see
[Swift and Rust tests](testing.md#swift-and-rust-tests).

Rust tests are linked too, with `@poetics/adapter-rust` 0.2.0 or later
([ADR 0058](decisions/0058-rust-tests-are-linked-by-the-adapter.md)). A function tested
in its own file's `tests` module is linked to that file. Any other is linked to each test
file of its crate that uses it.

Files in scope that match an adapter's `include` go to that adapter and to no
other; when two command adapters match a file, the first listed reads it. The
command runs from the repository root without a shell, once per batch of
files, reading one request on stdin and writing one response on stdout (see
[the adapter protocol](data-model.md#the-adapter-protocol)).

If the command cannot be started, fails, times out or writes a response that
breaks the protocol, the run stops with the adapter's error and nothing is
written. A file the adapter reports it could not read keeps its units as they
were: `poetics index` lists it and never records its units as removed.

## Repository layout

```
AGENTS.md                 rules for agents and humans
GOTCHAS.md                pitfalls and workarounds (generated from notes)
.agents/skills/           poetics-orient, poetics-change, poetics-refactor, …
.claude/skills/           a copy, for runtimes that read only this (pnpm skills)
.poetics/
  config.json             adapters, globs, policy
  units/                  one JSON file per unit (source of truth, in git)
  notes/                  one JSON file per gotcha, workaround or invariant
  evidence/               one JSON file per recorded test run
  cache/index.db          SQLite index (gitignored, rebuilt)
schemas/                  JSON Schemas for unit, note and evidence files, config and lock
scripts/                  validate, reindex, bundle-schemas, bundle-skills, skills, site data
packages/
  core/                   unit model, uids, hashes, graph (stubs)
  store/                  JSON store, validation, SQLite index
  adapter-react/          React detection (stub)
  adapter-svelte/         Svelte components through svelte2tsx
  testlink/               Vitest reporter that records test runs as evidence
  mcp/                    MCP tool definitions and the read-only stdio server
  cli/                    poetics CLI (help and changes work; the rest stubbed)
site/                     the GitHub Pages demo (Svelte)
evals/
  tasks/                  benchmark tasks
  fixtures/               sample React and Svelte apps
docs/                     this documentation, plan and decisions
```

## Your first change

1. Read [`AGENTS.md`](../AGENTS.md).
2. Make the change with unit tests.
3. Record it in `.poetics/` ([dogfooding](dogfooding.md)).
4. `pnpm preflight`.
5. `pnpm changeset` if a package's behaviour changed.
6. Commit with a Conventional Commit message.
