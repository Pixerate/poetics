# Change checks and coverage

`pnpm validate` checks that `.poetics/` is consistent with itself. Two more
commands check it against the code ([ADR 0007](decisions/0007-change-check-and-coverage.md)):

| Command | Answers |
| --- | --- |
| `pnpm poetics:check` (`poetics verify`) | Did this change record itself in `.poetics/` properly? |
| `pnpm poetics:coverage` (`poetics coverage`) | How much of the codebase does `.poetics/` cover, and how well? |

Both are CLI commands in `@poetics/cli` (`packages/cli/src/change.ts` and
`coverage.ts`); the `pnpm` scripts run them from source. `verify` exits 1 on
errors and 2 on bad arguments or an unknown ref; `coverage` exits 1 below a
threshold. Both take `--json`.

Both read the scope from `.poetics/config.json` (`include` and `exclude`
globs) and find trackable declarations the way the store expects: exported
functions (hooks when named `use*`) and exported types or interfaces in
`.ts`/`.tsx` files, hashed from `export` to the end of the declaration with
leading TSDoc excluded. Declarations are matched to units by file and name.
`.svelte` files are listed as "not yet indexable" until the Svelte adapter
lands.

## `pnpm poetics:check`

```bash
pnpm poetics:check
```

```bash
pnpm poetics:check --since origin/main --json
```

Compares the working tree (including untracked files) with `--since`
(default `HEAD`; a branch is compared with its merge base). Pull requests run
it in CI against their base branch; `pnpm preflight` runs it against `HEAD`
before you commit.

