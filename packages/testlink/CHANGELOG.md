# @poetics/testlink

## 0.2.19

### Patch Changes

- Updated dependencies [[`85d6dbb`](https://github.com/Pixerate/poetics/commit/85d6dbbcce580f06311fbaf36abbc1fbb90863ed)]:
  - @poetics/core@0.18.0
  - @poetics/store@0.18.2
  - @poetics/cli@0.40.0

## 0.2.18

### Patch Changes

- Updated dependencies [[`e58c1a0`](https://github.com/Pixerate/poetics/commit/e58c1a06a015043ce2560e920a7d36c3076a9792)]:
  - @poetics/cli@0.39.0

## 0.2.17

### Patch Changes

- Updated dependencies [[`9a68302`](https://github.com/Pixerate/poetics/commit/9a68302450cf98d2df7577214b1a266fa0d48a85)]:
  - @poetics/core@0.17.2
  - @poetics/cli@0.38.2
  - @poetics/store@0.18.1

## 0.2.16

### Patch Changes

- Updated dependencies [[`c616ed3`](https://github.com/Pixerate/poetics/commit/c616ed3ac29c130b2c6de8d27559ceab90d6021a)]:
  - @poetics/cli@0.38.1

## 0.2.15

### Patch Changes

- Updated dependencies [[`6272710`](https://github.com/Pixerate/poetics/commit/6272710d750d1d35cff0e6e2caa57ff18bab318f)]:
  - @poetics/store@0.18.0
  - @poetics/cli@0.38.0

## 0.2.14

### Patch Changes

- Updated dependencies [[`ca59e0b`](https://github.com/Pixerate/poetics/commit/ca59e0b35a3d82ccbb65c1510ba23cc17a103445)]:
  - @poetics/cli@0.37.0

## 0.2.13

### Patch Changes

- Updated dependencies [[`941d5fc`](https://github.com/Pixerate/poetics/commit/941d5fc82c324e59393b2274f37214843faa358d)]:
  - @poetics/cli@0.36.1

## 0.2.12

### Patch Changes

- Updated dependencies [[`bc83b48`](https://github.com/Pixerate/poetics/commit/bc83b4873f49f4609498f7194e2840beffffffd5)]:
  - @poetics/cli@0.36.0

## 0.2.11

### Patch Changes

- Updated dependencies [[`aa78a35`](https://github.com/Pixerate/poetics/commit/aa78a35331c819555428465543b85802a8759c4c)]:
  - @poetics/cli@0.35.1

## 0.2.10

### Patch Changes

- Updated dependencies [[`a14d2c0`](https://github.com/Pixerate/poetics/commit/a14d2c00aa95fdb791d2b65538b9ce3fb3f02b39)]:
  - @poetics/cli@0.35.0

## 0.2.9

### Patch Changes

- Updated dependencies [[`ef7e4dd`](https://github.com/Pixerate/poetics/commit/ef7e4dd9746cd69f357e6f1f256b6345c2ddb11c)]:
  - @poetics/cli@0.34.1

## 0.2.8

### Patch Changes

- Updated dependencies [[`b17763e`](https://github.com/Pixerate/poetics/commit/b17763e8cbd80f1730aec9217f599a99d223cf37)]:
  - @poetics/cli@0.34.0

## 0.2.7

### Patch Changes

- Updated dependencies [[`bae1d8a`](https://github.com/Pixerate/poetics/commit/bae1d8a0b6dc0da209eac29732d8513270e4f02c)]:
  - @poetics/cli@0.33.0

## 0.2.6

### Patch Changes

- Updated dependencies [[`758414f`](https://github.com/Pixerate/poetics/commit/758414f5a93ed788ba8f27504a0df72cf167dda8)]:
  - @poetics/cli@0.32.0

## 0.2.5

### Patch Changes

- Updated dependencies [[`7b2af82`](https://github.com/Pixerate/poetics/commit/7b2af82d58f037fee0f2219314f80d944375380a)]:
  - @poetics/store@0.17.0
  - @poetics/cli@0.31.1

## 0.2.4

### Patch Changes

- Updated dependencies [[`5405f8b`](https://github.com/Pixerate/poetics/commit/5405f8b73cb2142014fca162e45df21506916e15)]:
  - @poetics/cli@0.31.0

## 0.2.3

### Patch Changes

- Updated dependencies [[`018d7e0`](https://github.com/Pixerate/poetics/commit/018d7e02bee21b73eb09b900094916a6ecbb4b44)]:
  - @poetics/core@0.17.1
  - @poetics/cli@0.30.1
  - @poetics/store@0.16.1

## 0.2.2

### Patch Changes

- [#187](https://github.com/Pixerate/poetics/pull/187) [`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb) Thanks [@surrealroad](https://github.com/surrealroad)! - A recorded test run no longer verifies a unit after an edit to private code in its file, or to an exported constant or class it can import (ADR 0045). Runs recorded by an earlier version look stale: record them again, or delete them with `poetics evidence prune --write`. The TypeScript indexer's result now includes what each file imports.
- Updated dependencies [[`7b3f113`](https://github.com/Pixerate/poetics/commit/7b3f1135416c8992d1bfc45b0dde3ee7f55bb4eb)]:
  - @poetics/cli@0.30.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`4bf7ac3`](https://github.com/Pixerate/poetics/commit/4bf7ac3b0bd1d37d95b5596b6811827d04fe30f9)]:
  - @poetics/cli@0.29.0

## 0.2.0

### Minor Changes

- [#184](https://github.com/Pixerate/poetics/pull/184) [`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `poetics evidence recheck` for CI (ADR 0043). It runs the tests a change needs that no recorded run shows passing on exactly the same files, runs a random sample of the others again, and fails if any result is not as recorded. `policy.recheck` sets the sample and the paths that always run. Evidence gains an optional `tree`, one hash of every file that may affect a test, and the Vitest reporter writes to `POETICS_EVIDENCE_DIR` when it is set.

### Patch Changes

- Updated dependencies [[`ad1c616`](https://github.com/Pixerate/poetics/commit/ad1c616749d108cbc034a04b53e25dbaec5bf945)]:
  - @poetics/cli@0.28.0
  - @poetics/core@0.17.0
  - @poetics/store@0.16.0

## 0.1.4

### Patch Changes

- Updated dependencies [[`8214b96`](https://github.com/Pixerate/poetics/commit/8214b9605e82858d94aecd99a42d9b83b2e28eb1)]:
  - @poetics/cli@0.27.0
  - @poetics/store@0.15.1

## 0.1.3

### Patch Changes

- Updated dependencies [[`b1fce35`](https://github.com/Pixerate/poetics/commit/b1fce35c1f9cfd1e46a12c1580f5cff3be1eb66b)]:
  - @poetics/cli@0.26.0
  - @poetics/store@0.15.0

## 0.1.2

### Patch Changes

- Updated dependencies [[`68e11f5`](https://github.com/Pixerate/poetics/commit/68e11f50735d0597d9e979e141db2f870d97a049)]:
  - @poetics/cli@0.25.0

## 0.1.1

### Patch Changes

- [#179](https://github.com/Pixerate/poetics/pull/179) [`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6) Thanks [@surrealroad](https://github.com/surrealroad)! - `poetics verify` reads recorded test runs (ADR 0040, ADR 0041). A fresh passing run clears `unverified` without a changed test, a recorded failure is reported even when a test changed, and evidence that matches no current code is reported as `stale-evidence`. The new `policy.requireEvidence` setting makes `unverified` an error that only a recorded pass clears. `@poetics/testlink` now records a file that did not load against units linked to a test in it by name.
- Updated dependencies [[`ffb83c1`](https://github.com/Pixerate/poetics/commit/ffb83c146c46751d9deca1062802269cc75c89e6)]:
  - @poetics/cli@0.24.0
  - @poetics/store@0.14.0

## 0.1.0

### Minor Changes

- [#178](https://github.com/Pixerate/poetics/pull/178) [`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.

### Patch Changes

- Updated dependencies [[`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd)]:
  - @poetics/store@0.13.0
  - @poetics/cli@0.23.0
