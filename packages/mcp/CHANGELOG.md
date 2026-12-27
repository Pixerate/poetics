# @poetics/mcp

## 0.13.13

### Patch Changes

- Updated dependencies [[`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed)]:
  - @poetics/core@0.18.0
  - @poetics/store@0.18.2
  - @poetics/cli@0.40.0
  - @poetics/adapter-typescript@0.10.2

## 0.13.12

### Patch Changes

- Updated dependencies [[`e58c1a0`](https://github.com/Pixerate/poetics/commit/e58c1a06a015043ce2560e920a7d36c3076a9792)]:
  - @poetics/cli@0.39.0

## 0.13.11

### Patch Changes

- Updated dependencies [[`9a68302`](https://github.com/Pixerate/poetics/commit/9a68302450cf98d2df7577214b1a266fa0d48a85)]:
  - @poetics/core@0.17.2
  - @poetics/adapter-typescript@0.10.1
  - @poetics/cli@0.38.2
  - @poetics/store@0.18.1

## 0.13.10

### Patch Changes

- Updated dependencies [[`c616ed3`](https://github.com/Pixerate/poetics/commit/c616ed3ac29c130b2c6de8d27559ceab90d6021a)]:
  - @poetics/cli@0.38.1

## 0.13.9

### Patch Changes

- Updated dependencies [[`6272710`](https://github.com/Pixerate/poetics/commit/6272710d750d1d35cff0e6e2caa57ff18bab318f)]:
  - @poetics/store@0.18.0
  - @poetics/cli@0.38.0

## 0.13.8

### Patch Changes

- Updated dependencies [[`ca59e0b`](https://github.com/Pixerate/poetics/commit/ca59e0b35a3d82ccbb65c1510ba23cc17a103445)]:
  - @poetics/cli@0.37.0

## 0.13.7

### Patch Changes

- Updated dependencies [[`941d5fc`](https://github.com/Pixerate/poetics/commit/941d5fc82c324e59393b2274f37214843faa358d)]:
  - @poetics/cli@0.36.1

## 0.13.6

### Patch Changes

- Updated dependencies [[`bc83b48`](https://github.com/Pixerate/poetics/commit/bc83b4873f49f4609498f7194e2840beffffffd5)]:
  - @poetics/cli@0.36.0

## 0.13.5

### Patch Changes

- Updated dependencies [[`aa78a35`](https://github.com/Pixerate/poetics/commit/aa78a35331c819555428465543b85802a8759c4c)]:
  - @poetics/cli@0.35.1

## 0.13.4

### Patch Changes

- Updated dependencies [[`a14d2c0`](https://github.com/Pixerate/poetics/commit/a14d2c00aa95fdb791d2b65538b9ce3fb3f02b39)]:
  - @poetics/adapter-typescript@0.10.0
  - @poetics/cli@0.35.0

## 0.13.3

### Patch Changes

- Updated dependencies [[`ef7e4dd`](https://github.com/Pixerate/poetics/commit/ef7e4dd9746cd69f357e6f1f256b6345c2ddb11c)]:
  - @poetics/cli@0.34.1

## 0.13.2

### Patch Changes

- Updated dependencies [[`b17763e`](https://github.com/Pixerate/poetics/commit/b17763e8cbd80f1730aec9217f599a99d223cf37)]:
  - @poetics/cli@0.34.0

## 0.13.1

### Patch Changes

- [#194](https://github.com/Pixerate/poetics/pull/194) [`bae1d8a`](https://github.com/Pixerate/poetics/commit/bae1d8a0b6dc0da209eac29732d8513270e4f02c) Thanks [@surrealroad](https://github.com/surrealroad)! - Link tests that are not beside the code. `poetics index` now links a unit with no test beside it to every test file in its package that uses it, such as those in a `test/` folder. To link the tests of an existing store, run `poetics index --write --since <ref>` with a ref from before they were written. Relative imports with no file extension now resolve in ES modules too, so uses through them are no longer missed.
- Updated dependencies [[`bae1d8a`](https://github.com/Pixerate/poetics/commit/bae1d8a0b6dc0da209eac29732d8513270e4f02c)]:
  - @poetics/adapter-typescript@0.9.0
  - @poetics/cli@0.33.0

## 0.13.0

### Minor Changes

- [#193](https://github.com/Pixerate/poetics/pull/193) [`758414f`](https://github.com/Pixerate/poetics/commit/758414f5a93ed788ba8f27504a0df72cf167dda8) Thanks [@surrealroad](https://github.com/surrealroad)! - Link units across the packages of a monorepo. An import of another package in the repository now leads to its source instead of its built files, so impact, callers and affected tests cross packages, built or not. A use whose source cannot be found is listed as unresolved. The next `poetics index` may record `rehash` versions for units whose inferred types now print differently.

### Patch Changes

- Updated dependencies [[`758414f`](https://github.com/Pixerate/poetics/commit/758414f5a93ed788ba8f27504a0df72cf167dda8)]:
  - @poetics/adapter-typescript@0.8.0
  - @poetics/cli@0.32.0

## 0.12.7

### Patch Changes

- [#192](https://github.com/Pixerate/poetics/pull/192) [`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a) Thanks [@surrealroad](https://github.com/surrealroad)! - Never overwrite a `GOTCHAS.md` that Poetics did not generate. `poetics_record_note` and `poetics gotchas` replaced a hand-written file with the generated one; both now leave it alone and say so. The store exports `syncGotchas`, the one function that writes the file.
- Updated dependencies [[`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a)]:
  - @poetics/store@0.17.0
  - @poetics/cli@0.31.1

## 0.12.6

### Patch Changes

- Updated dependencies [[`5405f8b`](https://github.com/Pixerate/poetics/commit/5405f8b73cb2142014fca162e45df21506916e15)]:
  - @poetics/cli@0.31.0

## 0.12.5

### Patch Changes

- Updated dependencies [[`018d7e0`](https://github.com/Pixerate/poetics/commit/018d7e02bee21b73eb09b900094916a6ecbb4b44)]:
  - @poetics/core@0.17.1
  - @poetics/adapter-typescript@0.7.1
  - @poetics/cli@0.30.1
  - @poetics/store@0.16.1

## 0.12.4

### Patch Changes

- [#187](https://github.com/Pixerate/poetics/pull/187) [`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb) Thanks [@surrealroad](https://github.com/surrealroad)! - A recorded test run no longer verifies a unit after an edit to private code in its file, or to an exported constant or class it can import (ADR 0045). Runs recorded by an earlier version look stale: record them again, or delete them with `poetics evidence prune --write`. The TypeScript indexer's result now includes what each file imports.
- Updated dependencies [[`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb)]:
  - @poetics/adapter-typescript@0.7.0
  - @poetics/cli@0.30.0

## 0.12.3

### Patch Changes

- Updated dependencies [[`4bf7ac3`](https://github.com/Pixerate/poetics/commit/4bf7ac3b0bd1d37d95b5596b6811827d04fe30f9)]:
  - @poetics/cli@0.29.0

## 0.12.2

### Patch Changes

- Updated dependencies [[`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945)]:
  - @poetics/cli@0.28.0
  - @poetics/core@0.17.0
  - @poetics/store@0.16.0
  - @poetics/adapter-typescript@0.6.13

## 0.12.1

### Patch Changes

- Updated dependencies [[`8214b96`](https://github.com/Pixerate/poetics/commit/8214b9605e82858d94aecd99a42d9b83b2e28eb1)]:
  - @poetics/cli@0.27.0
  - @poetics/store@0.15.1

## 0.12.0

### Minor Changes

- [#182](https://github.com/Pixerate/poetics/pull/182) [`e388823`](https://github.com/Pixerate/poetics/commit/e3888231c49f4fba425fb59127f92c3f108e86d1) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics_context_pack` says what recorded test runs show for its unit: `verification` for the unit and `verified` for each linked test, as `poetics_unit` does (ADR 0040). Both are left out when no run covers the unit.

## 0.11.1

### Patch Changes

- Updated dependencies [[`b1fce35`](https://github.com/Pixerate/poetics/commit/b1fce35c1f9cfd1e46a12c1580f5cff3be1eb66b)]:
  - @poetics/cli@0.26.0
  - @poetics/store@0.15.0

## 0.11.0

### Minor Changes

- [#180](https://github.com/Pixerate/poetics/pull/180) [`68e11f5`](https://github.com/Pixerate/poetics/commit/68e11f50735d0597d9e979e141db2f870d97a049) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics_unit` takes `verified` from recorded test runs, by the same rules as `poetics verify`, instead of from `verifiedAgainst`, which nothing writes (ADR 0040). A new `verification` field gives the unit's state: `verified`, `failing`, `stale` or `none`. `currentHashes` now takes a `CodeView` rather than building one.

### Patch Changes

- Updated dependencies [[`68e11f5`](https://github.com/Pixerate/poetics/commit/68e11f50735d0597d9e979e141db2f870d97a049)]:
  - @poetics/cli@0.25.0

## 0.10.3

### Patch Changes

- Updated dependencies [[`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6)]:
  - @poetics/cli@0.24.0
  - @poetics/store@0.14.0

## 0.10.2

### Patch Changes

- [#178](https://github.com/Pixerate/poetics/pull/178) [`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.
- Updated dependencies [[`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd)]:
  - @poetics/store@0.13.0
  - @poetics/cli@0.23.0

## 0.10.1

### Patch Changes

- Updated dependencies [[`6152090`](https://github.com/Pixerate/poetics/commit/6152090974b3d612378a8ee454a7058dcebfe5c8)]:
  - @poetics/core@0.16.0
  - @poetics/store@0.12.0
  - @poetics/adapter-typescript@0.6.12
  - @poetics/cli@0.22.1

## 0.10.0

### Minor Changes

- [#175](https://github.com/Pixerate/poetics/pull/175) [`e341eff`](https://github.com/Pixerate/poetics/commit/e341eff31d60b3a423fbefe3375ce43eb738405c) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves thirteen tools, not fifteen (ADR 0039). `poetics_unit` returns each linked test with `verified`, and takes `history`, a number of the newest versions to include, so `poetics_tests_for` and `poetics_history` are retired. `poetics_verify` is renamed `poetics_status`, with the same report, and its description says it is not the check that a change is recorded, which is `poetics verify`.

## 0.9.5

### Patch Changes

- [#169](https://github.com/Pixerate/poetics/pull/169) [`fe276b4`](https://github.com/Pixerate/poetics/commit/fe276b40681e1eb1497b101a91c9f56a7caa2ee1) Thanks [@surrealroad](https://github.com/surrealroad)! - Shorten the MCP tool descriptions by about a third. Agents resend the tool list on every turn.

## 0.9.4

### Patch Changes

- Updated dependencies [[`b58ebb4`](https://github.com/Pixerate/poetics/commit/b58ebb41e1837bedd35cef4517fe661245ab1100)]:
  - @poetics/cli@0.22.0

## 0.9.3

### Patch Changes

- Updated dependencies [[`a6be739`](https://github.com/Pixerate/poetics/commit/a6be7391b680a72b1324c0470995405d221ff2d3)]:
  - @poetics/cli@0.21.1
  - @poetics/store@0.11.2

## 0.9.2

### Patch Changes

- Updated dependencies [[`fd38758`](https://github.com/Pixerate/poetics/commit/fd387586154ac495a2c836240cca7224091267bd)]:
  - @poetics/cli@0.21.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`02b9816`](https://github.com/Pixerate/poetics/commit/02b98161baf75f1d8ea7de25900c366b0e9f488a)]:
  - @poetics/cli@0.20.0

## 0.9.0

### Minor Changes

- [#152](https://github.com/Pixerate/poetics/pull/152) [`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f) Thanks [@surrealroad](https://github.com/surrealroad)! - Docs left behind by an interface change are flagged (ADR 0035). `poetics verify` warns `stale-docs` when an `interface` version follows the version a unit's docs were written against (`docsAgainst`, or the unit's first version when it has none). `poetics_verify` lists those docs under `staleDocs` with `reason: "interface-changed"`, and docs that differ from the code's with `reason: "differs"`. `@poetics/core` exports `docsOutdated`.

### Patch Changes

- Updated dependencies [[`c154f3c`](https://github.com/Pixerate/poetics/commit/c154f3ca734f95f168ed08182a68f73e5102a51f)]:
  - @poetics/core@0.15.0
  - @poetics/cli@0.19.0
  - @poetics/adapter-typescript@0.6.11
  - @poetics/store@0.11.1

## 0.8.1

### Patch Changes

- Updated dependencies [[`530d4fe`](https://github.com/Pixerate/poetics/commit/530d4feeb92065442334f01862c5989163517157)]:
  - @poetics/cli@0.18.0

## 0.8.0

### Minor Changes

- [#150](https://github.com/Pixerate/poetics/pull/150) [`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_set_docs` (ADR 0035). It writes a unit's docs as its doc comment in the source: a TSDoc block above the declaration that keeps existing tags, or a Svelte component's `<!-- @component -->` comment. It then stores them with the new unit field `docsAgainst`, the `contentHash` of the latest version. The CLI exports `writeDocs` and `withDocComment`. The store's `setDocs` is implemented, the unit schema gains `docsAgainst`, and `checkStore` reports a `docsAgainst` that matches none of the unit's versions.

### Patch Changes

- Updated dependencies [[`5a024bc`](https://github.com/Pixerate/poetics/commit/5a024bc99f1002e1cce5c80decdd4cc4b75bb311)]:
  - @poetics/cli@0.17.0
  - @poetics/store@0.11.0
  - @poetics/core@0.14.0
  - @poetics/adapter-typescript@0.6.10

## 0.7.0

### Minor Changes

- [#149](https://github.com/Pixerate/poetics/pull/149) [`79f47a9`](https://github.com/Pixerate/poetics/commit/79f47a9d07767263462527a1affe1561b58d2435) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server serves `poetics_link_test`: it links a test file (and optionally a test name in it) to a unit with `"via": "explicit"`, refusing a file that is not in the repository, and returns the link and the unit's links. The `unverified` warnings from `poetics verify` offer it again as the way to link a test that is not beside its unit.

### Patch Changes

- Updated dependencies [[`79f47a9`](https://github.com/Pixerate/poetics/commit/79f47a9d07767263462527a1affe1561b58d2435)]:
  - @poetics/cli@0.16.1

## 0.6.2

### Patch Changes

- Updated dependencies [[`a1e2774`](https://github.com/Pixerate/poetics/commit/a1e2774b80d3f07cd5a0ace73ba14b004db91554)]:
  - @poetics/cli@0.16.0
  - @poetics/store@0.10.2

## 0.6.1

### Patch Changes

- Updated dependencies [[`e6ba63f`](https://github.com/Pixerate/poetics/commit/e6ba63f210e8206684ad3729960371cd35d53daf)]:
  - @poetics/cli@0.15.1
  - @poetics/store@0.10.1

## 0.6.0

### Minor Changes

- [#139](https://github.com/Pixerate/poetics/pull/139) [`973600d`](https://github.com/Pixerate/poetics/commit/973600d7e480995196751468bb5d2374bcbf0e46) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics_verify` now checks `.poetics/` against the schemas and store rules, like `poetics verify`. It lists the problems as `store`, and an error makes `ok` false. A unit file's problems are listed when its code is in scope (ADR 0033).

## 0.5.2

### Patch Changes

- Updated dependencies [[`2f41d04`](https://github.com/Pixerate/poetics/commit/2f41d0460d7961c9ab9a90e4c32adfe203795c75)]:
  - @poetics/cli@0.15.0
  - @poetics/store@0.10.0

## 0.5.1

### Patch Changes

- [#131](https://github.com/Pixerate/poetics/pull/131) [`967b81a`](https://github.com/Pixerate/poetics/commit/967b81ad7f96109294c33253fc3e8dd0799f8f71) Thanks [@surrealroad](https://github.com/surrealroad)! - Accept a version that reverts code to an earlier one: `checkStore` now only rejects a version that repeats the `contentHash` of the version straight before it, so `pnpm validate` agrees with `poetics verify` on reverts. Notes anchored at a hash stay confirmed when the code is reverted to it, and `linkedSignals` lists every version that links an issue (ADR 0032).
- Updated dependencies [[`967b81a`](https://github.com/Pixerate/poetics/commit/967b81ad7f96109294c33253fc3e8dd0799f8f71)]:
  - @poetics/store@0.9.1
  - @poetics/cli@0.14.1

## 0.5.0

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
  - @poetics/cli@0.14.0
  - @poetics/adapter-typescript@0.6.9

## 0.4.19

### Patch Changes

- Updated dependencies [[`9d4f365`](https://github.com/Pixerate/poetics/commit/9d4f3653e819835a169f29faef1bfced212a4c13)]:
  - @poetics/core@0.12.1
  - @poetics/adapter-typescript@0.6.8
  - @poetics/cli@0.13.1
  - @poetics/store@0.8.6

## 0.4.18

### Patch Changes

- Updated dependencies [[`34f52a4`](https://github.com/Pixerate/poetics/commit/34f52a476161663e3bcbd366dd10843945be676d)]:
  - @poetics/core@0.12.0
  - @poetics/cli@0.13.0
  - @poetics/adapter-typescript@0.6.7
  - @poetics/store@0.8.5

## 0.4.17

### Patch Changes

- Updated dependencies [[`ca788fc`](https://github.com/Pixerate/poetics/commit/ca788fcc13dc1cf68236498f9d3ae3d0794f64ff)]:
  - @poetics/core@0.11.0
  - @poetics/adapter-typescript@0.6.6
  - @poetics/cli@0.12.4
  - @poetics/store@0.8.4

## 0.4.16

### Patch Changes

- Updated dependencies [[`2f231bb`](https://github.com/Pixerate/poetics/commit/2f231bb16b80aa7179c98368d26187d10437d093)]:
  - @poetics/core@0.10.1
  - @poetics/adapter-typescript@0.6.5
  - @poetics/cli@0.12.3
  - @poetics/store@0.8.3

## 0.4.15

### Patch Changes

- Updated dependencies [[`6e5eb18`](https://github.com/Pixerate/poetics/commit/6e5eb18a1e9583c97fb0616951d0b2522279132c)]:
  - @poetics/core@0.10.0
  - @poetics/cli@0.12.2
  - @poetics/adapter-typescript@0.6.4
  - @poetics/store@0.8.2

## 0.4.14

### Patch Changes

- Updated dependencies [[`fced8bb`](https://github.com/Pixerate/poetics/commit/fced8bba9c370f28f0a5fd9a9c5ea683b2ef5847)]:
  - @poetics/core@0.9.1
  - @poetics/adapter-typescript@0.6.3
  - @poetics/cli@0.12.1
  - @poetics/store@0.8.1

## 0.4.13

### Patch Changes

- [#96](https://github.com/Pixerate/poetics/pull/96) [`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07) Thanks [@surrealroad](https://github.com/surrealroad)! - Run out-of-process adapters (ADR 0025). An `adapters` entry can be a command adapter, `{ name, command, include, timeoutSeconds }`, run once per batch with the adapter protocol on stdin and stdout. Its files go to it alone, a failing or malformed response stops the run with nothing written, and files it cannot read keep their units. `Framework` gains `swiftui` and `EdgeKind` gains `conforms-to` (ADR 0026). `adapterResponseProblems` checks a response's shape without loading the schemas, and the store gains `commandAdapterFor`, `commandAdapters` and `typescriptReads`. `checkChange` now reads code through the adapters too.
- Updated dependencies [[`99a8a43`](https://github.com/Pixerate/poetics/commit/99a8a43d512ef299133c23a9c471de841b541e07)]:
  - @poetics/core@0.9.0
  - @poetics/store@0.8.0
  - @poetics/cli@0.12.0
  - @poetics/adapter-typescript@0.6.2

## 0.4.12

### Patch Changes

- [#95](https://github.com/Pixerate/poetics/pull/95) [`096b2b1`](https://github.com/Pixerate/poetics/commit/096b2b16722da1599605b7a7b70c9e27a85cf252) Thanks [@surrealroad](https://github.com/surrealroad)! - Read code through one adapter interface (ADR 0025): `CodeAdapter`, `adaptersFor`, `indexWith`, `readTextsWith` and `readsAny` in `@poetics/cli`. Indexing, rehash, backfill, declaration discovery and the MCP server's code view use it instead of calling the TypeScript indexer, with the same results. `exportsIntroduced` now takes adapters instead of framework plugins. The history walk no longer calls an edit cosmetic when the unit has no runtime hash.
- Updated dependencies [[`096b2b1`](https://github.com/Pixerate/poetics/commit/096b2b16722da1599605b7a7b70c9e27a85cf252)]:
  - @poetics/cli@0.11.0

## 0.4.11

### Patch Changes

- Updated dependencies [[`afb6e69`](https://github.com/Pixerate/poetics/commit/afb6e6933344ab3af3ea2bd6a0fa1816d67a1245)]:
  - @poetics/core@0.8.0
  - @poetics/store@0.7.0
  - @poetics/adapter-typescript@0.6.1
  - @poetics/cli@0.10.1

## 0.4.10

### Patch Changes

- Updated dependencies [[`c730697`](https://github.com/Pixerate/poetics/commit/c7306970ae3e91f5b53294ea588a7d67b5fb5ef7)]:
  - @poetics/cli@0.10.0
  - @poetics/store@0.6.0

## 0.4.9

### Patch Changes

- Updated dependencies [[`1b109e9`](https://github.com/Pixerate/poetics/commit/1b109e9712662be7b6045ce2dd7a1165ef2b384a)]:
  - @poetics/cli@0.9.0

## 0.4.8

### Patch Changes

- Updated dependencies [[`eb94bf6`](https://github.com/Pixerate/poetics/commit/eb94bf607589f217ba13cdc28e0f41a03d9e3f58)]:
  - @poetics/adapter-typescript@0.6.0
  - @poetics/cli@0.8.4

## 0.4.7

### Patch Changes

- Updated dependencies [[`d25b259`](https://github.com/Pixerate/poetics/commit/d25b2595e13495a49505972bdecdb6bcbf576b8f)]:
  - @poetics/adapter-typescript@0.5.1
  - @poetics/cli@0.8.3

## 0.4.6

### Patch Changes

- Updated dependencies [[`21f1312`](https://github.com/Pixerate/poetics/commit/21f1312d06bd0078c3514358e332dc426bbebd7a)]:
  - @poetics/cli@0.8.2

## 0.4.5

### Patch Changes

- Updated dependencies [[`95cdbff`](https://github.com/Pixerate/poetics/commit/95cdbffb0b88e4fc9bdbaf5fb5635262fdbc2eae)]:
  - @poetics/cli@0.8.1

## 0.4.4

### Patch Changes

- [#79](https://github.com/Pixerate/poetics/pull/79) [`b4f919b`](https://github.com/Pixerate/poetics/commit/b4f919b0dc50e691122491e815ba72aa99472d4b) Thanks [@surrealroad](https://github.com/surrealroad)! - Track functions declared in a Svelte component's `<script>` and `<script module>` as child units owned by the component ([#72](https://github.com/Pixerate/poetics/issues/72)). Each has its own content hash, taken from the function as written, and its own interface and edges from the checker. An edit to one records a version of it and of its component, and the component's version lists its children's hashes in `deps`. Detected and indexed units gain `owner`; a component's edges no longer include what its script functions use; drift, the MCP code view and `poetics index` now include owned units; `relocateUnit` sets or clears the owner when a unit moves.
- Updated dependencies [[`b4f919b`](https://github.com/Pixerate/poetics/commit/b4f919b0dc50e691122491e815ba72aa99472d4b)]:
  - @poetics/adapter-typescript@0.5.0
  - @poetics/cli@0.8.0
  - @poetics/store@0.5.1

## 0.4.3

### Patch Changes

- Updated dependencies [[`5ed117c`](https://github.com/Pixerate/poetics/commit/5ed117cff779ccb2a8e5428066851f6bf10a8f51)]:
  - @poetics/adapter-typescript@0.4.0
  - @poetics/cli@0.7.2

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @poetics/cli@0.7.1

## 0.4.1

### Patch Changes

- [#76](https://github.com/Pixerate/poetics/pull/76) [`6c48ba7`](https://github.com/Pixerate/poetics/commit/6c48ba70a55ffd521055226e4896a910a48d05e0) Thanks [@surrealroad](https://github.com/surrealroad)! - Svelte components are indexed (ADR 0020). `@poetics/adapter-svelte` now exports `sveltePlugin`, a framework plugin for the TypeScript indexer that replaces the `createSvelteAdapter` stub. Each `.svelte` file is turned into TypeScript by `svelte2tsx` and read by the same checker as every other file, so components and `.ts` code resolve to each other. Each component is one `component` unit, hashed from its source as written, with its props type as its interface and `renders` edges to the components it uses.
  
  `FrameworkPlugin` gains `extensions`, `transform`, `ambient` and `detect` for files that are not TypeScript, and `version` may be a string. `filesInScope` reads `.svelte` files when the `svelte` adapter is configured, and `poetics index`, `verify`, `coverage`, `backfill` and the MCP tools use the Svelte plugin when it is.
- Updated dependencies [[`6c48ba7`](https://github.com/Pixerate/poetics/commit/6c48ba70a55ffd521055226e4896a910a48d05e0)]:
  - @poetics/adapter-typescript@0.3.0
  - @poetics/store@0.5.0
  - @poetics/cli@0.7.0

## 0.4.0

### Minor Changes

- [#67](https://github.com/Pixerate/poetics/pull/67) [`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server answers `poetics_signals` (a unit's linked issues and pull requests, with titles, states and review comments on its file) and `poetics_context_pack` with an `issue`: it picks the unit the issue most likely touches, says why, and adds the issue's text and the other issues linked from the same code. Issue text is read through the issue tracker on demand and never written to `.poetics/`. `IssueTracker` gains an optional `issue(number)`, which the GitHub tracker implements.

### Patch Changes

- Updated dependencies [[`1126038`](https://github.com/Pixerate/poetics/commit/1126038605e3ee809b4bc37ffabefb34f9929353)]:
  - @poetics/core@0.7.0
  - @poetics/cli@0.6.0
  - @poetics/adapter-react@0.3.3
  - @poetics/adapter-typescript@0.2.3
  - @poetics/store@0.4.1

## 0.3.4

### Patch Changes

- Updated dependencies [[`df077c8`](https://github.com/Pixerate/poetics/commit/df077c87d63f1aa44931ac85f9fe2ede3137780d), [`f7afe4a`](https://github.com/Pixerate/poetics/commit/f7afe4a062a0d3ea83a16e30182956b65c71be5b)]:
  - @poetics/cli@0.5.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`f6a3cce`](https://github.com/Pixerate/poetics/commit/f6a3cce234ca2f956b4b65d2ee1cb4340223b0c9)]:
  - @poetics/core@0.6.0
  - @poetics/store@0.4.0
  - @poetics/cli@0.4.0
  - @poetics/adapter-react@0.3.2
  - @poetics/adapter-typescript@0.2.2

## 0.3.2

### Patch Changes

- Updated dependencies [[`f14d1a4`](https://github.com/Pixerate/poetics/commit/f14d1a4a510a7a89f7e12e9f8133684b76f7c131)]:
  - @poetics/core@0.5.0
  - @poetics/cli@0.3.0
  - @poetics/adapter-react@0.3.1
  - @poetics/adapter-typescript@0.2.1
  - @poetics/store@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [[`299615f`](https://github.com/Pixerate/poetics/commit/299615fadd2c5f4f62c2372e564af4833896a6e5)]:
  - @poetics/core@0.4.0
  - @poetics/adapter-typescript@0.2.0
  - @poetics/adapter-react@0.3.0
  - @poetics/cli@0.2.1
  - @poetics/store@0.3.1

## 0.3.0

### Minor Changes

- [#13](https://github.com/Pixerate/poetics/pull/13) [`4179058`](https://github.com/Pixerate/poetics/commit/41790589c7ba866ebec1c614447dbe207b28ca5f) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the planned `poetics changes` command, `poetics_changes` MCP tool and
  `changesBetween` store API (stubs) for "what changed, and why" between two refs.

- [#14](https://github.com/Pixerate/poetics/pull/14) [`75c7809`](https://github.com/Pixerate/poetics/commit/75c7809053251aca256a5233df8f549cfc2a6939) Thanks [@surrealroad](https://github.com/surrealroad)! - Implement "what changed, and why" between two refs: `changesBetween` walks the
  range with git and reports each commit's unit versions with rationale,
  removals and interface changes first, plus commits that recorded no unit and
  decisions and notes added. `poetics changes [from] [to]` prints it (or JSON
  with `--json`), and the MCP server answers `poetics_changes`. `run` takes an
  optional repository root. `--impact` waits for the indexer.

- [#32](https://github.com/Pixerate/poetics/pull/32) [`a5da380`](https://github.com/Pixerate/poetics/commit/a5da3800ac2ec1d5478f7cc690d413d3bd627622) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics log <unit>` and `poetics why <unit>` print a unit's version history and the rationale chain behind it. `resolveUnit` moves from `@poetics/mcp` to `@poetics/store` and takes `(paths, db, ref)`.

- [#37](https://github.com/Pixerate/poetics/pull/37) [`2b00ca8`](https://github.com/Pixerate/poetics/commit/2b00ca80421daf47fb1ad3eeb94461bb547f3032) Thanks [@surrealroad](https://github.com/surrealroad)! - The MCP server reads the code. Context packs include the unit's code and signature, and the signatures of its callers and dependencies. `poetics_impact` ranks the units a change reaches through the composition graph, and `poetics_changes` does too with `impact: true`. `poetics_verify` reports what is behind in a path scope. The indexer gives each unit a `signatureText`, and counts what a private helper uses as used by the exported unit that calls it.

- [#31](https://github.com/Pixerate/poetics/pull/31) [`98015d7`](https://github.com/Pixerate/poetics/commit/98015d790d9f42371dc89d87652b1974236ebf4b) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics-mcp` serves MCP over stdio. It answers `poetics_context_pack` (token-budgeted), `poetics_search`, `poetics_unit`, `poetics_history`, `poetics_changes`, `poetics_tests_for` and `poetics_notes` from the store, and lists only those tools. `PoeticsServer` gains `tools()`, and `listen()` accepts streams. The store adds `readUnit`, a `match: "any"` option on `searchUnits`, and `docs` on `UnitRow`.

- [#47](https://github.com/Pixerate/poetics/pull/47) [`ef7b943`](https://github.com/Pixerate/poetics/commit/ef7b943d35665af1ec21b4bcc7e87b2636804c05) Thanks [@surrealroad](https://github.com/surrealroad)! - Serve the MCP write tools. `poetics_record_rationale` gives the newest uncommitted version its rationale. `poetics_declare_lineage` declares a rename, move, split or merge, checked against the code the way `poetics index` matches. `poetics_record_note` records or re-confirms a note and regenerates `GOTCHAS.md`. Writes are attributed to the calling agent. The store's `recordRationale` is implemented, and it gains `createNote`, `confirmNote` and `buildGotchas`; its `declareLineage` stub moves to `@poetics/cli`, which implements it. `poetics index` takes declarations.

- [#45](https://github.com/Pixerate/poetics/pull/45) [`5fa1e89`](https://github.com/Pixerate/poetics/commit/5fa1e892c4b4f4e3a52f47770beedfae91c9b07a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add the React adapter. `reactPlugin` plugs into the TypeScript indexer through a new `FrameworkPlugin` interface. It detects components (PascalCase functions that return JSX, or are wrapped in `memo`, `forwardRef` or `lazy`) and hooks, gives components their props, default prop values and forwarded ref as their interface, and records JSX tags as `renders` edges. `createReactAdapter` now takes the indexer's options. The CLI and MCP server run the plugin when `.poetics/config.json` lists `react` in `adapters`. `poetics init` now reads tsconfig files with TypeScript's own parser, so `paths` entries such as `"@/*"` no longer break it.

### Patch Changes

- Updated dependencies [[`e47a3d4`](https://github.com/Pixerate/poetics/commit/e47a3d42e5dfc25a8e17e58735b10a528c62b509), [`4d52ae2`](https://github.com/Pixerate/poetics/commit/4d52ae2cf980b9e22ff2a02dbd2879b4c8aaa0dc), [`7253403`](https://github.com/Pixerate/poetics/commit/72534039979cba5cb462cf20511bdd12c3b01c02), [`b51bfcc`](https://github.com/Pixerate/poetics/commit/b51bfccffada77132919a630e5101da136c45459), [`25a0219`](https://github.com/Pixerate/poetics/commit/25a021942e58edb41a3569379b9f4277f8316962), [`4179058`](https://github.com/Pixerate/poetics/commit/41790589c7ba866ebec1c614447dbe207b28ca5f), [`75c7809`](https://github.com/Pixerate/poetics/commit/75c7809053251aca256a5233df8f549cfc2a6939), [`a5da380`](https://github.com/Pixerate/poetics/commit/a5da3800ac2ec1d5478f7cc690d413d3bd627622), [`9cda7f2`](https://github.com/Pixerate/poetics/commit/9cda7f2a092169e462564ccb3e79d821df58464e), [`9fa9bf4`](https://github.com/Pixerate/poetics/commit/9fa9bf41326306e2112c6cea7a373750799b24eb), [`590a911`](https://github.com/Pixerate/poetics/commit/590a911fc1fc56266de9bb833c064c11d32228f3), [`35a768d`](https://github.com/Pixerate/poetics/commit/35a768d4eb418e6efb3ae405abd0eed14521014c), [`f674b0b`](https://github.com/Pixerate/poetics/commit/f674b0ba69d37ef67f6fe168ccaac5835e8cf00c), [`2b00ca8`](https://github.com/Pixerate/poetics/commit/2b00ca80421daf47fb1ad3eeb94461bb547f3032), [`98015d7`](https://github.com/Pixerate/poetics/commit/98015d790d9f42371dc89d87652b1974236ebf4b), [`ef7b943`](https://github.com/Pixerate/poetics/commit/ef7b943d35665af1ec21b4bcc7e87b2636804c05), [`c1c0043`](https://github.com/Pixerate/poetics/commit/c1c0043bd0d0138fd0405e02146612ceed839381), [`4c5b49e`](https://github.com/Pixerate/poetics/commit/4c5b49ed6c0972695c06d07a51e19a218c2457e7), [`5fa1e89`](https://github.com/Pixerate/poetics/commit/5fa1e892c4b4f4e3a52f47770beedfae91c9b07a), [`2d9d2c2`](https://github.com/Pixerate/poetics/commit/2d9d2c2bb204000430a69194741c6837a2bc9d5d), [`4b15948`](https://github.com/Pixerate/poetics/commit/4b159485437b1bbe130d02692ec96b3e3d08e1b9), [`1159e9d`](https://github.com/Pixerate/poetics/commit/1159e9d60b3079056f190ed85e49a580ef46274e), [`52fdda8`](https://github.com/Pixerate/poetics/commit/52fdda88e21439e04970902aa5c9ed0e3976c11e), [`e238728`](https://github.com/Pixerate/poetics/commit/e23872825cff8ea5d63b7a3330f431a1800c5470), [`15dc817`](https://github.com/Pixerate/poetics/commit/15dc817e3a9864b2dfe2c9f51af222abd6426b27), [`faa7163`](https://github.com/Pixerate/poetics/commit/faa71633c0fb4338c059cfe9ec2c54f2af8ca6ba)]:
  - @poetics/adapter-typescript@0.1.0
  - @poetics/core@0.3.0
  - @poetics/store@0.3.0
  - @poetics/cli@0.2.0
  - @poetics/adapter-react@0.2.0

## 0.2.1

### Patch Changes

- [`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c) Thanks [@surrealroad](https://github.com/surrealroad)! - Published `exports` no longer include the `poetics-source` condition, which pointed at `src/index.ts`, a file the packages don't ship. Consumers running with `--conditions=poetics-source` now resolve to `dist/` instead of failing.
- Updated dependencies [[`b70f34f`](https://github.com/Pixerate/poetics/commit/b70f34fb688e8e71bbf63a375ab3aa0f2c2b692c)]:
  - @poetics/core@0.2.1
  - @poetics/store@0.2.1

## 0.2.0

### Minor Changes

- [`02d4607`](https://github.com/Pixerate/poetics/commit/02d460760e1a6f155fa030346f6a2f6a3c0e362a) Thanks [@surrealroad](https://github.com/surrealroad)! - Add notes: gotchas, workarounds and invariants as anchored records in `.poetics/notes/`. `@poetics/core` adds the `Note` types; `@poetics/store` validates notes, warns when an anchored unit has changed since a note was confirmed, and renders `GOTCHAS.md` with `renderGotchas`; `@poetics/mcp` defines the `poetics_notes` and `poetics_record_note` tools.

### Patch Changes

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
