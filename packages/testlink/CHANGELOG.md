# @poetics/testlink

## 0.1.0

### Minor Changes

- [#178](https://github.com/Pixerate/poetics/pull/178) [`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd) Thanks [@surrealroad](https://github.com/surrealroad)! - Add `@poetics/testlink`, a Vitest reporter that records each run as evidence in `.poetics/evidence/` (ADR 0040), and `createEvidence` in `@poetics/store`, which writes it. `codeView` moves from `@poetics/mcp` to `@poetics/cli`, which exports it with `closureHashesOf`.

### Patch Changes

- Updated dependencies [[`95a71f7`](https://github.com/Pixerate/poetics/commit/95a71f7240460c3b65ad90d3a2fda8f1676eaadd)]:
  - @poetics/store@0.13.0
  - @poetics/cli@0.23.0
