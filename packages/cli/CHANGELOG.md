# @poetics/cli

## 0.40.0

### Minor Changes

- [#210](https://github.com/Pixerate/poetics/pull/210) [`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed) Thanks [@surrealroad](https://github.com/surrealroad)! - Rust units are linked to the tests that use them, including tests in the same file, with `@poetics/adapter-rust` 0.2.0. The adapter protocol gains an optional `tests` on a request and `testUses` on a file

### Patch Changes

- Updated dependencies [[`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed)]:
  - @poetics/core@0.18.0
  - @poetics/store@0.18.2
  - @poetics/adapter-react@0.3.28
  - @poetics/adapter-typescript@0.10.2
  - @poetics/adapter-svelte@0.7.20

## 0.39.0

### Minor Changes

- [#209](https://github.com/Pixerate/poetics/pull/209) [`e58c1a0`](https://github.com/Pixerate/poetics/commit/e58c1a06a015043ce2560e920a7d36c3076a9792) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics init` finds Rust code and sets up `@poetics/adapter-rust` for it, as it does for Swift. `InitPlan.swift` is now `InitPlan.languages`

## 0.38.2

### Patch Changes

- Updated dependencies [[`9a68302`](https://github.com/Pixerate/poetics/commit/9a68302450cf98d2df7577214b1a266fa0d48a85)]:
  - @poetics/core@0.17.2
  - @poetics/adapter-react@0.3.27
  - @poetics/adapter-typescript@0.10.1
  - @poetics/store@0.18.1
  - @poetics/adapter-svelte@0.7.19

## 0.38.1

### Patch Changes

- [#206](https://github.com/Pixerate/poetics/pull/206) [`c616ed3`](https://github.com/Pixerate/poetics/commit/c616ed3ac29c130b2c6de8d27559ceab90d6021a) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics init` recommends installing the Swift adapter as an optional dependency, as any other kind makes `npm install` fail on Windows. `poetics test` asks for a missing `test.command` when a shared file changed and other code needs it, instead of running only an adapter's tests.

## 0.38.0

### Minor Changes

- [#205](https://github.com/Pixerate/poetics/pull/205) [`6272710`](https://github.com/Pixerate/poetics/commit/6272710d750d1d35cff0e6e2caa57ff18bab318f) Thanks [@surrealroad](https://github.com/surrealroad)! - An adapter can name the command that runs its language's tests: `"test": { "command": ["swift", "test"] }` in its config entry. `poetics test`, `poetics evidence recheck` and the pre-push hook run it when a change needs any of those tests, and leave it alone for a change to another language's code.

### Patch Changes

- Updated dependencies [[`6272710`](https://github.com/Pixerate/poetics/commit/6272710d750d1d35cff0e6e2caa57ff18bab318f)]:
  - @poetics/store@0.18.0

## 0.37.0

### Minor Changes

- [#204](https://github.com/Pixerate/poetics/pull/204) [`ca59e0b`](https://github.com/Pixerate/poetics/commit/ca59e0b35a3d82ccbb65c1510ba23cc17a103445) Thanks [@surrealroad](https://github.com/surrealroad)! - Swift units are linked to the test files that use them, as TypeScript units are. `poetics test` now selects those files, so a project with Swift tests needs a `test.command` that runs them.

## 0.36.1

### Patch Changes

- [#201](https://github.com/Pixerate/poetics/pull/201) [`941d5fc`](https://github.com/Pixerate/poetics/commit/941d5fc82c324e59393b2274f37214843faa358d) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` no longer warns about a repeated rationale because a type or component gives the same one as its own member.

## 0.36.0

### Minor Changes

- [#199](https://github.com/Pixerate/poetics/pull/199) [`bc83b48`](https://github.com/Pixerate/poetics/commit/bc83b4873f49f4609498f7194e2840beffffffd5) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics init` finds Swift code and sets up its adapter, `@poetics/adapter-swift`, when it is installed. Without it, `init` leaves Swift out and says how to add it, or changes nothing when all the code is Swift. The exported `Adapter` type is gone: `InitConfig` lists adapters as the config does.

## 0.35.1

### Patch Changes

- [#198](https://github.com/Pixerate/poetics/pull/198) [`aa78a35`](https://github.com/Pixerate/poetics/commit/aa78a35331c819555428465543b85802a8759c4c) Thanks [@surrealroad](https://github.com/surrealroad)! - Find a command adapter installed in the repository's `node_modules`, even when Poetics is run by the MCP server, a git hook or a global install.

## 0.35.0

### Minor Changes

- [#197](https://github.com/Pixerate/poetics/pull/197) [`a14d2c0`](https://github.com/Pixerate/poetics/commit/a14d2c00aa95fdb791d2b65538b9ce3fb3f02b39) Thanks [@surrealroad](https://github.com/surrealroad)! - Warn when dependencies are not installed. `poetics index`, `init` and `backfill --snapshot` now name packages the code imports that are missing, since types from them are unknown and interface changes recorded without them may be wrong. Once they are installed, files indexed without them are read again instead of being answered from the cache.

### Patch Changes

- Updated dependencies [[`a14d2c0`](https://github.com/Pixerate/poetics/commit/a14d2c00aa95fdb791d2b65538b9ce3fb3f02b39)]:
  - @poetics/adapter-typescript@0.10.0
  - @poetics/adapter-react@0.3.26
  - @poetics/adapter-svelte@0.7.18

## 0.34.1

### Patch Changes

- [#196](https://github.com/Pixerate/poetics/pull/196) [`ef7e4dd`](https://github.com/Pixerate/poetics/commit/ef7e4dd9746cd69f357e6f1f256b6345c2ddb11c) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` no longer gives `no-links` and `repeated-rationale` warnings for versions that `poetics init` or `poetics backfill` inferred, so adopting Poetics does not end in a warning for nearly every unit.

## 0.34.0

### Minor Changes

- [#195](https://github.com/Pixerate/poetics/pull/195) [`b17763e`](https://github.com/Pixerate/poetics/commit/b17763e8cbd80f1730aec9217f599a99d223cf37) Thanks [@surrealroad](https://github.com/surrealroad)! - Update installed skills nobody edited. After an upgrade, `poetics init --agents --write` replaces skill files that are still as an earlier version shipped them, in `.agents/skills/` and any copy in `.claude/skills/`, and keeps the ones you edited. `poetics verify` warns when installed skills are out of date.

## 0.33.0

### Minor Changes

- [#194](https://github.com/Pixerate/poetics/pull/194) [`bae1d8a`](https://github.com/Pixerate/poetics/commit/bae1d8a0b6dc0da209eac29732d8513270e4f02c) Thanks [@surrealroad](https://github.com/surrealroad)! - Link tests that are not beside the code. `poetics index` now links a unit with no test beside it to every test file in its package that uses it, such as those in a `test/` folder. To link the tests of an existing store, run `poetics index --write --since <ref>` with a ref from before they were written. Relative imports with no file extension now resolve in ES modules too, so uses through them are no longer missed.

### Patch Changes

- Updated dependencies [[`bae1d8a`](https://github.com/Pixerate/poetics/commit/bae1d8a0b6dc0da209eac29732d8513270e4f02c)]:
  - @poetics/adapter-typescript@0.9.0
  - @poetics/adapter-react@0.3.25
  - @poetics/adapter-svelte@0.7.17

## 0.32.0

### Minor Changes

- [#193](https://github.com/Pixerate/poetics/pull/193) [`758414f`](https://github.com/Pixerate/poetics/commit/758414f5a93ed788ba8f27504a0df72cf167dda8) Thanks [@surrealroad](https://github.com/surrealroad)! - Link units across the packages of a monorepo. An import of another package in the repository now leads to its source instead of its built files, so impact, callers and affected tests cross packages, built or not. A use whose source cannot be found is listed as unresolved. The next `poetics index` may record `rehash` versions for units whose inferred types now print differently.

### Patch Changes

- Updated dependencies [[`758414f`](https://github.com/Pixerate/poetics/commit/758414f5a93ed788ba8f27504a0df72cf167dda8)]:
  - @poetics/adapter-typescript@0.8.0
  - @poetics/adapter-react@0.3.24
  - @poetics/adapter-svelte@0.7.16

## 0.31.1

### Patch Changes

- [#192](https://github.com/Pixerate/poetics/pull/192) [`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a) Thanks [@surrealroad](https://github.com/surrealroad)! - Never overwrite a `GOTCHAS.md` that Poetics did not generate. `poetics_record_note` and `poetics gotchas` replaced a hand-written file with the generated one; both now leave it alone and say so. The store exports `syncGotchas`, the one function that writes the file.
- Updated dependencies [[`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a)]:
  - @poetics/store@0.17.0

## 0.31.0

### Minor Changes

- [#191](https://github.com/Pixerate/poetics/pull/191) [`5405f8b`](https://github.com/Pixerate/poetics/commit/5405f8b73cb2142014fca162e45df21506916e15) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics init --agents` installs the agent skills in `.agents/skills/`, points to them from `AGENTS.md` and adds the MCP server to `.mcp.json`. It never changes anything already there, and is a dry run without `--write`. `--mirror <dir>` also copies the skills to a runtime's own directory.

## 0.30.1

### Patch Changes

- Updated dependencies [[`018d7e0`](https://github.com/Pixerate/poetics/commit/018d7e02bee21b73eb09b900094916a6ecbb4b44)]:
  - @poetics/core@0.17.1
  - @poetics/adapter-svelte@0.7.15
  - @poetics/adapter-react@0.3.23
  - @poetics/adapter-typescript@0.7.1
  - @poetics/store@0.16.1

## 0.30.0

### Minor Changes

- [#187](https://github.com/Pixerate/poetics/pull/187) [`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb) Thanks [@surrealroad](https://github.com/surrealroad)! - A recorded test run no longer verifies a unit after an edit to private code in its file, or to an exported constant or class it can import (ADR 0045). Runs recorded by an earlier version look stale: record them again, or delete them with `poetics evidence prune --write`. The TypeScript indexer's result now includes what each file imports.

### Patch Changes

- Updated dependencies [[`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb)]:
  - @poetics/adapter-typescript@0.7.0
  - @poetics/adapter-react@0.3.22
  - @poetics/adapter-svelte@0.7.14

## 0.29.0

### Minor Changes

- [#185](https://github.com/Pixerate/poetics/pull/185) [`4bf7ac3`](https://github.com/Pixerate/poetics/commit/4bf7ac3b0bd1d37d95b5596b6811827d04fe30f9) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics hook pre-push`, a git hook that stops a push when the change is not recorded or a test it needs fails (ADR 0044), and `poetics hook install`, which writes it to `.git/hooks` without replacing another hook. Tests known to pass on exactly the same files are not run again.

## 0.28.0

### Minor Changes

- [#184](https://github.com/Pixerate/poetics/pull/184) [`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence recheck` for CI (ADR 0043). It runs the tests a change needs that no recorded run shows passing on exactly the same files, runs a random sample of the others again, and fails if any result is not as recorded. `policy.recheck` sets the sample and the paths that always run. Evidence gains an optional `tree`, one hash of every file that may affect a test, and the Vitest reporter writes to `POETICS_EVIDENCE_DIR` when it is set.

### Patch Changes

- Updated dependencies [[`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945)]:
  - @poetics/core@0.17.0
  - @poetics/store@0.16.0
  - @poetics/adapter-react@0.3.21
  - @poetics/adapter-typescript@0.6.13
  - @poetics/adapter-svelte@0.7.13

## 0.27.0

### Minor Changes

- [#183](https://github.com/Pixerate/poetics/pull/183) [`8214b96`](https://github.com/Pixerate/poetics/commit/8214b9605e82858d94aecd99a42d9b83b2e28eb1) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence prune`, which deletes recorded test runs that match no current code (ADR 0040); a dry run without `--write`. `poetics verify` names it in its warnings about stale evidence.

### Patch Changes

- Updated dependencies [[`8214b96`](https://github.com/Pixerate/poetics/commit/8214b9605e82858d94aecd99a42d9b83b2e28eb1)]:
  - @poetics/store@0.15.1

## 0.26.0

### Minor Changes

- [#181](https://github.com/Pixerate/poetics/pull/181) [`b1fce35`](https://github.com/Pixerate/poetics/commit/b1fce35c1f9cfd1e46a12c1580f5cff3be1eb66b) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics test`, which runs the tests a change affects with the command in `test.command`: those linked to the units it reaches, and the test files it changed. It runs the whole suite, and says why, when it cannot tell (ADR 0042). `--list` shows the tests without running them.

### Patch Changes

- Updated dependencies [[`b1fce35`](https://github.com/Pixerate/poetics/commit/b1fce35c1f9cfd1e46a12c1580f5cff3be1eb66b)]:
  - @poetics/store@0.15.0

## 0.25.0

### Minor Changes

- [#180](https://github.com/Pixerate/poetics/pull/180) [`68e11f5`](https://github.com/Pixerate/poetics/commit/68e11f50735d0597d9e979e141db2f870d97a049) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics_unit` takes `verified` from recorded test runs, by the same rules as `poetics verify`, instead of from `verifiedAgainst`, which nothing writes (ADR 0040). A new `verification` field gives the unit's state: `verified`, `failing`, `stale` or `none`. `currentHashes` now takes a `CodeView` rather than building one.

## 0.24.0

### Minor Changes

- [#179](https://github.com/Pixerate/poetics/pull/179) [`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` reads recorded test runs (ADR 0040, ADR 0041). A fresh passing run clears `unverified` without a changed test, a recorded failure is reported even when a test changed, and evidence that matches no current code is reported as `stale-evidence`. The new `policy.requireEvidence` setting makes `unverified` an error that only a recorded pass clears. `@poetics/testlink` now records a file that did not load against units linked to a test in it by name.

### Patch Changes

- Updated dependencies [[`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6)]:
  - @poetics/store@0.14.0

## 0.23.0

### Minor Changes

- [#178](https://github.com/Pixerate/poetics/pull/178) [`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.

### Patch Changes

- Updated dependencies [[`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd)]:
  - @poetics/store@0.13.0

## 0.22.1

### Patch Changes

- Updated dependencies [[`6152090`](https://github.com/Pixerate/poetics/commit/6152090974b3d612378a8ee454a7058dcebfe5c8)]:
  - @poetics/core@0.16.0
  - @poetics/store@0.12.0
  - @poetics/adapter-react@0.3.20
  - @poetics/adapter-typescript@0.6.12
  - @poetics/adapter-svelte@0.7.12

## 0.22.0

### Minor Changes

- [#164](https://github.com/Pixerate/poetics/pull/164) [`b58ebb4`](https://github.com/Pixerate/poetics/commit/b58ebb41e1837bedd35cef4517fe661245ab1100) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics help` lists one short line per command. `poetics <command> --help`, `-h` and `poetics help <command>` print that command's usage and summary and exit 0, instead of rejecting `--help` as an unknown flag. `CommandSpec` gains `brief`.

## 0.21.1

### Patch Changes

- [#161](https://github.com/Pixerate/poetics/pull/161) [`a6be739`](https://github.com/Pixerate/poetics/commit/a6be7391b680a72b1324c0470995405d221ff2d3) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` finds a test written beside a moved or renamed unit at its new place and by its new name. If the unit links test files deleted since the base, the new test replaces them instead of joining a link that leads nowhere. `relinkTests` keeps links that end up the same once.
- Updated dependencies [[`a6be739`](https://github.com/Pixerate/poetics/commit/a6be7391b680a72b1324c0470995405d221ff2d3)]:
  - @poetics/store@0.11.2

## 0.21.0

### Minor Changes

- [#162](https://github.com/Pixerate/poetics/pull/162) [`fd38758`](https://github.com/Pixerate/poetics/commit/fd387586154ac495a2c836240cca7224091267bd) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` keeps stored docs in step with the doc comment: when a unit's comment has words its stored docs do not, the plan's new `docs` entries update them, with `docsAgainst` set to the version the plan records, and no version or rationale needed (ADR 0037). New units get `docsAgainst` too. The summary line gains a "redocumented" count.

## 0.20.0

### Minor Changes

- [#153](https://github.com/Pixerate/poetics/pull/153) [`02b9816`](https://github.com/Pixerate/poetics/commit/02b98161baf75f1d8ea7de25900c366b0e9f488a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics docs sync [--write]`: writes each unit's stored docs as its TSDoc or `@component` comment where the code has none, lists units whose comment differs from the stored docs, and never overwrites a comment (ADR 0036). Exports `planDocsSync`, `applyDocsSync` and `formatDocsSync`.

## 0.19.0

### Minor Changes

- [#152](https://github.com/Pixerate/poetics/pull/152) [`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f) Thanks [@surrealroad](https://github.com/surrealroad)! - Docs left behind by an interface change are flagged (ADR 0035). `poetics verify` warns `stale-docs` when an `interface` version follows the version a unit's docs were written against (`docsAgainst`, or the unit's first version when it has none). `poetics_verify` lists those docs under `staleDocs` with `reason: "interface-changed"`, and docs that differ from the code's with `reason: "differs"`. `@poetics/core` exports `docsOutdated`.

### Patch Changes

- Updated dependencies [[`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f)]:
  - @poetics/core@0.15.0
  - @poetics/adapter-react@0.3.19
  - @poetics/adapter-typescript@0.6.11
  - @poetics/store@0.11.1
  - @poetics/adapter-svelte@0.7.11

## 0.18.0

### Minor Changes

- [#151](https://github.com/Pixerate/poetics/pull/151) [`530d4fe`](https://github.com/Pixerate/poetics/commit/530d4feeb92065442334f01862c5989163517157) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` ends a dry run with the whole command that records it: the dry run's own arguments plus `--write`, and `--rationale "<why>"` when a version needs one. A plan with nothing to write says "Nothing to record". `formatIndexPlan` takes the dry run's arguments, and `indexWriteCommand` is exported.

## 0.17.0

### Minor Changes

- [#150](https://github.com/Pixerate/poetics/pull/150) [`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_set_docs` (ADR 0035). It writes a unit's docs as its doc comment in the source: a TSDoc block above the declaration that keeps existing tags, or a Svelte component's `<!-- @component -->` comment. It then stores them with the new unit field `docsAgainst`, the `contentHash` of the latest version. The CLI exports `writeDocs` and `withDocComment`. The store's `setDocs` is implemented, the unit schema gains `docsAgainst`, and `checkStore` reports a `docsAgainst` that matches none of the unit's versions.

### Patch Changes

- Updated dependencies [[`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311)]:
  - @poetics/store@0.11.0
  - @poetics/core@0.14.0
  - @poetics/adapter-react@0.3.18
  - @poetics/adapter-typescript@0.6.10
  - @poetics/adapter-svelte@0.7.10

## 0.16.1

### Patch Changes

- [#149](https://github.com/Pixerate/poetics/pull/149) [`79f47a9`](https://github.com/Pixerate/poetics/commit/79f47a9d07767263462527a1affe1561b58d2435) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_link_test`: it links a test file (and optionally a test name in it) to a unit with `"via": "explicit"`, refusing a file that is not in the repository, and returns the link and the unit's links. The `unverified` warnings from `poetics verify` offer it again as the way to link a test that is not beside its unit.

## 0.16.0

### Minor Changes

- [#148](https://github.com/Pixerate/poetics/pull/148) [`a1e2774`](https://github.com/Pixerate/poetics/commit/a1e2774b80d3f07cd5a0ace73ba14b004db91554) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` links a test file added or changed beside a unit that names it (`a.ts` and `a.test.ts`, `A.svelte` and `A.test.ts`), as it already did when creating a unit, and reports it as `= <unit> tests: + <file>` with a `linked` count. `IndexPlan` gains `linked`. The store's `linkTest` is implemented. The `unverified` warnings now name the sibling test path to write, instead of the `poetics_link_test` MCP tool, which is still a stub.

### Patch Changes

- Updated dependencies [[`a1e2774`](https://github.com/Pixerate/poetics/commit/a1e2774b80d3f07cd5a0ace73ba14b004db91554)]:
  - @poetics/store@0.10.2

## 0.15.1

### Patch Changes

- [#145](https://github.com/Pixerate/poetics/pull/145) [`e6ba63f`](https://github.com/Pixerate/poetics/commit/e6ba63f210e8206684ad3729960371cd35d53daf) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify`'s warnings now say what clears each one. The no-links, unverified, repeated-rationale and callers-not-updated warnings, and the store's warning for a dependency on a removed unit, name the links or test to add, the MCP tool that records it, and when the warning may be left. When there are warnings, the summary line says they do not fail verify.
- Updated dependencies [[`e6ba63f`](https://github.com/Pixerate/poetics/commit/e6ba63f210e8206684ad3729960371cd35d53daf)]:
  - @poetics/store@0.10.1

## 0.15.0

### Minor Changes

- [#138](https://github.com/Pixerate/poetics/pull/138) [`2f41d04`](https://github.com/Pixerate/poetics/commit/2f41d0460d7961c9ab9a90e4c32adfe203795c75) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` now validates `.poetics/` against the JSON Schemas and store rules, using the schemas `@poetics/store` now ships. New `poetics uid [count]` and `poetics gotchas [--check]` commands replace this repository's scripts, so the skills name only `poetics` commands (ADR 0033).

### Patch Changes

- Updated dependencies [[`2f41d04`](https://github.com/Pixerate/poetics/commit/2f41d0460d7961c9ab9a90e4c32adfe203795c75)]:
  - @poetics/store@0.10.0

## 0.14.1

### Patch Changes

- Updated dependencies [[`967b81a`](https://github.com/Pixerate/poetics/commit/967b81ad7f96109294c33253fc3e8dd0799f8f71)]:
  - @poetics/store@0.9.1

## 0.14.0

### Minor Changes

- [#120](https://github.com/Pixerate/poetics/pull/120) [`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb) Thanks [@surrealroad](https://github.com/surrealroad)! - Notes can record open items: an `assumption` (something the code relies on that nobody has verified, with the `consequence` if it is false), a `consideration` (something to weigh later, with an optional `trigger`) and `planned` work (linked to its tracker item), each with a `statement` and at least one anchor (ADR 0012). `Note` is now a union of `ProblemNote` (gotchas, workarounds and invariants, with symptoms, cause and fix) and `OpenItemNote`, told apart with `isOpenItem` and `isProblemNote`.
  
  - `GOTCHAS.md` leaves open items out, and `pnpm validate` refuses one with no anchor.
  - `poetics_notes` takes a `kind`, alone or with other criteria, and context packs show open items by their statement. `poetics_record_note` records the new kinds.
  - `poetics:check` warns on a `TODO`, `FIXME` or `HACK` comment a change adds with no reference (`TODO([#123](https://github.com/Pixerate/poetics/issues/123))` or `TODO(note:<id>)`), and on an active assumption with no check.
  - `poetics:coverage` counts open items, assumptions with no check, `notImplemented()` stubs and `TODO` comments. `computeCoverage` takes the source text in scope as an optional last argument.

### Patch Changes

- Updated dependencies [[`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb)]:
  - @poetics/core@0.13.0
  - @poetics/store@0.9.0
  - @poetics/adapter-react@0.3.17
  - @poetics/adapter-typescript@0.6.9
  - @poetics/adapter-svelte@0.7.9

## 0.13.1

### Patch Changes

- Updated dependencies [[`9d4f365`](https://github.com/Pixerate/poetics/commit/9d4f3653e819835a169f29faef1bfced212a4c13)]:
  - @poetics/core@0.12.1
  - @poetics/adapter-react@0.3.16
  - @poetics/adapter-typescript@0.6.8
  - @poetics/store@0.8.6
  - @poetics/adapter-svelte@0.7.8

## 0.13.0

### Minor Changes

- [#111](https://github.com/Pixerate/poetics/pull/111) [`34f52a4`](https://github.com/Pixerate/poetics/commit/34f52a476161663e3bcbd366dd10843945be676d) Thanks [@surrealroad](https://github.com/surrealroad)! - Lineage entries that `poetics index` inferred from similar syntax trees now record how they were found, with `via` (`"similarity"` or `"lone"`) and `score` (ADR 0029). `poetics:check` warns with `lone-match` on each new entry found only as a file's lone leftover pair, and `poetics history` and `poetics why` show how an entry was found. `LineageEntry` gains `via` and `score`, and `LineageInference` is new.

### Patch Changes

- Updated dependencies [[`34f52a4`](https://github.com/Pixerate/poetics/commit/34f52a476161663e3bcbd366dd10843945be676d)]:
  - @poetics/core@0.12.0
  - @poetics/adapter-react@0.3.15
  - @poetics/adapter-typescript@0.6.7
  - @poetics/store@0.8.5
  - @poetics/adapter-svelte@0.7.7

## 0.12.4

### Patch Changes

- Updated dependencies [[`ca788fc`](https://github.com/Pixerate/poetics/commit/ca788fcc13dc1cf68236498f9d3ae3d0794f64ff)]:
  - @poetics/core@0.11.0
  - @poetics/adapter-react@0.3.14
  - @poetics/adapter-typescript@0.6.6
  - @poetics/store@0.8.4
  - @poetics/adapter-svelte@0.7.6

## 0.12.3

### Patch Changes

- Updated dependencies [[`2f231bb`](https://github.com/Pixerate/poetics/commit/2f231bb16b80aa7179c98368d26187d10437d093)]:
  - @poetics/core@0.10.1
  - @poetics/adapter-react@0.3.13
  - @poetics/adapter-typescript@0.6.5
  - @poetics/store@0.8.3
  - @poetics/adapter-svelte@0.7.5

## 0.12.2

### Patch Changes

- [#101](https://github.com/Pixerate/poetics/pull/101) [`6e5eb18`](https://github.com/Pixerate/poetics/commit/6e5eb18a1e9583c97fb0616951d0b2522279132c) Thanks [@surrealroad](https://github.com/surrealroad)! - Identity matching has a fifth stage: a member whose owner was renamed or moved follows it, pairing with the member of the owner's match that has the same name within it (ADR 0027). Renaming a Swift type no longer loses members that mention it, or queues its identical members. `CodeUnit` gains `owner`, `TrackedUnit` gains `ownerUid`, and `MatchVia` gains `"owner"`.
- Updated dependencies [[`6e5eb18`](https://github.com/Pixerate/poetics/commit/6e5eb18a1e9583c97fb0616951d0b2522279132c)]:
  - @poetics/core@0.10.0
  - @poetics/adapter-react@0.3.12
  - @poetics/adapter-typescript@0.6.4
  - @poetics/store@0.8.2
  - @poetics/adapter-svelte@0.7.4

## 0.12.1

### Patch Changes

- Updated dependencies [[`fced8bb`](https://github.com/Pixerate/poetics/commit/fced8bba9c370f28f0a5fd9a9c5ea683b2ef5847)]:
  - @poetics/core@0.9.1
  - @poetics/adapter-react@0.3.11
  - @poetics/adapter-typescript@0.6.3
  - @poetics/store@0.8.1
  - @poetics/adapter-svelte@0.7.3

## 0.12.0

### Minor Changes

- [#96](https://github.com/Pixerate/poetics/pull/96) [`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07) Thanks [@surrealroad](https://github.com/surrealroad)! - Run out-of-process adapters (ADR 0025). An `adapters` entry can be a command adapter, `{ name, command, include, timeoutSeconds }`, run once per batch with the adapter protocol on stdin and stdout. Its files go to it alone, a failing or malformed response stops the run with nothing written, and files it cannot read keep their units. `Framework` gains `swiftui` and `EdgeKind` gains `conforms-to` (ADR 0026). `adapterResponseProblems` checks a response's shape without loading the schemas, and the store gains `commandAdapterFor`, `commandAdapters` and `typescriptReads`. `checkChange` now reads code through the adapters too.

### Patch Changes

- Updated dependencies [[`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07)]:
  - @poetics/core@0.9.0
  - @poetics/store@0.8.0
  - @poetics/adapter-react@0.3.10
  - @poetics/adapter-typescript@0.6.2
  - @poetics/adapter-svelte@0.7.2

## 0.11.0

### Minor Changes

- [#95](https://github.com/Pixerate/poetics/pull/95) [`096b2b1`](https://github.com/Pixerate/poetics/commit/096b2b16722da1599605b7a7b70c9e27a85cf252) Thanks [@surrealroad](https://github.com/surrealroad)! - Read code through one adapter interface (ADR 0025): `CodeAdapter`, `adaptersFor`, `indexWith`, `readTextsWith` and `readsAny` in `@poetics/cli`. Indexing, rehash, backfill, declaration discovery and the MCP server's code view use it instead of calling the TypeScript indexer, with the same results. `exportsIntroduced` now takes adapters instead of framework plugins. The history walk no longer calls an edit cosmetic when the unit has no runtime hash.

## 0.10.1

### Patch Changes

- Updated dependencies [[`afb6e69`](https://github.com/Pixerate/poetics/commit/afb6e6933344ab3af3ea2bd6a0fa1816d67a1245)]:
  - @poetics/core@0.8.0
  - @poetics/store@0.7.0
  - @poetics/adapter-react@0.3.9
  - @poetics/adapter-typescript@0.6.1
  - @poetics/adapter-svelte@0.7.1

## 0.10.0

### Minor Changes

- [#92](https://github.com/Pixerate/poetics/pull/92) [`c730697`](https://github.com/Pixerate/poetics/commit/c7306970ae3e91f5b53294ea588a7d67b5fb5ef7) Thanks [@surrealroad](https://github.com/surrealroad)! - Re-record interface hashes that adapter rule changes made stale (ADR 0024). `poetics index` and `poetics rehash` now append a `rehash` version for unchanged `b3:` code whose interface hash the adapters compute differently, so the next edit is no longer misclassified as `interface`. The store check allows that rehash to repeat its parent's `contentHash`, and the change check accepts it on a `b3:` parent. `RehashEntry` gains `reason`. `poetics rehash` now finds Svelte components, which it missed by looking them up as `default`.

### Patch Changes

- Updated dependencies [[`c730697`](https://github.com/Pixerate/poetics/commit/c7306970ae3e91f5b53294ea588a7d67b5fb5ef7)]:
  - @poetics/store@0.6.0

## 0.9.0

### Minor Changes

- [#86](https://github.com/Pixerate/poetics/pull/86) [`1b109e9`](https://github.com/Pixerate/poetics/commit/1b109e9712662be7b6045ce2dd7a1165ef2b384a) Thanks [@surrealroad](https://github.com/surrealroad)! - Backfill no longer treats thin commit evidence as being about one unit (ADR 0022, [#64](https://github.com/Pixerate/poetics/issues/64)). A commit is about one unit only if it introduced one export when it was made, so a survivor of a large commit whose other exports were later deleted is `medium`, not `high`. The unit's doc comment now leads every snapshot rationale, a one-unit commit's text included. Adds `exportsIntroduced`.

## 0.8.4

### Patch Changes

- Updated dependencies [[`eb94bf6`](https://github.com/Pixerate/poetics/commit/eb94bf607589f217ba13cdc28e0f41a03d9e3f58)]:
  - @poetics/adapter-svelte@0.7.0
  - @poetics/adapter-typescript@0.6.0
  - @poetics/adapter-react@0.3.8

## 0.8.3

### Patch Changes

- Updated dependencies [[`d25b259`](https://github.com/Pixerate/poetics/commit/d25b2595e13495a49505972bdecdb6bcbf576b8f)]:
  - @poetics/adapter-typescript@0.5.1
  - @poetics/adapter-react@0.3.7
  - @poetics/adapter-svelte@0.6.1

## 0.8.2

### Patch Changes

- [#81](https://github.com/Pixerate/poetics/pull/81) [`21f1312`](https://github.com/Pixerate/poetics/commit/21f1312d06bd0078c3514358e332dc426bbebd7a) Thanks [@surrealroad](https://github.com/surrealroad)! - Export `detectIn` from `@poetics/cli`, so tools such as the identity gate find units in `.svelte` files the way `poetics index` does ([#66](https://github.com/Pixerate/poetics/issues/66)).

## 0.8.1

### Patch Changes

- [#80](https://github.com/Pixerate/poetics/pull/80) [`95cdbff`](https://github.com/Pixerate/poetics/commit/95cdbffb0b88e4fc9bdbaf5fb5635262fdbc2eae) Thanks [@surrealroad](https://github.com/surrealroad)! - Record rune helpers as `hook` units with `framework: "svelte"` ([#73](https://github.com/Pixerate/poetics/issues/73)): functions in `.svelte.ts` / `.svelte.js` modules or component scripts whose own body calls `$state`, `$derived` or `$effect`. Calls to them are `uses-hook` edges. Adds `createsRuneState`. The CLI now runs the Svelte plugin before React's, so a `use*` rune helper is not claimed as a React hook.
- Updated dependencies [[`95cdbff`](https://github.com/Pixerate/poetics/commit/95cdbffb0b88e4fc9bdbaf5fb5635262fdbc2eae)]:
  - @poetics/adapter-svelte@0.6.0

## 0.8.0

### Minor Changes

- [#79](https://github.com/Pixerate/poetics/pull/79) [`b4f919b`](https://github.com/Pixerate/poetics/commit/b4f919b0dc50e691122491e815ba72aa99472d4b) Thanks [@surrealroad](https://github.com/surrealroad)! - Track functions declared in a Svelte component's `<script>` and `<script module>` as child units owned by the component ([#72](https://github.com/Pixerate/poetics/issues/72)). Each has its own content hash, taken from the function as written, and its own interface and edges from the checker. An edit to one records a version of it and of its component, and the component's version lists its children's hashes in `deps`. Detected and indexed units gain `owner`; a component's edges no longer include what its script functions use; drift, the MCP code view and `poetics index` now include owned units; `relocateUnit` sets or clears the owner when a unit moves.

### Patch Changes

- Updated dependencies [[`b4f919b`](https://github.com/Pixerate/poetics/commit/b4f919b0dc50e691122491e815ba72aa99472d4b)]:
  - @poetics/adapter-svelte@0.5.0
  - @poetics/adapter-typescript@0.5.0
  - @poetics/store@0.5.1
  - @poetics/adapter-react@0.3.6

## 0.7.2

### Patch Changes

- Updated dependencies [[`5ed117c`](https://github.com/Pixerate/poetics/commit/5ed117cff779ccb2a8e5428066851f6bf10a8f51)]:
  - @poetics/adapter-svelte@0.4.0
  - @poetics/adapter-typescript@0.4.0
  - @poetics/adapter-react@0.3.5

## 0.7.1

### Patch Changes

- Updated dependencies [[`42b7098`](https://github.com/Pixerate/poetics/commit/42b7098172402970ba4ebb2e2aa10bb028f524c3)]:
  - @poetics/adapter-svelte@0.3.0

## 0.7.0

### Minor Changes

- [#76](https://github.com/Pixerate/poetics/pull/76) [`6c48ba7`](https://github.com/Pixerate/poetics/commit/6c48ba70a55ffd521055226e4896a910a48d05e0) Thanks [@surrealroad](https://github.com/surrealroad)! - Svelte components are indexed (ADR 0020). `@poetics/adapter-svelte` now exports `sveltePlugin`, a framework plugin for the TypeScript indexer that replaces the `createSvelteAdapter` stub. Each `.svelte` file is turned into TypeScript by `svelte2tsx` and read by the same checker as every other file, so components and `.ts` code resolve to each other. Each component is one `component` unit, hashed from its source as written, with its props type as its interface and `renders` edges to the components it uses.
  
  `FrameworkPlugin` gains `extensions`, `transform`, `ambient` and `detect` for files that are not TypeScript, and `version` may be a string. `filesInScope` reads `.svelte` files when the `svelte` adapter is configured, and `poetics index`, `verify`, `coverage`, `backfill` and the MCP tools use the Svelte plugin when it is.

### Patch Changes

- Updated dependencies [[`6c48ba7`](https://github.com/Pixerate/poetics/commit/6c48ba70a55ffd521055226e4896a910a48d05e0)]:
  - @poetics/adapter-typescript@0.3.0
  - @poetics/adapter-svelte@0.2.0
  - @poetics/store@0.5.0
  - @poetics/adapter-react@0.3.4

## 0.6.0

### Minor Changes

- [#67](https://github.com/Pixerate/poetics/pull/67) [`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server answers `poetics_signals` (a unit's linked issues and pull requests, with titles, states and review comments on its file) and `poetics_context_pack` with an `issue`: it picks the unit the issue most likely touches, says why, and adds the issue's text and the other issues linked from the same code. Issue text is read through the issue tracker on demand and never written to `.poetics/`. `IssueTracker` gains an optional `issue(number)`, which the GitHub tracker implements.

### Patch Changes

- Updated dependencies [[`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353)]:
  - @poetics/core@0.7.0
  - @poetics/adapter-react@0.3.3
  - @poetics/adapter-typescript@0.2.3
  - @poetics/store@0.4.1

## 0.5.0

### Minor Changes

- [#63](https://github.com/Pixerate/poetics/pull/63) [`df077c8`](https://github.com/Pixerate/poetics/commit/df077c87d63f1aa44931ac85f9fe2ede3137780d) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill` gives `high` confidence only when the evidence is about the unit alone: a commit that introduced or changed nothing else, a review comment on its lines, or, in snapshot mode, the unit's own doc comment. A changeset, commit message or pull request that names the unit among others is now `medium` (ADR 0018).

### Patch Changes

- [#63](https://github.com/Pixerate/poetics/pull/63) [`f7afe4a`](https://github.com/Pixerate/poetics/commit/f7afe4a062a0d3ea83a16e30182956b65c71be5b) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --snapshot` leads a unit's extracted rationale with its own doc comment when the changeset or commit text is shared with other units the commit introduced (ADR 0019). A one-unit commit's text stays the whole rationale.

## 0.4.0

### Minor Changes

- [#61](https://github.com/Pixerate/poetics/pull/61) [`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --draft` drafts each version's rationale through a command the repository configures in `backfill.draft.command` (ADR 0017); Poetics names no model or provider. The command reads one JSON draft request on stdin and writes one JSON draft on stdout. Poetics keeps the extracted rationale unless the draft cites only evidence it was given, sets `diffOnly` exactly when it cites nothing, and quotes no pull request or review text. Pull request text is sent only for public repositories or with `--draft-private`. Drafts are cached in `.poetics/cache/drafts.json`. `IssueTracker` gains an optional `visibility`, and the config schema gains `backfill.draft`.

### Patch Changes

- Updated dependencies [[`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9)]:
  - @poetics/core@0.6.0
  - @poetics/store@0.4.0
  - @poetics/adapter-react@0.3.2
  - @poetics/adapter-typescript@0.2.2

## 0.3.0

### Minor Changes

- [#60](https://github.com/Pixerate/poetics/pull/60) [`f14d1a4`](https://github.com/Pixerate/poetics/commit/f14d1a4a510a7a89f7e12e9f8133684b76f7c131) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill` collects pull request evidence (ADR 0011). Pull requests named in merge and squash subjects are linked as `github-pr`, no longer as issues. With a GitHub token (`GITHUB_TOKEN` or `gh auth token`) and an `origin` on github.com, both modes also link the pull requests containing each commit and the issues they close, and raise a version's confidence when a pull request names the unit or a review comment falls on its lines. Pull request and issue text is never written to `.poetics/`; responses are cached in `.poetics/cache/github.json`, a rate limit stops the collectors without failing the backfill, and `--offline` makes no calls. `@poetics/core` adds the `IssueTracker` interface, and a history walk leaves recorded prehistory alone when new evidence would change it.

### Patch Changes

- Updated dependencies [[`f14d1a4`](https://github.com/Pixerate/poetics/commit/f14d1a4a510a7a89f7e12e9f8133684b76f7c131)]:
  - @poetics/core@0.5.0
  - @poetics/adapter-react@0.3.1
  - @poetics/adapter-typescript@0.2.1
  - @poetics/store@0.3.2

## 0.2.1

### Patch Changes

- Updated dependencies [[`299615f`](https://github.com/Pixerate/poetics/commit/299615fadd2c5f4f62c2372e564af4833896a6e5)]:
  - @poetics/core@0.4.0
  - @poetics/adapter-typescript@0.2.0
  - @poetics/adapter-react@0.3.0
  - @poetics/store@0.3.1

## 0.2.0

### Minor Changes

- [#51](https://github.com/Pixerate/poetics/pull/51) [`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics backfill --history` (ADR 0011). It walks the first-parent history, follows each unit through renames and moves with identity matching, and records the versions from before its unit file was committed in a new write-once `prehistory`, each marked `inferred` with rationale from its commit. A unit's prehistory stops where a match would only be queued. `poetics log` and `poetics why` show prehistory, and `poetics verify` and the store's checks enforce its rules. The store gains `setPrehistory` and `extendsPrehistory`.

- [#55](https://github.com/Pixerate/poetics/pull/55) [`7253403`](https://github.com/Pixerate/poetics/commit/72534039979cba5cb462cf20511bdd12c3b01c02) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --history --include-removed` recovers exports deleted before anyone recorded them. Each becomes a unit file with its reconstructed prehistory, a `created` version for the code as it last was, and a `removed` version from the commit that deleted it, all marked `inferred`. Code whose unit file was committed before its deletion is left to `poetics index`, and a rerun does not recover the same deletion twice.

- [#54](https://github.com/Pixerate/poetics/pull/54) [`b51bfcc`](https://github.com/Pixerate/poetics/commit/b51bfccffada77132919a630e5101da136c45459) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics backfill --history [<from>] [<to>]` walks only the first-parent commits after `<from>` up to `<to>`. Code that exists at `<from>` opens its prehistory at its first change in the range, so a later walk from further back extends it. Units recorded after `<to>` are reported rather than given a prehistory that stops short.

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

- [#32](https://github.com/Pixerate/poetics/pull/32) [`9cda7f2`](https://github.com/Pixerate/poetics/commit/9cda7f2a092169e462564ccb3e79d821df58464e) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify [--since <ref>]` and `poetics coverage` run the change check and coverage report that were day-one scripts. The CLI now exports the declaration discovery, drift, change-check and coverage functions behind them, and depends on `typescript`.

- [#38](https://github.com/Pixerate/poetics/pull/38) [`35a768d`](https://github.com/Pixerate/poetics/commit/35a768d4eb418e6efb3ae405abd0eed14521014c) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` now follows test files git saw renamed since `--since`: it rewrites each live unit's `tests[].file` to the new path, moved unit or not, shows it as `= <unit> tests: <from> -> <to>` with a `relinked` count, and includes `relinks` in `--json`. Adds the `relinkTests` store writer.

- [#47](https://github.com/Pixerate/poetics/pull/47) [`ef7b943`](https://github.com/Pixerate/poetics/commit/ef7b943d35665af1ec21b4bcc7e87b2636804c05) Thanks [@surrealroad](https://github.com/surrealroad)! - Serve the MCP write tools. `poetics_record_rationale` gives the newest uncommitted version its rationale. `poetics_declare_lineage` declares a rename, move, split or merge, checked against the code the way `poetics index` matches. `poetics_record_note` records or re-confirms a note and regenerates `GOTCHAS.md`. Writes are attributed to the calling agent. The store's `recordRationale` is implemented, and it gains `createNote`, `confirmNote` and `buildGotchas`; its `declareLineage` stub moves to `@poetics/cli`, which implements it. `poetics index` takes declarations.

- [#36](https://github.com/Pixerate/poetics/pull/36) [`c1c0043`](https://github.com/Pixerate/poetics/commit/c1c0043bd0d0138fd0405e02146612ceed839381) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics index`. It records what changed since a ref: versions classified from their hashes, moves and renames with lineage through identity matching, new units with fresh uids, and removed units. Look-alike matches are reported, never guessed. It is a dry run by default; `--write` records the plan with a rationale that defaults to the commit messages since the ref. The store gains `createUnit` and `relocateUnit`.

- [#44](https://github.com/Pixerate/poetics/pull/44) [`4c5b49e`](https://github.com/Pixerate/poetics/commit/4c5b49ed6c0972695c06d07a51e19a218c2457e7) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics init`. It detects React and Svelte from the dependencies of the root and each workspace package (or from `.tsx` and `.svelte` files), writes `.poetics/config.json` scoped to each package's source, adds `.poetics/cache/` to `.gitignore`, and creates units with a snapshot backfill. It is a dry run without `--write`, and refuses a repository that already has a config. Snapshot backfill is also much faster on large repositories.

- [#45](https://github.com/Pixerate/poetics/pull/45) [`5fa1e89`](https://github.com/Pixerate/poetics/commit/5fa1e892c4b4f4e3a52f47770beedfae91c9b07a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the React adapter. `reactPlugin` plugs into the TypeScript indexer through a new `FrameworkPlugin` interface. It detects components (PascalCase functions that return JSX, or are wrapped in `memo`, `forwardRef` or `lazy`) and hooks, gives components their props, default prop values and forwarded ref as their interface, and records JSX tags as `renders` edges. `createReactAdapter` now takes the indexer's options. The CLI and MCP server run the plugin when `.poetics/config.json` lists `react` in `adapters`. `poetics init` now reads tsconfig files with TypeScript's own parser, so `paths` entries such as `"@/*"` no longer break it.

- [#46](https://github.com/Pixerate/poetics/pull/46) [`1159e9d`](https://github.com/Pixerate/poetics/commit/1159e9d60b3079056f190ed85e49a580ef46274e) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` now reclassifies units whose recorded kind or framework no longer matches what the adapters see, such as functions the React adapter claims as components in a store recorded before it. Reclassifying changes no versions and needs no rationale. The store gains `reclassifyUnit`.

- [#35](https://github.com/Pixerate/poetics/pull/35) [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the rehash (ADR 0014). A new `rehash` change class re-records unchanged code under the indexer's `b3:` hash. `poetics rehash` plans and appends those versions, and `poetics hash` prints a file's unit hashes for hand-written versions. `poetics verify` and `poetics coverage` now compare `b3:` hashes instead of reporting them as unverifiable. `allowProvisionalHashes: false` now applies to each live unit's latest version only, and a note anchored to a unit stays confirmed through a rehash.

### Patch Changes

- [#48](https://github.com/Pixerate/poetics/pull/48) [`f674b0b`](https://github.com/Pixerate/poetics/commit/f674b0ba69d37ef67f6fe168ccaac5835e8cf00c) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics index` links each commit's issue references (`#N`, `owner/repo#N`) to the versions of units in the files that commit touched, instead of giving every version in the range every reference. References in an explicit `--rationale` still go on every version.

- [#37](https://github.com/Pixerate/poetics/pull/37) [`faa7163`](https://github.com/Pixerate/poetics/commit/faa71633c0fb4338c059cfe9ec2c54f2af8ca6ba) Thanks [@surrealroad](https://github.com/surrealroad)! - Move `readConfig`, `PoeticsConfig`, `CoverageThresholds`, `Scope`, `filesInScope`, `createMatcher` and `globToRegExp` from `@poetics/cli` into `@poetics/store`, which owns `.poetics/`. `@poetics/cli` still re-exports the config and scope functions.
- Updated dependencies [[`e47a3d4`](https://github.com/Pixerate/poetics/commit/e47a3d42e5dfc25a8e17e58735b10a528c62b509), [`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc), [`25a0219`](https://github.com/Pixerate/poetics/commit/25a021942e58edb41a3569379b9f4277f8316962), [`4179058`](https://github.com/Pixerate/poetics/commit/41790589c7ba866ebec1c614447dbe207b28ca5f), [`75c7809`](https://github.com/Pixerate/poetics/commit/75c7809053251aca256a5233df8f549cfc2a6939), [`a5da380`](https://github.com/Pixerate/poetics/commit/a5da3800ac2ec1d5478f7cc690d413d3bd627622), [`9fa9bf4`](https://github.com/Pixerate/poetics/commit/9fa9bf41326306e2112c6cea7a373750799b24eb), [`590a911`](https://github.com/Pixerate/poetics/commit/590a911fc1fc56266de9bb833c064c11d32228f3), [`35a768d`](https://github.com/Pixerate/poetics/commit/35a768d4eb418e6efb3ae405abd0eed14521014c), [`2b00ca8`](https://github.com/Pixerate/poetics/commit/2b00ca80421daf47fb1ad3eeb94461bb547f3032), [`98015d7`](https://github.com/Pixerate/poetics/commit/98015d790d9f42371dc89d87652b1974236ebf4b), [`ef7b943`](https://github.com/Pixerate/poetics/commit/ef7b943d35665af1ec21b4bcc7e87b2636804c05), [`c1c0043`](https://github.com/Pixerate/poetics/commit/c1c0043bd0d0138fd0405e02146612ceed839381), [`5fa1e89`](https://github.com/Pixerate/poetics/commit/5fa1e892c4b4f4e3a52f47770beedfae91c9b07a), [`2d9d2c2`](https://github.com/Pixerate/poetics/commit/2d9d2c2bb204000430a69194741c6837a2bc9d5d), [`4b15948`](https://github.com/Pixerate/poetics/commit/4b159485437b1bbe130d02692ec96b3e3d08e1b9), [`1159e9d`](https://github.com/Pixerate/poetics/commit/1159e9d60b3079056f190ed85e49a580ef46274e), [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e), [`e238728`](https://github.com/Pixerate/poetics/commit/e23872825cff8ea5d63b7a3330f431a1800c5470), [`15dc817`](https://github.com/Pixerate/poetics/commit/15dc817e3a9864b2dfe2c9f51af222abd6426b27), [`faa7163`](https://github.com/Pixerate/poetics/commit/faa71633c0fb4338c059cfe9ec2c54f2af8ca6ba)]:
  - @poetics/adapter-typescript@0.1.0
  - @poetics/core@0.3.0
  - @poetics/store@0.3.0
  - @poetics/adapter-react@0.2.0

## 0.1.2

### Patch Changes

- [`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c) Thanks [@surrealroad](https://github.com/surrealroad)! - Published `exports` no longer include the `poetics-source` condition, which pointed at `src/index.ts`, a file the packages don't ship. Consumers running with `--conditions=poetics-source` now resolve to `dist/` instead of failing.
- Updated dependencies [[`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c)]:
  - @poetics/core@0.2.1
  - @poetics/store@0.2.1

## 0.1.1

### Patch Changes

- [`c064012`](https://github.com/Pixerate/poetics/commit/c064012fedef2489dbdef3509f00f45f3d23fd98) Thanks [@surrealroad](https://github.com/surrealroad)! - List the planned `poetics coverage` command and `poetics verify --since <ref>` in the CLI's help.
- Updated dependencies [[`02d4607`](https://github.com/Pixerate/poetics/commit/02d460760e1a6f155fa030346f6a2f6a3c0e362a)]:
  - @poetics/core@0.2.0
  - @poetics/store@0.2.0

## 0.1.0

### Minor Changes

- [`ed9ebd8`](https://github.com/Pixerate/poetics/commit/ed9ebd87250609a39068752b5c10d5292a32973a) Thanks [@surrealroad](https://github.com/surrealroad)! - Seed the packages with typed interface stubs from the plan. `@poetics/core` mints uids and computes provisional hashes; `@poetics/store` validates the `.poetics/` JSON store and maintains the local SQLite index.

### Patch Changes

- Updated dependencies [[`ed9ebd8`](https://github.com/Pixerate/poetics/commit/ed9ebd87250609a39068752b5c10d5292a32973a)]:
  - @poetics/core@0.1.0
  - @poetics/store@0.1.0
