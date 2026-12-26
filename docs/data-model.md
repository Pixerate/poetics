# Data model and store

## Units

A **unit** is anything Poetics tracks: a function, hook, component, context or
type. It has three identifiers:

| Identifier | What it is | Changes when |
| --- | --- | --- |
| `uid` | ULID minted when the unit is first seen | Never, even across renames and moves |
| `contentHash` | Hash of the normalised syntax tree | The logic changes (not formatting) |
| `interfaceHash` | Hash of the public signature | Callers could break |

A unit's **closure hash** also covers everything it depends on, so a component's
closure version changes when any function it uses changes.

### Owned units

A unit declared inside another one has `owner` set to that unit's uid. Today
that means a function a Svelte component's `<script>` or `<script module>`
declares without exporting (#72); what a module script exports is a unit of its
own, with no owner. An owned unit is named and placed like any other
(`location.file` is the component's file, with no `export`), has its own content
and interface hashes, taken from the function as written, and its own versions.

An edit to an owned unit is also an edit to its owner, since the owner's
content hash covers its whole source. So one edit records two versions: one of
the function and one of the component, and the component's version lists each
of its children in `deps` with the content hash it had, whether the markup
calls it or not. That is how a component's version names the child versions it
contains. A Rust method is the exception: it is written in an `impl` block, outside
its type, so an edit to it is not an edit to its owner
([ADR 0055](decisions/0055-rust-units-include-private-code.md)). A child moved out of its component (into a `.ts` file, say) keeps its
uid and loses its `owner`; one moved into a component gains it.

### Docs

`docs` holds the unit's doc comment: its TSDoc, or a Svelte component's
`<!-- @component -->` comment. It is copied from the code when the unit is
created, and `poetics index` copies it again whenever the comment's words
change, with `docsAgainst` set to the version the plan records
([ADR 0037](decisions/0037-index-keeps-docs-in-step.md)); a unit whose code has
no comment keeps its docs. `poetics_set_docs` writes a new doc comment into the source and stores
the same text, with `docsAgainst` set to the `contentHash` of the latest version
([ADR 0035](decisions/0035-set-docs-writes-source.md)). Doc comments never
change a content hash, so new docs need no new version. Stored docs that differ
from the code's are listed as stale by `poetics verify`, and so are docs whose
`docsAgainst` version an `interface` version has since followed.

## Versions

`versions` is an append-only array, oldest first. Each entry has:

| Field | Notes |
| --- | --- |
| `contentHash`, `interfaceHash`, `closureHash` | `b3:<64 hex>` from the indexer, or provisional `git:<40 hex>` in history recorded before the rehash ([ADR 0004](decisions/0004-provisional-hashes.md), [ADR 0014](decisions/0014-rehash-versions.md)) |
| `provisional` | Must be `true` exactly when any hash is `git:` |
| `parent` | Previous version's `contentHash`, or `null` for the first |
| `change` | `created` (first version only), `interface`, `behaviour`, `cosmetic`, `rehash` (the same code re-recorded under the indexer's current hashes: straight after a `git:` version, ADR 0014, or after a `b3:` version whose interface hash the adapters' rules now compute differently, ADR 0024), or `removed` (last version only) |
| `commit` | Commit that introduced it; omitted in hand-written entries and backfilled from git |
| `actor` | `{ kind: "human" }` or an agent with `tool`, `model`, `session`, `task`, `reviewed` |
| `rationale` | Why this unit changed, citing its source |
| `links` | URLs or typed references `{ kind, ref, url? }` — never issue content |
| `deps` | `uid → contentHash` of each dependency when this version was captured |
| `inferred` | Set only when `poetics backfill` inferred the rationale from evidence instead of anyone recording it: `{ by, confidence, sources, drafted, reviewed }`. `confidence` (`high`, `medium`, `low`) is computed from how specifically the evidence speaks to this unit ([ADR 0011](decisions/0011-backfill.md), [ADR 0018](decisions/0018-backfill-confidence-is-unit-specific.md)) |
| `prehistory` (on the unit) | Versions from before the unit was first recorded, reconstructed from git by `poetics backfill --history` and each marked `inferred`, oldest first. `created` first, a parent chain of its own, never `removed` or `rehash`, and every entry has a `commit`: it is joined to `versions` by commit, not by `parent`. Write-once: it may only be extended further back, when its old first entry alone may gain a parent and a change class ([ADR 0011](decisions/0011-backfill.md)) |

Human authorship and dates come from git. Agent provenance is stored because git
only records the committer.

## Files

```
.poetics/
  config.json           validated by schemas/config.schema.json
  units/<uid>.json      validated by schemas/unit.schema.json
  notes/<id>.json       validated by schemas/note.schema.json
  evidence/<id>.json    validated by schemas/evidence.schema.json
  poetics.lock          optional, validated by schemas/lock.schema.json
  cache/index.db        gitignored SQLite index
  cache/typescript.json gitignored per-file cache of the TypeScript indexer
```

The JSON files are the source of truth ([ADR 0002](decisions/0002-hybrid-json-sqlite-store.md)).
Each file carries `"$schema": "../../schemas/unit.schema.json"` so editors
validate as you type.

### Rules beyond the schema

`checkStore` (run by `pnpm validate` and `poetics verify`) also enforces:

- the filename matches the `uid`, and no uid appears twice;
- each version's `parent` is the previous `contentHash`, no version repeats the
  `contentHash` of the one straight before it (a revert to earlier code may
  repeat an earlier one, [ADR 0032](decisions/0032-reverts-repeat-a-content-hash.md)),
  and only the first version is `created`;
- `provisional` matches the hash family, and `allowProvisionalHashes: false`
  forbids a provisional hash in a live unit's latest version (history keeps
  its `git:` hashes);
- a `rehash` version has only `b3:` hashes and follows a `git:` version, or
  repeats its `b3:` parent's `contentHash` with a different `interfaceHash`
  after an adapter rule change ([ADR 0024](decisions/0024-rehash-after-rule-changes.md)),
  and a note anchored to a unit stays confirmed through rehash versions;
- `location.file`, linked test files, `owner` and `deps` all point at things that
  exist (unknown lineage uids are warnings);
- `docsAgainst` is the `contentHash` of one of the unit's versions;
- lock pins refer to known units;
- `removed` is only ever the last version ([ADR 0010](decisions/0010-removed-versions.md)).

### Removed units

Unit files are never deleted. When an export is deleted from the code, its unit
gains a final version with `"change": "removed"`, a rationale saying why, and
`contentHash` set to git's empty-blob hash
(`git:e69de29bb2d1d6434b8b29ae775ad8c2e48c5391`, `REMOVED_CONTENT_HASH` in
`@poetics/core`), marked `provisional` and with no interface or closure hash. A
removed unit's `location.file` and linked tests need not exist; drift and
coverage skip it; live units that still depend on it get a warning. An export
that later reappears with the same name gets a new uid.

### Sharding

`store.layout` is `flat` by default. For very large monorepos it can be
`sharded`, which stores `units/<first two uid characters>/<uid>.json`, the way
git stores objects. Readers already accept both layouts; switching is a file
move plus a config change.

## Notes

Gotchas, workarounds and invariants are **notes**: one JSON file each in
`.poetics/notes/`, anchored to what they are about
([ADR 0006](decisions/0006-notes-replace-gotchas.md)). So are open items:
assumptions, considerations and anchors for planned work
([ADR 0012](decisions/0012-open-items-as-notes.md)), which reach an agent
when it touches the code they are about.

| Field | Notes |
| --- | --- |
| `id` | ULID; the filename |
| `kind` | Problems met: `gotcha` (surprise and fix), `workaround` (deliberate detour), `invariant` (a rule to keep). Open items: `assumption` (relied on, not verified), `consideration` (to weigh later), `planned` (work intended on this code) |
| `area` | Grouping in `GOTCHAS.md`: `tooling`, `node`, `schemas`, `sqlite`, `store`, `releases`, … |
| `title` | Plain text |
| `symptoms`, `cause`, `fix` | Problems met only, and required for them. `symptoms` is the exact text seen (errors, log lines), never paraphrased, so errors can be matched to notes |
| `statement` | Open items only, and required for them: the assumption, consideration or work in one or two sentences |
| `consequence` | Assumptions only, and required: what breaks if it is false |
| `trigger` | Considerations only, optional: the condition that makes it relevant. A condition on a dependency's version is an `anchors.dependencies` range instead |
| `outcome` | Resolved assumptions only, and required for them: `confirmed` or `refuted` |
| `anchors` | `units` (`uid` plus `observedAt`, the contentHash it was confirmed against), `paths`, `dependencies` (`name` and semver `range`), `commands` |
| `check` | The `test`, `validator` rule, `command` or `config` that catches it |
| `status` | `active`, `resolved` (needs `resolvedBy`) or `superseded` (needs `supersededBy`) |
| `actor`, `links` | As on versions |

`checkStore` validates each note's schema, that its id matches its filename,
that anchored units and paths and `test`/`config` check files exist, and that
`supersededBy` names another note. An open item needs at least one anchor: one
about nothing in the code belongs in an issue. A `planned` note should link
its tracker item, whose status is authoritative; without one it stands alone. It **warns** when an active note's anchored
unit has a newer version than `observedAt`: confirm the note still holds and
update `observedAt`, or retire it.

`GOTCHAS.md` is generated by `renderGotchas` (`poetics gotchas`): active
gotchas, workarounds and invariants in full, grouped by area and ordered by
id, then a table of retired ones. Open items are left out, since the file is
read before starting work and they would dilute it; `poetics_notes` with
`kind` lists them. CI runs
`pnpm gotchas --check`. Only a file that starts with the generated header is
ever rewritten: a `GOTCHAS.md` someone wrote by hand is left as it is, by the
command and by `poetics_record_note`, and both say so.

## Evidence

A recorded test run is **evidence**: one JSON file in `.poetics/evidence/`,
saying which tests passed or failed against which code
([ADR 0040](decisions/0040-test-evidence.md)). The Vitest
reporter in `@poetics/testlink` writes them (see
[Recording evidence](testing.md#recording-evidence)), and `poetics verify` reads
them ([Change checks](checks-and-coverage.md#evidence)).

| Field | Notes |
| --- | --- |
| `id` | ULID; the filename. It also says when the run was recorded |
| `actor` | As on versions: who ran the tests |
| `runner`, `runtime` | `name` and `version` of each, such as `vitest` and `node` |
| `lockfile` | Its `file` and `hash` |
| `tree` | One hash of every file that may affect a test, private code and fixtures included, when it could be known ([ADR 0043](decisions/0043-what-ci-re-checks.md)). Only `poetics evidence recheck` uses it |
| `testFiles` | Each test file that ran, once: its `file`, its `hash`, and `tests`, each with a `name` and an `outcome` (`passed`, `failed` or `skipped`). A name may repeat: a test that passed on a retry has both outcomes. A file that failed without a failing test has a `failed` entry named after the file |
| `units` | `uid → { contentHash, closureHash }` at the time of the run, for each unit linked to those tests. This closure also covers code with no unit that the unit may use, such as private code in its file ([ADR 0045](decisions/0045-evidence-covers-code-with-no-unit.md)), but not a use the indexer could not resolve |

Every hash is `b3:`. A file's is `fileHash` in `@poetics/core`, which ignores
CRLF line endings. The links from tests to units stay in the unit files. Their
`verifiedAgainst` field is no longer used, and is kept so existing files stay
valid.

**Evidence is a claim, not a proof:** whoever wrote the file could have written
a pass that never happened. It is also **not history**: it is the only tracked
part of `.poetics/` that may be deleted, since running the tests again makes
more.

`checkStore` validates each file's schema, that its id matches its filename and
is used once, and that no test file is listed twice. It **warns** that evidence
is stale when none of its units' latest versions has the `contentHash` it
recorded, including units that were removed or are not in the store. `poetics verify`
also warns when a dependency, the test file or the lockfile changed, which only
the code can show.

## The SQLite index

`@poetics/store`'s `rebuildIndex` builds `.poetics/cache/index.db` with
`node:sqlite`:

| Table | Contents |
| --- | --- |
| `unit_files` | Path, SHA-256 of the file bytes, uid — drives incremental rebuilds |
| `units` | One row per unit with its latest content hash and version count |
| `versions` | Every version, flattened, with `inferred_confidence` for backfilled ones |
| `deps` | The newest version's dependencies; indexed by `to_uid` for reverse lookups |
| `test_links`, `lineage` | Flattened from the unit file |
| `evidence_files` | As `unit_files`, for evidence |
| `evidence`, `evidence_tests`, `evidence_units` | Each recorded run, its tests' outcomes in order, and the units it covered, indexed by `uid` |
| `units_fts` | FTS5 table of each unit's name (with its camelCase parts), docs and every version's rationale, for `searchUnits` |
| `meta` | `schema_version` |

Guarantees, covered by tests in `packages/store/src/index-db.test.ts`:

- **Incremental:** files with unchanged bytes are skipped.
- **Disposable:** deleting `cache/` and rebuilding gives an identical dump.
- **Atomic:** a rebuild runs in one transaction; an unreadable unit or evidence file
  rolls it back.
- **Never migrated:** a different `INDEX_SCHEMA_VERSION` drops the tables and
  rebuilds.

When you add a column or table, bump `INDEX_SCHEMA_VERSION` and add it to the
`TABLES` list so `dumpIndex` compares it.

## The adapter protocol

Adapters for languages the TypeScript checker cannot read run out of process
([ADR 0025](decisions/0025-out-of-process-adapter-contract.md)). For each batch
the core writes a request on the adapter's stdin and reads a response from its
stdout:

- [`schemas/adapter-request.schema.json`](../schemas/adapter-request.schema.json):
  `protocol`, the repository `root`, and `files`, each a relative `path` with
  an optional `text` (the file as it was at a commit). `tests` asks what each file's
  tests use as well.
- [`schemas/adapter-response.schema.json`](../schemas/adapter-response.schema.json):
  `protocol`, the `adapter`'s name, version and `rules`, and one entry per
  file with its `units` or an `error`. Each unit has a `key` (`path#name`),
  kind, framework, lines, hashes (`b3:` only), fingerprint, `signatureText`,
  `edges` (each with a `resolution`, `exact` or `name`) and `unresolved` uses.
  A file can have `testUses`, the keys of the units its test code uses
  ([ADR 0058](decisions/0058-rust-tests-are-linked-by-the-adapter.md)).

The `kind` and `framework` of a unit come from the unit schema, so an adapter
can only report what the store can hold. Swift brought `swiftui` as a
framework and `conforms-to` as an edge kind, a type naming a protocol or
superclass it adopts ([ADR 0026](decisions/0026-swift-units.md)). `checkAdapterResponse` in
`@poetics/core` checks what the schemas cannot: every path was requested and
answered once, keys are unique and start with their file, and owners and edge
targets are units in the batch. A requested file with no units, an error or
no entry is reported as not read, and its units are kept.

Inside the core, every reader of code goes through `CodeAdapter` in
`@poetics/cli`: `index` reads files on disk as one program, with edges and
interface hashes, and `readTexts` reads files from text, such as a file at an
earlier commit, with hashes, fingerprints and signature text only. Indexing,
rehash, backfill, the MCP server and the evals call `adaptersFor` and never an
indexer directly. The TypeScript indexer, with its React and Svelte plugins, is
the in-process adapter. Each command adapter in the config's `adapters` is an
out-of-process one, answering the same two calls with protocol requests (see
[Adapters for other languages](getting-started.md#adapters-for-other-languages)).
`index` also returns the files an adapter could not read, whose units
`poetics index` and the MCP server leave as they were.

Example batches live in
[`schemas/fixtures/adapter/`](../schemas/fixtures/adapter/README.md), for
adapters in other repositories to test against. When you change the protocol,
bump `ADAPTER_PROTOCOL` and the schemas' `protocol` together, and update the
fixtures.

## The TypeScript indexer's cache

`@poetics/adapter-typescript` keeps what it found per file in a JSON cache
(`cache/typescript.json` by convention; the caller passes the path). Each entry
holds the file's units, with their hashes, signatures and edges, under a key:
a Merkle hash of the file's path, its text and whether it is in scope, over
every project file it imports, directly or not. Unchanged keys skip the
checker. Beside the entries, the cache keeps each file's facts under its own
hash: the specifiers it imports (read from the transformed code for a file a
plugin transforms, such as a `.svelte` component) and whether it can change
globals (a script, or a `declare global` or `declare module` augmentation). An
unchanged file is then neither read for its imports nor transformed to find
them, and when some files miss, the program is rooted at those files and the
ones that change globals: whatever they import loads by itself, and every
other file, transformed or not, stays unread. The whole cache is dropped when its environment changes: the cache
format (`CACHE_VERSION` in `indexer.ts`), the TypeScript version, the compiler
options or the lockfile. Like `index.db`, it is disposable.

Each indexed unit carries three hashes, all `b3:`:

| Hash | Over |
| --- | --- |
| `contentHash` | The normalised syntax tree of all the unit's declarations, its own name left out. Comments, formatting, quote style, redundant parentheses, numeric spelling, quoted keys, export style and JSX re-wrapping never change it. |
| `runtimeHash` | The same tree with types, type-only declarations and TypeScript-only modifiers erased. Equal runtime hashes with different content hashes mean a types-only change. |
| `interfaceHash` | The signature: for functions and hooks, the visible overloads' type parameters, parameters (rest, optional, type, default value; not names) and return type, with omitted types as the checker prints them; for components, the props type, default prop values from the props destructuring and a forwarded ref type; for contexts, the value type and the default value (always none for a Svelte context, ADR 0021); for types, their structure. |

Each unit also carries a `fingerprint` for identity matching: one 16-hex hash
per internal node of the content tree, over that node and the two levels below
it, sorted, with repeats numbered (`hash#2`) so it counts like a multiset. An
edit changes only the entries near it.

Global declarations reached without an import are not part of a file's key.

## Identity matching

`matchIdentities` in `@poetics/core` decides which unit in the code now is which
tracked unit. It takes the earlier snapshot's units paired with their uids
(`trackedUnits` pairs live store units with the code at their recorded file and
name), the current snapshot's units, and any declared lineage. It works in
stages and never revisits a decision:

1. **Declared lineage.** Renames and moves name one uid and one target. A split
   names one uid and its parts; the first part keeps the uid and the others are
   created with `{ "kind": "split", "uids": [<original>] }`. A merge names the
   merged uids and one target; the first uid survives and the rest are removed,
   marked `mergedInto`. A declaration the snapshots disagree with is rejected
   with a reason, for example a "move" whose unit is still at its old place, or a
   "rename" that kept its name.
2. **File and name.** A unit at the same place, in the same namespace (types and
   values apart), is the same unit, edited or not.
3. **Content hash.** A unique pair with the same content hash is a rename or move.
   Among several units sharing content, those whose name appears once on each
   side pair by name, as when a file of empty default implementations moves;
   the rest are matched if one pair is left, and held for stage 5 otherwise.
4. **Similarity.** Jaccard similarity of fingerprints, for units with at least 8
   entries, at 0.65 or more. A pair is matched only when neither unit resembles
   anything else above the threshold. In a group where units resemble several
   others, those whose name appears once on each side pair by name when their
   own pair is above the threshold, as when copies of one pattern are edited
   while their file moves; the rest of the group is held.
5. **Owner** ([ADR 0027](decisions/0027-members-follow-their-owner.md)). When a
   unit's owner (from the store's `owner`, and the adapter's on the other side)
   was matched, the unit pairs with the one unit owned by that match with the
   same name within it: `default` in both `JSONEncoding.default` and
   `JSONEncodingGate.default`. Repeated until nothing new is found, so nested
   types bring their members. In Rust, the name within
   `<Canvas as From<Size>>::from` is `<_ as From<Size>>::from`, and when a trait
   was renamed, the methods that implement it pair with those whose names
   differ in the trait's name alone, and a renamed method of a trait pairs
   within its implementation, by content or as the one left
   ([ADR 0056](decisions/0056-rust-methods-follow-their-type-and-trait.md)).
   Then what the held groups still have open is
   decided as before: one pair left matches, and the rest is queued.
6. **Lone pair** ([ADR 0028](decisions/0028-lone-pair-in-a-file.md)). When a
   file has exactly one tracked unit and one code unit of a namespace still
   open, they pair if their similarity is at least 0.2, whatever their size,
   or at any similarity if they keep their base name (the name before any
   argument labels, [ADR 0030](decisions/0030-lone-pair-keeps-base-name.md)),
   with `via: "lone"`. This keeps small functions that are renamed and edited
   together, which score too low or are too small for stage 4.

`poetics index` runs this on every unit that is no longer at its recorded
place, with the code at `--since` (default `HEAD`) as the earlier snapshot,
and the code in the working tree as the current one. Units still at their place
are either up to date or get a version, and units someone already moved by hand
are up to date. Queued matches are reported on every run until someone declares
them; nothing is stored for them, since the next run finds them again.

Test links follow their files: when git reports a file in a live unit's
`tests` as renamed since `--since`, the link's `file` is rewritten to the new
path, whether or not the unit itself moved. A test file moved without git
seeing the rename (deleted and re-added unstaged) is not followed as a rename,
but the test linking below catches the common case.

A unit's test files are linked with `"via": "static"`
([ADR 0048](decisions/0048-tests-are-linked-by-what-they-use.md)). They are the
one beside it that names it (`a.ts` and `a.test.ts`, or `A.svelte` and
`A.test.ts`) or, when there is none, every `*.test.*` or `*.spec.*` file of the
same package that uses it, wherever the package keeps them. For Swift they are the
test files of the same `Package.swift` with an edge to it, by the adapter's reading
([ADR 0053](decisions/0053-swift-tests-are-linked-through-the-adapter.md)). For Rust they
are the unit's own file, when tests in it use the unit, or else the files with such tests
under the same `Cargo.toml` ([ADR 0058](decisions/0058-rust-tests-are-linked-by-the-adapter.md)).
They are linked when the unit is created, and when a test file is added or changed since
`--since` and the unit has no link to it yet. The unit is looked for at its new place and by its
new name, so a test rewritten beside a moved or renamed unit is found. If the
unit links test files deleted since `--since`, the new file replaces them
instead of joining them, and links that end up the same are kept once. Linking
writes only `tests`, so it needs no rationale. Any other test is linked with `"via": "explicit"`, by the
`poetics_link_test` MCP tool or by hand.

Whatever is left over is created or removed. Matches carry the lineage entries
(`move`, `rename`, `merge`) their unit files should gain. An entry from a
similarity or lone match also records how it was found, with `via`
(`"similarity"` or `"lone"`) and `score`, so a reviewer can find the ones that
rest on shape alone; `poetics:check` warns on new lone entries
([ADR 0029](decisions/0029-inferred-lineage-says-how.md)). Splits and merges are
only ever applied when declared, never inferred.

The defaults come from this repository. The closest unrelated pair of functions
scores 0.61. The move of `resolveUnit` in `a5da380`, which also renamed a
parameter used in every statement, scores 0.68. With no declarations, matching
the code before and after commits `9cda7f2`, `a5da380` and `98015d7` agrees
with the hand-recorded store for every unit.
