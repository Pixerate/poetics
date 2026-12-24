# GOTCHAS

<!-- Generated from .poetics/notes/ by `pnpm gotchas`. Do not edit by hand: add or change a note file instead (see the poetics-gotcha skill). -->

Problems that cost someone time, and how to get past them. Each entry is a note in `.poetics/notes/`, anchored to the code, files, dependencies or commands it is about.

## Tooling

### `pnpm ci` wipes `node_modules` instead of running checks

- **Symptom:** `Removing node_modules`
- **Cause:** `ci` is a built-in pnpm command (clean install), so it shadows a package script of the same name.
- **Fix:** Run `pnpm preflight` for the full local check. Never add a script named `ci`.
- **Applies to:** `pnpm ci`, `pnpm@>=10`, `package.json`
- **Caught by:** test `scripts/scripts.test.ts` (has no script named ci, which pnpm would shadow with its clean-install command)
- **Note:** `01M5YKKDB5X1GJ71RSBE5ZD7C9`

### TypeScript is pinned to 6, not 7

*Workaround.*

- **Cause:** TypeScript 7 (the native port) does not export the classic `typescript` JS API. `svelte-check` requires `^5 || ^6`, and ts-morph and `svelte2tsx` need the classic API.
- **Fix:** Stay on `^6`. Dependabot ignores TypeScript major updates; revisit when the Svelte tooling supports 7.
- **Applies to:** `typescript@^6`, `svelte-check@^4`, `.github/dependabot.yml`, `package.json`
- **Caught by:** config `.github/dependabot.yml`
- **See:** [docs/decisions/0003-typescript-compiler-api.md](docs/decisions/0003-typescript-compiler-api.md)
- **Note:** `01M5YKKDB6HEDGYN42QZJTVZR8`

### `sv check` downloads pnpm the first time

- **Symptom:** `Corepack is about to download`
- **Cause:** `sv check` runs `svelte-check` through the detected package manager via Corepack.
- **Fix:** Harmless. Run `corepack enable` once so the pinned pnpm is cached.
- **Applies to:** `pnpm check`, `sv check`, `evals/fixtures/svelte-app/package.json`
- **Note:** `01M5YKKDB7ZEAE3KHNYQYCNDRZ`

### `@types/node` must stay on the Node runtime's major

*Invariant.*

