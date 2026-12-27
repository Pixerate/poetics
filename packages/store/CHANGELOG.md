# @poetics/store

## 0.18.2

### Patch Changes

- [#210](https://github.com/Pixerate/poetics/pull/210) [`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed) Thanks [@surrealroad](https://github.com/surrealroad)! - Rust units are linked to the tests that use them, including tests in the same file, with `@poetics/adapter-rust` 0.2.0. The adapter protocol gains an optional `tests` on a request and `testUses` on a file
- Updated dependencies [[`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed)]:
  - @poetics/core@0.18.0

## 0.18.1

### Patch Changes

- Updated dependencies [[`9a68302`](https://github.com/Pixerate/poetics/commit/9a68302450cf98d2df7577214b1a266fa0d48a85)]:
  - @poetics/core@0.17.2

## 0.18.0

### Minor Changes

- [#205](https://github.com/Pixerate/poetics/pull/205) [`6272710`](https://github.com/Pixerate/poetics/commit/6272710d750d1d35cff0e6e2caa57ff18bab318f) Thanks [@surrealroad](https://github.com/surrealroad)! - An adapter can name the command that runs its language's tests: `"test": { "command": ["swift", "test"] }` in its config entry. `poetics test`, `poetics evidence recheck` and the pre-push hook run it when a change needs any of those tests, and leave it alone for a change to another language's code.

## 0.17.0

### Minor Changes

- [#192](https://github.com/Pixerate/poetics/pull/192) [`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a) Thanks [@surrealroad](https://github.com/surrealroad)! - Never overwrite a `GOTCHAS.md` that Poetics did not generate. `poetics_record_note` and `poetics gotchas` replaced a hand-written file with the generated one; both now leave it alone and say so. The store exports `syncGotchas`, the one function that writes the file.

## 0.16.1

### Patch Changes

- Updated dependencies [[`018d7e0`](https://github.com/Pixerate/poetics/commit/018d7e02bee21b73eb09b900094916a6ecbb4b44)]:
  - @poetics/core@0.17.1

## 0.16.0

### Minor Changes

- [#184](https://github.com/Pixerate/poetics/pull/184) [`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence recheck` for CI (ADR 0043). It runs the tests a change needs that no recorded run shows passing on exactly the same files, runs a random sample of the others again, and fails if any result is not as recorded. `policy.recheck` sets the sample and the paths that always run. Evidence gains an optional `tree`, one hash of every file that may affect a test, and the Vitest reporter writes to `POETICS_EVIDENCE_DIR` when it is set.

### Patch Changes

- Updated dependencies [[`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945)]:
  - @poetics/core@0.17.0

## 0.15.1

### Patch Changes

- [#183](https://github.com/Pixerate/poetics/pull/183) [`8214b96`](https://github.com/Pixerate/poetics/commit/8214b9605e82858d94aecd99a42d9b83b2e28eb1) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence prune`, which deletes recorded test runs that match no current code (ADR 0040); a dry run without `--write`. `poetics verify` names it in its warnings about stale evidence.

## 0.15.0

### Minor Changes

- [#181](https://github.com/Pixerate/poetics/pull/181) [`b1fce35`](https://github.com/Pixerate/poetics/commit/b1fce35c1f9cfd1e46a12c1580f5cff3be1eb66b) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics test`, which runs the tests a change affects with the command in `test.command`: those linked to the units it reaches, and the test files it changed. It runs the whole suite, and says why, when it cannot tell (ADR 0042). `--list` shows the tests without running them.

## 0.14.0

### Minor Changes

- [#179](https://github.com/Pixerate/poetics/pull/179) [`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` reads recorded test runs (ADR 0040, ADR 0041). A fresh passing run clears `unverified` without a changed test, a recorded failure is reported even when a test changed, and evidence that matches no current code is reported as `stale-evidence`. The new `policy.requireEvidence` setting makes `unverified` an error that only a recorded pass clears. `@poetics/testlink` now records a file that did not load against units linked to a test in it by name.

## 0.13.0

### Minor Changes

- [#178](https://github.com/Pixerate/poetics/pull/178) [`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.

## 0.12.0

### Minor Changes

- [#177](https://github.com/Pixerate/poetics/pull/177) [`6152090`](https://github.com/Pixerate/poetics/commit/6152090974b3d612378a8ee454a7058dcebfe5c8) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the format for test evidence (ADR 0040): the `Evidence` type and `fileHash` in `@poetics/core`, and `evidence.schema.json`, `readEvidenceFiles`, a store check and index tables in `@poetics/store`. `checkStore` also returns how many evidence files it checked. Nothing records evidence yet.

### Patch Changes

- Updated dependencies [[`6152090`](https://github.com/Pixerate/poetics/commit/6152090974b3d612378a8ee454a7058dcebfe5c8)]:
  - @poetics/core@0.16.0

## 0.11.2

### Patch Changes

- [#161](https://github.com/Pixerate/poetics/pull/161) [`a6be739`](https://github.com/Pixerate/poetics/commit/a6be7391b680a72b1324c0470995405d221ff2d3) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` finds a test written beside a moved or renamed unit at its new place and by its new name. If the unit links test files deleted since the base, the new test replaces them instead of joining a link that leads nowhere. `relinkTests` keeps links that end up the same once.

## 0.11.1

### Patch Changes

- Updated dependencies [[`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f)]:
  - @poetics/core@0.15.0

## 0.11.0

### Minor Changes

- [#150](https://github.com/Pixerate/poetics/pull/150) [`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_set_docs` (ADR 0035). It writes a unit's docs as its doc comment in the source: a TSDoc block above the declaration that keeps existing tags, or a Svelte component's `<!-- @component -->` comment. It then stores them with the new unit field `docsAgainst`, the `contentHash` of the latest version. The CLI exports `writeDocs` and `withDocComment`. The store's `setDocs` is implemented, the unit schema gains `docsAgainst`, and `checkStore` reports a `docsAgainst` that matches none of the unit's versions.

### Patch Changes

- Updated dependencies [[`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311)]:
  - @poetics/core@0.14.0

## 0.10.2

### Patch Changes

- [#148](https://github.com/Pixerate/poetics/pull/148) [`a1e2774`](https://github.com/Pixerate/poetics/commit/a1e2774b80d3f07cd5a0ace73ba14b004db91554) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` links a test file added or changed beside a unit that names it (`a.ts` and `a.test.ts`, `A.svelte` and `A.test.ts`), as it already did when creating a unit, and reports it as `= <unit> tests: + <file>` with a `linked` count. `IndexPlan` gains `linked`. The store's `linkTest` is implemented. The `unverified` warnings now name the sibling test path to write, instead of the `poetics_link_test` MCP tool, which is still a stub.

## 0.10.1

### Patch Changes

- [#145](https://github.com/Pixerate/poetics/pull/145) [`e6ba63f`](https://github.com/Pixerate/poetics/commit/e6ba63f210e8206684ad3729960371cd35d53daf) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify`'s warnings now say what clears each one. The no-links, unverified, repeated-rationale and callers-not-updated warnings, and the store's warning for a dependency on a removed unit, name the links or test to add, the MCP tool that records it, and when the warning may be left. When there are warnings, the summary line says they do not fail verify.

## 0.10.0

### Minor Changes

- [#138](https://github.com/Pixerate/poetics/pull/138) [`2f41d04`](https://github.com/Pixerate/poetics/commit/2f41d0460d7961c9ab9a90e4c32adfe203795c75) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` now validates `.poetics/` against the JSON Schemas and store rules, using the schemas `@poetics/store` now ships. New `poetics uid [count]` and `poetics gotchas [--check]` commands replace this repository's scripts, so the skills name only `poetics` commands (ADR 0033).

## 0.9.1

### Patch Changes

- [#131](https://github.com/Pixerate/poetics/pull/131) [`967b81a`](https://github.com/Pixerate/poetics/commit/967b81ad7f96109294c33253fc3e8dd0799f8f71) Thanks [@surrealroad](https://github.com/surrealroad)! - Accept a version that reverts code to an earlier one: `checkStore` now only rejects a version that repeats the `contentHash` of the version straight before it, so `pnpm validate` agrees with `poetics verify` on reverts. Notes anchored at a hash stay confirmed when the code is reverted to it, and `linkedSignals` lists every version that links an issue (ADR 0032).

## 0.9.0

### Minor Changes

- [#120](https://github.com/Pixerate/poetics/pull/120) [`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb) Thanks [@surrealroad](https://github.com/surrealroad)! - Notes can record open items: an `assumption` (something the code relies on that nobody has verified, with the `consequence` if it is false), a `consideration` (something to weigh later, with an optional `trigger`) and `planned` work (linked to its tracker item), each with a `statement` and at least one anchor (ADR 0012). `Note` is now a union of `ProblemNote` (gotchas, workarounds and invariants, with symptoms, cause and fix) and `OpenItemNote`, told apart with `isOpenItem` and `isProblemNote`.
  
  - `GOTCHAS.md` leaves open items out, and `pnpm validate` refuses one with no anchor.
  - `poetics_notes` takes a `kind`, alone or with other criteria, and context packs show open items by their statement. `poetics_record_note` records the new kinds.
  - `poetics:check` warns on a `TODO`, `FIXME` or `HACK` comment a change adds with no reference (`TODO([#123](https://github.com/Pixerate/poetics/issues/123))` or `TODO(note:<id>)`), and on an active assumption with no check.
  - `poetics:coverage` counts open items, assumptions with no check, `notImplemented()` stubs and `TODO` comments. `computeCoverage` takes the source text in scope as an optional last argument.

### Patch Changes

- Updated dependencies [[`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb)]:
  - @poetics/core@0.13.0

## 0.8.6

### Patch Changes

- Updated dependencies [[`9d4f365`](https://github.com/Pixerate/poetics/commit/9d4f3653e819835a169f29faef1bfced212a4c13)]:
  - @poetics/core@0.12.1

## 0.8.5

### Patch Changes

- Updated dependencies [[`34f52a4`](https://github.com/Pixerate/poetics/commit/34f52a476161663e3bcbd366dd10843945be676d)]:
  - @poetics/core@0.12.0

## 0.8.4

### Patch Changes

- Updated dependencies [[`ca788fc`](https://github.com/Pixerate/poetics/commit/ca788fcc13dc1cf68236498f9d3ae3d0794f64ff)]:
  - @poetics/core@0.11.0

## 0.8.3

### Patch Changes

- Updated dependencies [[`2f231bb`](https://github.com/Pixerate/poetics/commit/2f231bb16b80aa7179c98368d26187d10437d093)]:
  - @poetics/core@0.10.1

## 0.8.2

### Patch Changes

- Updated dependencies [[`6e5eb18`](https://github.com/Pixerate/poetics/commit/6e5eb18a1e9583c97fb0616951d0b2522279132c)]:
  - @poetics/core@0.10.0

## 0.8.1

### Patch Changes

- Updated dependencies [[`fced8bb`](https://github.com/Pixerate/poetics/commit/fced8bba9c370f28f0a5fd9a9c5ea683b2ef5847)]:
  - @poetics/core@0.9.1

## 0.8.0

### Minor Changes

- [#96](https://github.com/Pixerate/poetics/pull/96) [`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07) Thanks [@surrealroad](https://github.com/surrealroad)! - Run out-of-process adapters (ADR 0025). An `adapters` entry can be a command adapter, `{ name, command, include, timeoutSeconds }`, run once per batch with the adapter protocol on stdin and stdout. Its files go to it alone, a failing or malformed response stops the run with nothing written, and files it cannot read keep their units. `Framework` gains `swiftui` and `EdgeKind` gains `conforms-to` (ADR 0026). `adapterResponseProblems` checks a response's shape without loading the schemas, and the store gains `commandAdapterFor`, `commandAdapters` and `typescriptReads`. `checkChange` now reads code through the adapters too.

### Patch Changes

- Updated dependencies [[`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07)]:
  - @poetics/core@0.9.0

## 0.7.0

### Minor Changes

- [#94](https://github.com/Pixerate/poetics/pull/94) [`afb6e69`](https://github.com/Pixerate/poetics/commit/afb6e6933344ab3af3ea2bd6a0fa1816d67a1245) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the out-of-process adapter protocol (ADR 0025): `AdapterRequest`, `AdapterResponse` and `checkAdapterResponse` in `@poetics/core`, and `adapterRequest` and `adapterResponse` validators in `@poetics/store`, backed by `schemas/adapter-request.schema.json` and `schemas/adapter-response.schema.json`.

### Patch Changes

- Updated dependencies [[`afb6e69`](https://github.com/Pixerate/poetics/commit/afb6e6933344ab3af3ea2bd6a0fa1816d67a1245)]:
  - @poetics/core@0.8.0

## 0.6.0

### Minor Changes

- [#92](https://github.com/Pixerate/poetics/pull/92) [`c730697`](https://github.com/Pixerate/poetics/commit/c7306970ae3e91f5b53294ea588a7d67b5fb5ef7) Thanks [@surrealroad](https://github.com/surrealroad)! - Re-record interface hashes that adapter rule changes made stale (ADR 0024). `poetics index` and `poetics rehash` now append a `rehash` version for unchanged `b3:` code whose interface hash the adapters compute differently, so the next edit is no longer misclassified as `interface`. The store check allows that rehash to repeat its parent's `contentHash`, and the change check accepts it on a `b3:` parent. `RehashEntry` gains `reason`. `poetics rehash` now finds Svelte components, which it missed by looking them up as `default`.

## 0.5.1

### Patch Changes

- [#79](https://github.com/Pixerate/poetics/pull/79) [`b4f919b`](https://github.com/Pixerate/poetics/commit/b4f919b0dc50e691122491e815ba72aa99472d4b) Thanks [@surrealroad](https://github.com/surrealroad)! - Track functions declared in a Svelte component's `<script>` and `<script module>` as child units owned by the component ([#72](https://github.com/Pixerate/poetics/issues/72)). Each has its own content hash, taken from the function as written, and its own interface and edges from the checker. An edit to one records a version of it and of its component, and the component's version lists its children's hashes in `deps`. Detected and indexed units gain `owner`; a component's edges no longer include what its script functions use; drift, the MCP code view and `poetics index` now include owned units; `relocateUnit` sets or clears the owner when a unit moves.

## 0.5.0

### Minor Changes

- [#76](https://github.com/Pixerate/poetics/pull/76) [`6c48ba7`](https://github.com/Pixerate/poetics/commit/6c48ba70a55ffd521055226e4896a910a48d05e0) Thanks [@surrealroad](https://github.com/surrealroad)! - Svelte components are indexed (ADR 0020). `@poetics/adapter-svelte` now exports `sveltePlugin`, a framework plugin for the TypeScript indexer that replaces the `createSvelteAdapter` stub. Each `.svelte` file is turned into TypeScript by `svelte2tsx` and read by the same checker as every other file, so components and `.ts` code resolve to each other. Each component is one `component` unit, hashed from its source as written, with its props type as its interface and `renders` edges to the components it uses.
  
  `FrameworkPlugin` gains `extensions`, `transform`, `ambient` and `detect` for files that are not TypeScript, and `version` may be a string. `filesInScope` reads `.svelte` files when the `svelte` adapter is configured, and `poetics index`, `verify`, `coverage`, `backfill` and the MCP tools use the Svelte plugin when it is.

## 0.4.1

### Patch Changes

- Updated dependencies [[`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353)]:
  - @poetics/core@0.7.0

## 0.4.0

### Minor Changes

- [#61](https://github.com/Pixerate/poetics/pull/61) [`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --draft` drafts each version's rationale through a command the repository configures in `backfill.draft.command` (ADR 0017); Poetics names no model or provider. The command reads one JSON draft request on stdin and writes one JSON draft on stdout. Poetics keeps the extracted rationale unless the draft cites only evidence it was given, sets `diffOnly` exactly when it cites nothing, and quotes no pull request or review text. Pull request text is sent only for public repositories or with `--draft-private`. Drafts are cached in `.poetics/cache/drafts.json`. `IssueTracker` gains an optional `visibility`, and the config schema gains `backfill.draft`.

### Patch Changes

- Updated dependencies [[`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9)]:
  - @poetics/core@0.6.0

## 0.3.2

### Patch Changes

- Updated dependencies [[`f14d1a4`](https://github.com/Pixerate/poetics/commit/f14d1a4a510a7a89f7e12e9f8133684b76f7c131)]:
  - @poetics/core@0.5.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`299615f`](https://github.com/Pixerate/poetics/commit/299615fadd2c5f4f62c2372e564af4833896a6e5)]:
  - @poetics/core@0.4.0

## 0.3.0

### Minor Changes

- [#51](https://github.com/Pixerate/poetics/pull/51) [`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics backfill --history` (ADR 0011). It walks the first-parent history, follows each unit through renames and moves with identity matching, and records the versions from before its unit file was committed in a new write-once `prehistory`, each marked `inferred` with rationale from its commit. A unit's prehistory stops where a match would only be queued. `poetics log` and `poetics why` show prehistory, and `poetics verify` and the store's checks enforce its rules. The store gains `setPrehistory` and `extendsPrehistory`.

- [#43](https://github.com/Pixerate/poetics/pull/43) [`25a0219`](https://github.com/Pixerate/poetics/commit/25a021942e58edb41a3569379b9f4277f8316962) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics backfill --snapshot` (ADR 0011). It creates a unit for every export with none, with a rationale inferred from the repository's own commits, changesets, TSDoc, tests and docs, and an `inferred` record with a computed confidence. Units that already have a file are never written to; their gaps are listed instead. Versions gain an optional `inferred` field, which the index records as `inferred_confidence`.

- [#13](https://github.com/Pixerate/poetics/pull/13) [`4179058`](https://github.com/Pixerate/poetics/commit/41790589c7ba866ebec1c614447dbe207b28ca5f) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the planned `poetics changes` command, `poetics_changes` MCP tool and
  `changesBetween` store API (stubs) for "what changed, and why" between two refs.

- [#14](https://github.com/Pixerate/poetics/pull/14) [`75c7809`](https://github.com/Pixerate/poetics/commit/75c7809053251aca256a5233df8f549cfc2a6939) Thanks [@surrealroad](https://github.com/surrealroad)! - Implement "what changed, and why" between two refs: `changesBetween` walks the
  range with git and reports each commit's unit versions with rationale,
  removals and interface changes first, plus commits that recorded no unit and
  decisions and notes added. `poetics changes [from] [to]` prints it (or JSON
  with `--json`), and the MCP server answers `poetics_changes`. `run` takes an
  optional repository root. `--impact` waits for the indexer.

- [#32](https://github.com/Pixerate/poetics/pull/32) [`a5da380`](https://github.com/Pixerate/poetics/commit/a5da3800ac2ec1d5478f7cc690d413d3bd627622) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics log <unit>` and `poetics why <unit>` print a unit's version history and the rationale chain behind it. `resolveUnit` moves from `@poetics/mcp` to `@poetics/store` and takes `(paths, db, ref)`.

- [#38](https://github.com/Pixerate/poetics/pull/38) [`35a768d`](https://github.com/Pixerate/poetics/commit/35a768d4eb418e6efb3ae405abd0eed14521014c) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` now follows test files git saw renamed since `--since`: it rewrites each live unit's `tests[].file` to the new path, moved unit or not, shows it as `= <unit> tests: <from> -> <to>` with a `relinked` count, and includes `relinks` in `--json`. Adds the `relinkTests` store writer.

- [#31](https://github.com/Pixerate/poetics/pull/31) [`98015d7`](https://github.com/Pixerate/poetics/commit/98015d790d9f42371dc89d87652b1974236ebf4b) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics-mcp` serves MCP over stdio. It answers `poetics_context_pack` (token-budgeted), `poetics_search`, `poetics_unit`, `poetics_history`, `poetics_changes`, `poetics_tests_for` and `poetics_notes` from the store, and lists only those tools. `PoeticsServer` gains `tools()`, and `listen()` accepts streams. The store adds `readUnit`, a `match: "any"` option on `searchUnits`, and `docs` on `UnitRow`.

- [#47](https://github.com/Pixerate/poetics/pull/47) [`ef7b943`](https://github.com/Pixerate/poetics/commit/ef7b943d35665af1ec21b4bcc7e87b2636804c05) Thanks [@surrealroad](https://github.com/surrealroad)! - Serve the MCP write tools. `poetics_record_rationale` gives the newest uncommitted version its rationale. `poetics_declare_lineage` declares a rename, move, split or merge, checked against the code the way `poetics index` matches. `poetics_record_note` records or re-confirms a note and regenerates `GOTCHAS.md`. Writes are attributed to the calling agent. The store's `recordRationale` is implemented, and it gains `createNote`, `confirmNote` and `buildGotchas`; its `declareLineage` stub moves to `@poetics/cli`, which implements it. `poetics index` takes declarations.

- [#36](https://github.com/Pixerate/poetics/pull/36) [`c1c0043`](https://github.com/Pixerate/poetics/commit/c1c0043bd0d0138fd0405e02146612ceed839381) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics index`. It records what changed since a ref: versions classified from their hashes, moves and renames with lineage through identity matching, new units with fresh uids, and removed units. Look-alike matches are reported, never guessed. It is a dry run by default; `--write` records the plan with a rationale that defaults to the commit messages since the ref. The store gains `createUnit` and `relocateUnit`.

- [#45](https://github.com/Pixerate/poetics/pull/45) [`5fa1e89`](https://github.com/Pixerate/poetics/commit/5fa1e892c4b4f4e3a52f47770beedfae91c9b07a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the React adapter. `reactPlugin` plugs into the TypeScript indexer through a new `FrameworkPlugin` interface. It detects components (PascalCase functions that return JSX, or are wrapped in `memo`, `forwardRef` or `lazy`) and hooks, gives components their props, default prop values and forwarded ref as their interface, and records JSX tags as `renders` edges. `createReactAdapter` now takes the indexer's options. The CLI and MCP server run the plugin when `.poetics/config.json` lists `react` in `adapters`. `poetics init` now reads tsconfig files with TypeScript's own parser, so `paths` entries such as `"@/*"` no longer break it.

- [#46](https://github.com/Pixerate/poetics/pull/46) [`1159e9d`](https://github.com/Pixerate/poetics/commit/1159e9d60b3079056f190ed85e49a580ef46274e) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` now reclassifies units whose recorded kind or framework no longer matches what the adapters see, such as functions the React adapter claims as components in a store recorded before it. Reclassifying changes no versions and needs no rationale. The store gains `reclassifyUnit`.

- [#35](https://github.com/Pixerate/poetics/pull/35) [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the rehash (ADR 0014). A new `rehash` change class re-records unchanged code under the indexer's `b3:` hash. `poetics rehash` plans and appends those versions, and `poetics hash` prints a file's unit hashes for hand-written versions. `poetics verify` and `poetics coverage` now compare `b3:` hashes instead of reporting them as unverifiable. `allowProvisionalHashes: false` now applies to each live unit's latest version only, and a note anchored to a unit stays confirmed through a rehash.

- [#13](https://github.com/Pixerate/poetics/pull/13) [`e238728`](https://github.com/Pixerate/poetics/commit/e23872825cff8ea5d63b7a3330f431a1800c5470) Thanks [@surrealroad](https://github.com/surrealroad)! - Record deletions as a final `removed` version instead of deleting unit files
  (`REMOVED_CONTENT_HASH`, `isRemoved`), and validate them in `checkStore`.

- [#30](https://github.com/Pixerate/poetics/pull/30) [`15dc817`](https://github.com/Pixerate/poetics/commit/15dc817e3a9864b2dfe2c9f51af222abd6426b27) Thanks [@surrealroad](https://github.com/surrealroad)! - `appendVersion` writes a version to a unit file, append-only and optionally schema-validated, and `searchUnits` searches names, docs and rationale through a new FTS5 table in the index (`INDEX_SCHEMA_VERSION` 2). `WriteContext` gains an optional `validator`.

- [#37](https://github.com/Pixerate/poetics/pull/37) [`faa7163`](https://github.com/Pixerate/poetics/commit/faa71633c0fb4338c059cfe9ec2c54f2af8ca6ba) Thanks [@surrealroad](https://github.com/surrealroad)! - Move `readConfig`, `PoeticsConfig`, `CoverageThresholds`, `Scope`, `filesInScope`, `createMatcher` and `globToRegExp` from `@poetics/cli` into `@poetics/store`, which owns `.poetics/`. `@poetics/cli` still re-exports the config and scope functions.

### Patch Changes

- Updated dependencies [[`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc), [`25a0219`](https://github.com/Pixerate/poetics/commit/25a021942e58edb41a3569379b9f4277f8316962), [`9fa9bf4`](https://github.com/Pixerate/poetics/commit/9fa9bf41326306e2112c6cea7a373750799b24eb), [`590a911`](https://github.com/Pixerate/poetics/commit/590a911fc1fc56266de9bb833c064c11d32228f3), [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e), [`e238728`](https://github.com/Pixerate/poetics/commit/e23872825cff8ea5d63b7a3330f431a1800c5470)]:
  - @poetics/core@0.3.0

## 0.2.1

### Patch Changes

- [`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c) Thanks [@surrealroad](https://github.com/surrealroad)! - Published `exports` no longer include the `poetics-source` condition, which pointed at `src/index.ts`, a file the packages don't ship. Consumers running with `--conditions=poetics-source` now resolve to `dist/` instead of failing.
- Updated dependencies [[`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c)]:
  - @poetics/core@0.2.1

## 0.2.0

### Minor Changes

- [`02d4607`](https://github.com/Pixerate/poetics/commit/02d460760e1a6f155fa030346f6a2f6a3c0e362a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add notes: gotchas, workarounds and invariants as anchored records in `.poetics/notes/`. `@poetics/core` adds the `Note` types; `@poetics/store` validates notes, warns when an anchored unit has changed since a note was confirmed, and renders `GOTCHAS.md` with `renderGotchas`; `@poetics/mcp` defines the `poetics_notes` and `poetics_record_note` tools.

### Patch Changes

- Updated dependencies [[`02d4607`](https://github.com/Pixerate/poetics/commit/02d460760e1a6f155fa030346f6a2f6a3c0e362a)]:
  - @poetics/core@0.2.0

## 0.1.0

### Minor Changes

- [`ed9ebd8`](https://github.com/Pixerate/poetics/commit/ed9ebd87250609a39068752b5c10d5292a32973a) Thanks [@surrealroad](https://github.com/surrealroad)! - Seed the packages with typed interface stubs from the plan. `@poetics/core` mints uids and computes provisional hashes; `@poetics/store` validates the `.poetics/` JSON store and maintains the local SQLite index.

### Patch Changes

- Updated dependencies [[`ed9ebd8`](https://github.com/Pixerate/poetics/commit/ed9ebd87250609a39068752b5c10d5292a32973a)]:
  - @poetics/core@0.1.0
