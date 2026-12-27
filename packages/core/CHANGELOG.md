# @poetics/core

## 0.18.0

### Minor Changes

- [#210](https://github.com/Pixerate/poetics/pull/210) [`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed) Thanks [@surrealroad](https://github.com/surrealroad)! - Rust units are linked to the tests that use them, including tests in the same file, with `@poetics/adapter-rust` 0.2.0. The adapter protocol gains an optional `tests` on a request and `testUses` on a file

## 0.17.2

### Patch Changes

- [#208](https://github.com/Pixerate/poetics/pull/208) [`9a68302`](https://github.com/Pixerate/poetics/commit/9a68302450cf98d2df7577214b1a266fa0d48a85) Thanks [@surrealroad](https://github.com/surrealroad)! - Keep the history of a Rust method when it, its type or the trait it implements is renamed

## 0.17.1

### Patch Changes

- [#188](https://github.com/Pixerate/poetics/pull/188) [`018d7e0`](https://github.com/Pixerate/poetics/commit/018d7e02bee21b73eb09b900094916a6ecbb4b44) Thanks [@surrealroad](https://github.com/surrealroad)! - Update `@noble/hashes` to 2.5.1, whose authors report much faster hashing, and `svelte2tsx` to 0.7.67. Recorded hashes do not change.

## 0.17.0

### Minor Changes

- [#184](https://github.com/Pixerate/poetics/pull/184) [`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence recheck` for CI (ADR 0043). It runs the tests a change needs that no recorded run shows passing on exactly the same files, runs a random sample of the others again, and fails if any result is not as recorded. `policy.recheck` sets the sample and the paths that always run. Evidence gains an optional `tree`, one hash of every file that may affect a test, and the Vitest reporter writes to `POETICS_EVIDENCE_DIR` when it is set.

## 0.16.0

### Minor Changes

- [#177](https://github.com/Pixerate/poetics/pull/177) [`6152090`](https://github.com/Pixerate/poetics/commit/6152090974b3d612378a8ee454a7058dcebfe5c8) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the format for test evidence (ADR 0040): the `Evidence` type and `fileHash` in `@poetics/core`, and `evidence.schema.json`, `readEvidenceFiles`, a store check and index tables in `@poetics/store`. `checkStore` also returns how many evidence files it checked. Nothing records evidence yet.

## 0.15.0

### Minor Changes

- [#152](https://github.com/Pixerate/poetics/pull/152) [`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f) Thanks [@surrealroad](https://github.com/surrealroad)! - Docs left behind by an interface change are flagged (ADR 0035). `poetics verify` warns `stale-docs` when an `interface` version follows the version a unit's docs were written against (`docsAgainst`, or the unit's first version when it has none). `poetics_verify` lists those docs under `staleDocs` with `reason: "interface-changed"`, and docs that differ from the code's with `reason: "differs"`. `@poetics/core` exports `docsOutdated`.

## 0.14.0

### Minor Changes

- [#150](https://github.com/Pixerate/poetics/pull/150) [`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_set_docs` (ADR 0035). It writes a unit's docs as its doc comment in the source: a TSDoc block above the declaration that keeps existing tags, or a Svelte component's `<!-- @component -->` comment. It then stores them with the new unit field `docsAgainst`, the `contentHash` of the latest version. The CLI exports `writeDocs` and `withDocComment`. The store's `setDocs` is implemented, the unit schema gains `docsAgainst`, and `checkStore` reports a `docsAgainst` that matches none of the unit's versions.

## 0.13.0

### Minor Changes

- [#120](https://github.com/Pixerate/poetics/pull/120) [`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb) Thanks [@surrealroad](https://github.com/surrealroad)! - Notes can record open items: an `assumption` (something the code relies on that nobody has verified, with the `consequence` if it is false), a `consideration` (something to weigh later, with an optional `trigger`) and `planned` work (linked to its tracker item), each with a `statement` and at least one anchor (ADR 0012). `Note` is now a union of `ProblemNote` (gotchas, workarounds and invariants, with symptoms, cause and fix) and `OpenItemNote`, told apart with `isOpenItem` and `isProblemNote`.
  
  - `GOTCHAS.md` leaves open items out, and `pnpm validate` refuses one with no anchor.
  - `poetics_notes` takes a `kind`, alone or with other criteria, and context packs show open items by their statement. `poetics_record_note` records the new kinds.
  - `poetics:check` warns on a `TODO`, `FIXME` or `HACK` comment a change adds with no reference (`TODO([#123](https://github.com/Pixerate/poetics/issues/123))` or `TODO(note:<id>)`), and on an active assumption with no check.
  - `poetics:coverage` counts open items, assumptions with no check, `notImplemented()` stubs and `TODO` comments. `computeCoverage` takes the source text in scope as an optional last argument.

## 0.12.1

### Patch Changes

- [#113](https://github.com/Pixerate/poetics/pull/113) [`9d4f365`](https://github.com/Pixerate/poetics/commit/9d4f3653e819835a169f29faef1bfced212a4c13) Thanks [@surrealroad](https://github.com/surrealroad)! - A file's lone leftover pair now matches at any similarity when it keeps its base name, the name before any argument labels (ADR 0030). Giving a small Swift function or initializer a new parameter, or changing a label, no longer loses its uid: `ExploreView.init()` becoming `ExploreView.init(scrollToTopSignal:)` keeps its history.

## 0.12.0

### Minor Changes

- [#111](https://github.com/Pixerate/poetics/pull/111) [`34f52a4`](https://github.com/Pixerate/poetics/commit/34f52a476161663e3bcbd366dd10843945be676d) Thanks [@surrealroad](https://github.com/surrealroad)! - Lineage entries that `poetics index` inferred from similar syntax trees now record how they were found, with `via` (`"similarity"` or `"lone"`) and `score` (ADR 0029). `poetics:check` warns with `lone-match` on each new entry found only as a file's lone leftover pair, and `poetics history` and `poetics why` show how an entry was found. `LineageEntry` gains `via` and `score`, and `LineageInference` is new.

## 0.11.0

### Minor Changes

- [#109](https://github.com/Pixerate/poetics/pull/109) [`ca788fc`](https://github.com/Pixerate/poetics/commit/ca788fcc13dc1cf68236498f9d3ae3d0794f64ff) Thanks [@surrealroad](https://github.com/surrealroad)! - Identity matching has a sixth stage: when a file has exactly one tracked unit and one new unit of a namespace left unmatched, they pair if their similarity is at least 0.2, whatever their size (ADR 0028). Small functions that are renamed and edited in one commit no longer lose their uids. `MatchVia` gains `"lone"` and `MatchOptions` gains `loneThreshold`.

## 0.10.1

### Patch Changes

- [#105](https://github.com/Pixerate/poetics/pull/105) [`2f231bb`](https://github.com/Pixerate/poetics/commit/2f231bb16b80aa7179c98368d26187d10437d093) Thanks [@surrealroad](https://github.com/surrealroad)! - Units that resemble several others after being edited as their file moved now pair by a name each side has once, when that pair is itself above the similarity threshold, instead of all being queued. Moving Alamofire's `Combine.swift` in the same commit that renamed a method its three publisher types call no longer queues them.

## 0.10.0

### Minor Changes

- [#101](https://github.com/Pixerate/poetics/pull/101) [`6e5eb18`](https://github.com/Pixerate/poetics/commit/6e5eb18a1e9583c97fb0616951d0b2522279132c) Thanks [@surrealroad](https://github.com/surrealroad)! - Identity matching has a fifth stage: a member whose owner was renamed or moved follows it, pairing with the member of the owner's match that has the same name within it (ADR 0027). Renaming a Swift type no longer loses members that mention it, or queues its identical members. `CodeUnit` gains `owner`, `TrackedUnit` gains `ownerUid`, and `MatchVia` gains `"owner"`.

## 0.9.1

### Patch Changes

- [#98](https://github.com/Pixerate/poetics/pull/98) [`fced8bb`](https://github.com/Pixerate/poetics/commit/fced8bba9c370f28f0a5fd9a9c5ea683b2ef5847) Thanks [@surrealroad](https://github.com/surrealroad)! - Identity matching pairs units that share content by name before queueing them, so moving a file of identical default implementations keeps every uid.

## 0.9.0

### Minor Changes

- [#96](https://github.com/Pixerate/poetics/pull/96) [`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07) Thanks [@surrealroad](https://github.com/surrealroad)! - Run out-of-process adapters (ADR 0025). An `adapters` entry can be a command adapter, `{ name, command, include, timeoutSeconds }`, run once per batch with the adapter protocol on stdin and stdout. Its files go to it alone, a failing or malformed response stops the run with nothing written, and files it cannot read keep their units. `Framework` gains `swiftui` and `EdgeKind` gains `conforms-to` (ADR 0026). `adapterResponseProblems` checks a response's shape without loading the schemas, and the store gains `commandAdapterFor`, `commandAdapters` and `typescriptReads`. `checkChange` now reads code through the adapters too.

## 0.8.0

### Minor Changes

- [#94](https://github.com/Pixerate/poetics/pull/94) [`afb6e69`](https://github.com/Pixerate/poetics/commit/afb6e6933344ab3af3ea2bd6a0fa1816d67a1245) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the out-of-process adapter protocol (ADR 0025): `AdapterRequest`, `AdapterResponse` and `checkAdapterResponse` in `@poetics/core`, and `adapterRequest` and `adapterResponse` validators in `@poetics/store`, backed by `schemas/adapter-request.schema.json` and `schemas/adapter-response.schema.json`.

## 0.7.0

### Minor Changes

- [#67](https://github.com/Pixerate/poetics/pull/67) [`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server answers `poetics_signals` (a unit's linked issues and pull requests, with titles, states and review comments on its file) and `poetics_context_pack` with an `issue`: it picks the unit the issue most likely touches, says why, and adds the issue's text and the other issues linked from the same code. Issue text is read through the issue tracker on demand and never written to `.poetics/`. `IssueTracker` gains an optional `issue(number)`, which the GitHub tracker implements.

## 0.6.0

### Minor Changes

- [#61](https://github.com/Pixerate/poetics/pull/61) [`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --draft` drafts each version's rationale through a command the repository configures in `backfill.draft.command` (ADR 0017); Poetics names no model or provider. The command reads one JSON draft request on stdin and writes one JSON draft on stdout. Poetics keeps the extracted rationale unless the draft cites only evidence it was given, sets `diffOnly` exactly when it cites nothing, and quotes no pull request or review text. Pull request text is sent only for public repositories or with `--draft-private`. Drafts are cached in `.poetics/cache/drafts.json`. `IssueTracker` gains an optional `visibility`, and the config schema gains `backfill.draft`.

## 0.5.0

### Minor Changes

- [#60](https://github.com/Pixerate/poetics/pull/60) [`f14d1a4`](https://github.com/Pixerate/poetics/commit/f14d1a4a510a7a89f7e12e9f8133684b76f7c131) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill` collects pull request evidence (ADR 0011). Pull requests named in merge and squash subjects are linked as `github-pr`, no longer as issues. With a GitHub token (`GITHUB_TOKEN` or `gh auth token`) and an `origin` on github.com, both modes also link the pull requests containing each commit and the issues they close, and raise a version's confidence when a pull request names the unit or a review comment falls on its lines. Pull request and issue text is never written to `.poetics/`; responses are cached in `.poetics/cache/github.json`, a rate limit stops the collectors without failing the backfill, and `--offline` makes no calls. `@poetics/core` adds the `IssueTracker` interface, and a history walk leaves recorded prehistory alone when new evidence would change it.

## 0.4.0

### Minor Changes

- [#59](https://github.com/Pixerate/poetics/pull/59) [`299615f`](https://github.com/Pixerate/poetics/commit/299615fadd2c5f4f62c2372e564af4833896a6e5) Thanks [@surrealroad](https://github.com/surrealroad)! - React contexts are units of a new kind, `context` (ADR 0016). The React adapter tracks `createContext` values, with their value type and default as the interface, and records every provider and consumer (`useContext`, `use`, `<Ctx.Provider>`, `<Ctx>`, `static contextType`) as a `uses-context` edge. `FrameworkPlugin` gains a `value` hook for exported variables that hold no function.

## 0.3.0

### Minor Changes

- [#51](https://github.com/Pixerate/poetics/pull/51) [`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics backfill --history` (ADR 0011). It walks the first-parent history, follows each unit through renames and moves with identity matching, and records the versions from before its unit file was committed in a new write-once `prehistory`, each marked `inferred` with rationale from its commit. A unit's prehistory stops where a match would only be queued. `poetics log` and `poetics why` show prehistory, and `poetics verify` and the store's checks enforce its rules. The store gains `setPrehistory` and `extendsPrehistory`.

- [#43](https://github.com/Pixerate/poetics/pull/43) [`25a0219`](https://github.com/Pixerate/poetics/commit/25a021942e58edb41a3569379b9f4277f8316962) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics backfill --snapshot` (ADR 0011). It creates a unit for every export with none, with a rationale inferred from the repository's own commits, changesets, TSDoc, tests and docs, and an `inferred` record with a computed confidence. Units that already have a file are never written to; their gaps are listed instead. Versions gain an optional `inferred` field, which the index records as `inferred_confidence`.

- [#27](https://github.com/Pixerate/poetics/pull/27) [`9fa9bf4`](https://github.com/Pixerate/poetics/commit/9fa9bf41326306e2112c6cea7a373750799b24eb) Thanks [@surrealroad](https://github.com/surrealroad)! - Implement BLAKE3 `contentHash`, `interfaceHash` and `closureHash`, and the composition graph: `createGraph`, `stronglyConnectedComponents`, `computeClosureHashes` and `impactOf`, which takes a new `ImpactOptions` to flag direct callers of an interface change.

- [#34](https://github.com/Pixerate/poetics/pull/34) [`590a911`](https://github.com/Pixerate/poetics/commit/590a911fc1fc56266de9bb833c064c11d32228f3) Thanks [@surrealroad](https://github.com/surrealroad)! - Add identity matching. `matchIdentities` follows tracked units across renames, moves, splits and merges: declared lineage first, then file and name, then content hash, then syntax-tree similarity. Ambiguous matches are queued rather than guessed. The TypeScript indexer now gives each unit a similarity `fingerprint`.

- [#35](https://github.com/Pixerate/poetics/pull/35) [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the rehash (ADR 0014). A new `rehash` change class re-records unchanged code under the indexer's `b3:` hash. `poetics rehash` plans and appends those versions, and `poetics hash` prints a file's unit hashes for hand-written versions. `poetics verify` and `poetics coverage` now compare `b3:` hashes instead of reporting them as unverifiable. `allowProvisionalHashes: false` now applies to each live unit's latest version only, and a note anchored to a unit stays confirmed through a rehash.

- [#13](https://github.com/Pixerate/poetics/pull/13) [`e238728`](https://github.com/Pixerate/poetics/commit/e23872825cff8ea5d63b7a3330f431a1800c5470) Thanks [@surrealroad](https://github.com/surrealroad)! - Record deletions as a final `removed` version instead of deleting unit files
  (`REMOVED_CONTENT_HASH`, `isRemoved`), and validate them in `checkStore`.

## 0.2.1

### Patch Changes

- [`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c) Thanks [@surrealroad](https://github.com/surrealroad)! - Published `exports` no longer include the `poetics-source` condition, which pointed at `src/index.ts`, a file the packages don't ship. Consumers running with `--conditions=poetics-source` now resolve to `dist/` instead of failing.

## 0.2.0

### Minor Changes

- [`02d4607`](https://github.com/Pixerate/poetics/commit/02d460760e1a6f155fa030346f6a2f6a3c0e362a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add notes: gotchas, workarounds and invariants as anchored records in `.poetics/notes/`. `@poetics/core` adds the `Note` types; `@poetics/store` validates notes, warns when an anchored unit has changed since a note was confirmed, and renders `GOTCHAS.md` with `renderGotchas`; `@poetics/mcp` defines the `poetics_notes` and `poetics_record_note` tools.

## 0.1.0

### Minor Changes

- [`ed9ebd8`](https://github.com/Pixerate/poetics/commit/ed9ebd87250609a39068752b5c10d5292a32973a) Thanks [@surrealroad](https://github.com/surrealroad)! - Seed the packages with typed interface stubs from the plan. `@poetics/core` mints uids and computes provisional hashes; `@poetics/store` validates the `.poetics/` JSON store and maintains the local SQLite index.