- **Cause:** Dependabot proposes major updates to `@types/node` (it bumped 24 to 26). Types from a newer major let code type-check against Node APIs that do not exist on the Node 24 runtime the repo targets.
- **Fix:** Keep `@types/node` on the same major as `engines.node` and `.nvmrc`. Dependabot ignores its major updates; bump all three together when moving to a new Node major.
- **Applies to:** `@types/node@^24`, `node@>=24.15`, `package.json`, `.nvmrc`, `.github/dependabot.yml`
- **Caught by:** test `scripts/scripts.test.ts` (keeps @types/node on the same major as engines and .nvmrc)
- **See:** [github-pr #2](https://github.com/Pixerate/poetics/pull/2)
- **Note:** `01M5YNW98CNNKNCWQQT77SECD3`

### Tests that commit in temporary git repos must disable signing

*Invariant.*

- **Symptom:** `error: 1Password: failed to fill whole buffer`; `fatal: failed to write commit object`
- **Cause:** Git inherits the user's global config, including `commit.gpgsign` and an SSH signer such as 1Password. A test that runs `git commit` in a temp repo would prompt the signer, or fail when it is locked or absent (as in CI).
- **Fix:** Commit through `runGit` in `packages/cli/src/test-helpers.ts` or `packages/store/src/test-helpers.ts`, which pass `-c commit.gpgsign=false` and a test identity on every call. A test file outside both passes the same flags itself.
- **Applies to:** `git commit`, `packages/cli/src/test-helpers.ts`, `packages/store/src/test-helpers.ts`, `packages/cli/src/run.test.ts`
- **Caught by:** config `packages/cli/src/test-helpers.ts`
- **See:** [docs/decisions/0007-change-check-and-coverage.md](docs/decisions/0007-change-check-and-coverage.md)
- **Note:** `01M5Z1HP0KRF5JE401H3B81EGN`

### Tests that run git or the indexer time out under the full suite

- **Symptom:** `Error: Test timed out in 5000ms.`
- **Cause:** Tests that build a git workspace, run the indexer or compile through a TypeScript program take a few seconds alone. When pnpm test runs every file in parallel, or the machine is busy with other work, they can pass Vitest's 5s default, so preflight fails at random while the test passes when run by itself.
- **Fix:** Give such a test, or its whole describe block, its own timeout, as scripts/lib/gate.test.ts does with GATE_TIMEOUT_MS on it() and the other listed test files do with { timeout: ... } on describe(), rather than raising the global testTimeout for fast tests too. When a new test file builds a repository or indexes one, give it the same timeout from the start.
- **Applies to:** `pnpm test`, `pnpm preflight`, `vitest@^5`, `scripts/lib/gate.test.ts`, `packages/cli/src/backfill.test.ts`, `scripts/lib/backfill-eval.test.ts`, `packages/cli/src/indexing.test.ts`, `packages/cli/src/init.test.ts`, `packages/mcp/src/write-tools.test.ts`, `packages/adapter-svelte/src/index.test.ts`, `scripts/lib/lone-scan.test.ts`, `runGate`
- **Caught by:** test `scripts/lib/gate.test.ts` (applies every refactor and keeps every uid on code with room to match)
- **Note:** `01M6JZZ0WZKRDBQHG52NHE3XVY`

### The gate fails deleting its workspace when git's auto gc runs in the background

- **Symptom:** `[Error: ENOTEMPTY: directory not empty, rmdir '/var/folders/z7/xw5vybm12n7_kshf2wxdw27h0000gn/T/poetics-gate-shadcn-svelte-bcAWUm/.git/objects/pack']`
- **Cause:** runGate commits a few dozen times in a throwaway repository of thousands of files, which passes git's gc.auto threshold. git then packs in a background process, which can still be writing .git/objects/pack while runGate's finally block deletes the workspace. The rm fails, the error replaces any result, and pnpm gate stops at that corpus without writing results.md.
- **Fix:** prepareWorkspace sets gc.auto to 0 in the workspace. If you create other throwaway repositories that commit often and delete them at once, do the same. pnpm gate's exit code is the only sign that it stopped: a `; echo` after it hides it, and the old results files stay as they were.
- **Applies to:** `pnpm gate`, `scripts/lib/gate.ts`, `scripts/gate.ts`
- **Caught by:** test `scripts/lib/gate.test.ts` (copies only the files in scope into a fresh git repository with a matching config)
- **Note:** `01M876EEWAH4ZX9BMCWSJNR3Q8`

### A copied fixture's node_modules cannot find its packages, and an offline install cannot resolve them

- **Symptom:** `Error: Cannot find module '<copy's parent>/node_modules/.pnpm/svelte-check@…/node_modules/svelte-check/bin/svelte-check'`; `ERR_PNPM_NO_MATCHING_VERSION`; `ERR_PNPM_NO_OFFLINE_META`
- **Cause:** A fixture is a workspace package, so its node_modules holds relative links into the repository's node_modules/.pnpm. Copied elsewhere, the links resolve to nothing; copied with links followed, each package loses its own dependencies, which pnpm keeps beside it in .pnpm. A fresh `pnpm install --offline` outside the repository resolves versions from pnpm's cached metadata, which can be older than the lockfile, and fails.
- **Fix:** Use `pnpm --filter <package> deploy --prefer-offline <dir>`: it installs from the repository's lockfile into a node_modules of the target's own, reusing pnpm's store, in about a second. Then copy the deployed folder with its links kept as they are (`cp` with `verbatimSymlinks`); they are relative to it. stageFixture and deployTools in the eval harness do this.
- **Applies to:** `pnpm eval:tasks`, `pnpm deploy`, `scripts/lib/agent-eval.ts`, `evals/fixtures`
- **Caught by:** test `scripts/lib/agent-eval.test.ts` (runs a task with nothing in the workspace or on PATH leading into the checkout)
- **Note:** `01M8RD8Y90T3HN8NA0TH6PD62B`

### A deployed package's lockfile changes the first time any pnpm command runs in it

- **Symptom:** ` M pnpm-lock.yaml`
- **Cause:** pnpm 12 records its own version in the lockfile (a document listing packageManagerDependencies and the @pnpm/exe builds). `pnpm deploy` writes a lockfile without it, so the first pnpm command run in the deployed folder, even `pnpm --version`, rewrites the lockfile to add it.
- **Fix:** Run `pnpm --version` in the folder right after deploying it, before it is committed or copied. stageFixture in the eval harness does this, so an eval agent's `pnpm check` leaves the lockfile alone.
- **Applies to:** `pnpm deploy`, `pnpm eval:tasks`, `scripts/lib/agent-eval.ts`, `stageFixture`
- **Caught by:** test `scripts/lib/agent-eval.test.ts` (runs a task with nothing in the workspace or on PATH leading into the checkout)
- **Note:** `01M90AZF7W52H24CKFMBAZS415`

## Node, type stripping and modules

### Workspace imports resolve to `dist/` and fail before a build

- **Symptom:** `ERR_MODULE_NOT_FOUND`
- **Cause:** The `poetics-source` export condition was not passed, so Node used the `default` (built) entry.
- **Fix:** Run scripts with `node --conditions=poetics-source` (the `pnpm` scripts already do). Vitest and `tsc` set the condition in their configs.
- **Applies to:** `vitest.config.ts`, `tsconfig.base.json`, `package.json`
- **Caught by:** test `scripts/scripts.test.ts` (runs directly under Node with type stripping)
- **See:** [docs/decisions/0005-node-24-type-stripping.md](docs/decisions/0005-node-24-type-stripping.md)
- **Note:** `01M5YKKDB87N2DH9HD07X9D0ZF`

### Type stripping rejects some TypeScript syntax

- **Symptom:** `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`
- **Cause:** Node only strips types; it does not transform `enum`, `namespace` or constructor parameter properties.
- **Fix:** Use union types and `as const` objects instead of `enum`, and assign fields explicitly in constructors. `erasableSyntaxOnly` makes `tsc` reject them early.
- **Applies to:** `tsconfig.base.json`
- **Caught by:** config `tsconfig.base.json`
- **See:** [docs/decisions/0005-node-24-type-stripping.md](docs/decisions/0005-node-24-type-stripping.md)
- **Note:** `01M5YKKDB9E5CAKYK9Z1WP5W4S`

### Relative imports need `.ts` extensions

- **Symptom:** `ERR_MODULE_NOT_FOUND`
- **Cause:** Node's ESM resolver does not guess extensions.
- **Fix:** Import `./foo.ts`. `rewriteRelativeImportExtensions` turns it into `./foo.js` in `dist/`.
- **Applies to:** `tsconfig.base.json`
- **Caught by:** config `tsconfig.base.json`
- **Note:** `01M5YKKDBA6EPBM57MVPV5P99G`

### `import.meta.main` needs Node 24.2+

- **Cause:** `import.meta.main` arrived in Node 24.2 (stability 1.0).
- **Fix:** Use Node ≥ 24.15 (`engines` enforces it). Keep script logic in an exported function so tests import it without side effects.
- **Applies to:** `node@>=24.2`, `scripts`
- **Caught by:** config `package.json`
- **Note:** `01M5YKKDBBB0T8MJ5ZCSH55CZ8`

## JSON Schemas

### Ajv strict mode rejects `required` inside `if`/`then`, `not` and `oneOf`

- **Symptom:** `strict mode: required property "resolvedBy" is not defined`; `strict mode: required property "interfaceHash" is not defined at "https://poetics.dev/schemas/unit.schema.json#/then/not/anyOf/0" (strictRequired)`; `strict mode: required property "units" is not defined at "https://poetics.dev/schemas/adapter-response.schema.json#/properties/files/items/oneOf/0" (strictRequired)`
- **Cause:** Ajv's `strictRequired` wants every required property declared in the same schema object, and a `then` branch, a `oneOf` branch, or a `not`/`anyOf` inside one, is its own object.
- **Fix:** Declare the property in the branch too: `"then": { "properties": { "resolvedBy": true }, "required": ["resolvedBy"] }`. To forbid a property in a branch, set it to `false` under `properties` (`"interfaceHash": false`) instead of `not: { required }`. For alternatives (`oneOf`), write each branch as a full object with its own `properties`, `required` and `additionalProperties`, as `files` items in `adapter-response.schema.json` do.
- **Applies to:** `schemas/note.schema.json`, `schemas/unit.schema.json`, `schemas/adapter-response.schema.json`, `createValidator`
- **Caught by:** test `packages/store/src/schemas.test.ts`
- **Note:** `01M5YKKDBCJNDPDPD4PHF1QCRW`

### The bundled-schemas test fails after pulling a schema change, until the packages are rebuilt

- **Symptom:** `FAIL  packages/store/src/schemas.test.ts > bundled schemas > are found beside the package, or in the repository when run from source, and match the repository's`; `AssertionError: expected '{\n  "$schema": "https://json-schema.…' to be '{\n  "$schema": "https://json-schema.…' // Object.is equality`
- **Cause:** packages/store/schemas/ is a gitignored copy of schemas/ that the build makes, and bundledSchemaDir prefers it to the repository's schemas/ even when run from source. After a pull that changes a schema, the copy is stale until something builds. pnpm preflight builds last, so its tests compare against the old copy; a test that builds the packages may refresh it during the same run, so a second run passes.
- **Fix:** Run pnpm build after pulling a schema change, then rerun the tests. The test's failure message now says so.
- **Applies to:** `pnpm preflight`, `pnpm test`, `packages/store/schemas`, `packages/store/src/schemas.test.ts`, `bundledSchemaDir`
- **Caught by:** test `packages/store/src/schemas.test.ts` (are found beside the package, or in the repository when run from source, and match the repository's)
- **Note:** `01M91F7EG4C9JCMFEVNERD5TT6`

## SQLite index

### Keep all `node:sqlite` access in `index-db.ts`

*Invariant.*

- **Cause:** `node:sqlite` became a release candidate (stability 1.2) in Node 24.15; before that it was experimental, and its API may still change.
- **Fix:** Only `packages/store/src/index-db.ts` imports `node:sqlite`, so an API change touches one file. The index is disposable: `pnpm reindex --fresh` fixes a broken one.
- **Applies to:** `node@>=24.15`, `packages/store/src/index-db.ts`, `openIndex`
- **See:** [docs/decisions/0005-node-24-type-stripping.md](docs/decisions/0005-node-24-type-stripping.md)
- **Note:** `01M5YKKDBDDA41D5W3J7NVVBR8`

### The index looks stale or wrong

- **Cause:** The index is only updated by `rebuildIndex` (`pnpm reindex`).
- **Fix:** `pnpm reindex`. If in doubt, `pnpm reindex --fresh`; it is always safe to delete `.poetics/cache/`.
- **Applies to:** `pnpm reindex`, `rebuildIndex`
- **See:** [docs/decisions/0002-hybrid-json-sqlite-store.md](docs/decisions/0002-hybrid-json-sqlite-store.md)
- **Note:** `01M5YKKDBE3TEHAAXA6W2YHQ8C`

## Store

### `validate` says a version has git: hashes but is not marked provisional

- **Symptom:** `has git: hashes but is not marked provisional`
- **Cause:** Hand-written versions use `git:` hashes, which must carry `"provisional": true`.
- **Fix:** Add `"provisional": true` to that version.
- **Applies to:** `pnpm validate`, `checkStore`
- **Caught by:** validator `has git: hashes but is not marked provisional`
- **See:** [docs/decisions/0004-provisional-hashes.md](docs/decisions/0004-provisional-hashes.md)
- **Note:** `01M5YKKDBFX6D69ZPHJDYC70BZ`

## Releases

### changeset version fails in the release workflow without GITHUB_TOKEN

- **Symptom:** `Error: Please create a GitHub personal access token at https://github.com/settings/tokens/new?scopes=read:user,repo:status&description=changesets-`; `The following error was encountered while generating changelog entries`
- **Cause:** `.changeset/config.json` uses `@changesets/changelog-github`, which reads `GITHUB_TOKEN` from the environment to look up each changeset's commit, PR and author. `changesets/action` sets it; a plain `run: pnpm version-packages` step does not. Release runs with no changesets skip that step, so they stay green and hide the failure until changesets are pending.
- **Fix:** Give the version step `env: GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`. Any step that runs `changeset version` with the GitHub changelog needs it.
- **Applies to:** `pnpm version-packages`, `@changesets/changelog-github@^1 || ^2`, `.github/workflows/release.yml`, `.changeset/config.json`
- **Caught by:** test `scripts/workflows.test.ts` (gives the version step a GitHub token when changelogs come from GitHub)
- **Note:** `01M72QD9DM6TY47V9QTR9BZ0KH`

### Publishing a package by hand fails on provenance, or ships workspace:* dependencies

- **Symptom:** `npm error code EUSAGE`; `npm error Automatic provenance generation not supported for provider: null`; `ERR_PNPM_FAILED_TO_PUBLISH: Failed to publish package @poetics/adapter-typescript@0.1.0 (status 404 Not Found)`
- **Cause:** npm trusted publishing only works for a package that already exists, so a new package's first release from CI fails with 404 and has to be published by hand. Locally, each package's publishConfig sets provenance, which only CI can generate, and npm publish in a package folder uploads workspace:* dependency ranges as written.
- **Fix:** Publish the first release with pnpm pack, then npm publish of the tarball with --access public --provenance=false, after its dependencies are on npm. Then run the Release workflow by hand to publish the packages that depend on it. See docs/ci-and-releases.md, Publishing a package by hand.
- **Applies to:** `npm publish`, `pnpm pack`, `pnpm release`, `.github/workflows/release.yml`, `docs/ci-and-releases.md`
- **See:** [docs/ci-and-releases.md](docs/ci-and-releases.md)
- **Note:** `01M72W38R4BRXF56EF7CYAYMVC`

## Resolved and superseded

| Note | Status |
| --- | --- |
| Provisional hashes change when code is reformatted (`01M5YKKDBGV4R0MAVRD0TWAXVZ`) | Resolved by github-issue `#21` |
| Nothing is published to npm (`01M5YKKDBHB74W1K94RSHWGRXK`) | Resolved by [docs/ci-and-releases.md](docs/ci-and-releases.md) |