| Finding | Level | Meaning and fix |
| --- | --- | --- |
| `untracked` | error | A changed file has an export with no unit. Mint a uid and create one; the message gives the line range and hash. |
| `stale` | error | An export changed but its unit's latest `contentHash` is older. Append a version; the message gives the new hash. |
| `orphaned` | error | A unit's declaration is gone from a changed or deleted file. Record lineage if it moved or was renamed, or append a `removed` version saying why it went. |
| `duplicate` | error | Two units claim the same file and name. Merge them with lineage. |
| `rewritten-history` | error | Earlier versions in a unit file were edited or removed. Versions are append-only. |
| `deleted-unit` | error | A unit file was deleted. Restore it and append a `removed` version instead ([ADR 0010](decisions/0010-removed-versions.md)). |
| `missing-lineage` | error | A unit's name or location changed without a new `lineage` entry. |
| `lone-match` | warning | `poetics index` paired a unit only because it was its file's one leftover unit on each side (`via: "lone"`, [ADR 0028](decisions/0028-lone-pair-in-a-file.md)). Check it is the same unit; if not, declare which is which with lineage ([ADR 0029](decisions/0029-inferred-lineage-says-how.md)). |
| `no-links` | warning | A new version cites no issue, task, decision or plan section. Add the one it came from to the version's `links`. Leave it if nothing tracked asked for the change. Not given for a version `poetics backfill` inferred. |
| `repeated-rationale` | warning | Three or more new versions share one rationale. Say what changed for each unit. Versions `poetics backfill` inferred are not counted. |
| `unverified` | warning, or error under `policy.requireEvidence` | A `behaviour` or `interface` version with no fresh passing [evidence](#evidence), and none of the unit's linked tests changed (or it has none); or a linked test's recorded run failed against this code. Add a test for the change, or record a passing run. A test beside the unit that names it, or elsewhere in its package that uses it, is linked by `poetics index`; link any other with the `poetics_link_test` MCP tool, or by hand with `"via": "explicit"`. |
| `stale-evidence` | warning | A recorded run matches no current code, because a dependency, its test files or the lockfile changed. Delete it with `poetics evidence prune --write`, or run the tests again. |
| `stale-docs` | warning | An `interface` version, but the unit's docs were written against an earlier version (its `docsAgainst`, or its first version when it has none). Rewrite them with the `poetics_set_docs` MCP tool, or by hand in both the doc comment and the unit's `docs`; leave it if they still hold ([ADR 0035](decisions/0035-set-docs-writes-source.md)). |
| `callers-not-updated` | warning | An `interface` or `removed` version, but units depending on it got no version. Check each still works with it; leave it if it needed no change. |
| `unreferenced-todo` | warning | The change adds a `TODO`, `FIXME` or `HACK` comment that references nothing. Write `TODO(#123)` for a tracker item or `TODO(note:<id>)` for a note ([ADR 0012](decisions/0012-open-items-as-notes.md)). |
| `unchecked-assumption` | warning | The change records or edits an active `assumption` note with no `check`. Add the test, validator rule or command that would confirm or refute it. |
| `outdated-skills` | warning | Installed skill files are an earlier version's, unedited. Run `poetics init --agents --write` to update them ([ADR 0049](decisions/0049-unedited-skills-are-updated.md)). |
| `changed-rehash` | error | A new `rehash` version, but the code changed since its parent, or its hash is not the code's. A rehash only re-records unchanged code ([ADR 0014](decisions/0014-rehash-versions.md), [ADR 0024](decisions/0024-rehash-after-rule-changes.md)). |

Exit code 1 on any error. Warnings never fail the check: each message says what would clear it, and some may be left as they are. A unit whose latest version has a `b3:` hash is
compared with the hash of its normalised syntax tree, so formatting and
comment-only edits never show as `stale`. A unit still on a provisional `git:`
hash is compared with the hash of its raw text, as recorded before the rehash
([ADR 0014](decisions/0014-rehash-versions.md)).

### Evidence

When `.poetics/evidence/` has recorded test runs
([how to record one](testing.md#recording-evidence)), a changed unit is
**verified** by a passing run of a linked test, as long as the unit, everything
it depends on, the test file and the lockfile are as they were
([ADR 0040](decisions/0040-test-evidence.md)). That clears `unverified` without a
changed test. A linked test whose newest result is a failure leaves the unit
unverified, whatever else passed
([ADR 0041](decisions/0041-a-failing-test-outweighs-a-pass.md)).

To require a recorded run for every `behaviour` and `interface` change, set this
in `.poetics/config.json`:

```json
"policy": { "requireEvidence": true }
```

`unverified` is then an error, and a changed test no longer clears it.

- **Evidence is a claim, not a proof.** Anyone who can write the file can write a
  pass that never happened, so keep running the tests in CI, or at least [re-check them](testing.md#re-checking-evidence-in-ci).
- **It covers the code a unit may use, not every file.** That includes private code
  in its file and exported constants it can import
  ([ADR 0045](decisions/0045-evidence-covers-code-with-no-unit.md)). A change to a
  test helper, a fixture, a file out of scope, or a use the indexer could not
  resolve does not make a run stale.
- With evidence in the store, `verify` indexes all the code in scope, not only
  what changed. Without any, it costs nothing.

## `pnpm poetics:coverage`

```bash
pnpm poetics:coverage
```

| Metric | Covered / total |
| --- | --- |
| `tracked` | Exports in scope that have a unit / exports in scope |
| `fresh` | Tracked units whose latest version matches the code / tracked units |
| `linkedRationale` | Versions with at least one link / versions |
| `reviewed` | Agent-written versions a human approved / agent-written versions |
| `tested` | Units with linked tests / units |
| `documented` | Units with docs / units |

It prints overall figures and one column per area (`packages/<name>`, or the
top-level folder), plus note health: active and retired notes, open items, and
assumptions with no check. It also counts open items written in the code in
scope: `notImplemented()` stubs, and `TODO`, `FIXME` and `HACK` comments with
how many reference nothing ([ADR 0012](decisions/0012-open-items-as-notes.md)). A dash means the area has nothing to
measure for that metric. `--json` gives the full report.

### Thresholds

`policy.coverage` in `.poetics/config.json` sets minimums (0–1) for the
overall figures; the command exits 1 when one is missed, which fails CI.
This repository uses:

```json
"coverage": { "tracked": 1, "fresh": 1, "linkedRationale": 1, "tested": 0.75, "documented": 0.4 }
```

Raise `tested` and `documented` as they improve; never lower a threshold to
get a change through. `reviewed` has no minimum yet, because human review of
agent rationale is not wired into pull requests.

## Adopting Poetics gradually

Start with a narrow `include` (one package), set `tracked` and `fresh` to 1
for it, and widen the scope package by package. The per-area columns show
progress.
