# Testing

## Unit tests

Every change ships with unit tests. Vitest runs every `*.test.ts` under
`packages/*/src` and `scripts/`.

```bash
pnpm test
```

```bash
pnpm vitest run packages/store
```

Conventions:

- Tests sit next to the code: `foo.ts` and `foo.test.ts`.
- Test files import source with `.ts` extensions, and workspace packages
  resolve to source through the `poetics-source` condition, so no build is
  needed.
- Stubs get a test asserting they throw `NotImplementedError`. When you
  implement one, replace that assertion with real behaviour tests.
- File-system tests build throwaway repos in the OS temp folder (see
  `packages/store/src/test-helpers.ts`). Never write into the working tree.
- Prefer exact assertions (`toEqual`) over snapshots for structured output.
- Tests are linked from unit files (`tests` with `via: "static"`).
- When a test exists to catch a gotcha, point the note's `check` at it.

## Running the affected tests

While you work, run only the tests your change affects:

```bash
pnpm poetics test
```

It takes the tests linked to every unit in a file you changed and to everything
that depends on those units, plus the test files you changed. `--since <ref>`
compares with another ref, and `--list` shows the tests without running them.
It exits 1 when the tests fail.

It runs the whole suite, and says why, when it cannot tell what a change affects:
for example after a change to a fixture, a dependency or an exported constant
([ADR 0042](decisions/0042-which-tests-a-change-needs.md)).

**Still run `pnpm preflight` before you commit.** A test that uses your code but is
linked to no unit it reaches is missed.

A project names its command in `.poetics/config.json`. The test files are added as
its last arguments:

```json
"test": { "command": ["npx", "vitest", "run"], "ignore": ["**/*.md"] }
```

`ignore` lists files outside the code in scope that affect no test; it is Markdown by
default. Add `"--reporter=default", "--reporter=@poetics/testlink"` to the command to
record each run as evidence.

### Swift and Rust tests

`swift test` and `cargo test` take no file names, so give the adapter a command of its own
([ADR 0054](decisions/0054-an-adapter-can-name-its-test-command.md)):

```json
"adapters": [
  "typescript",
  { "name": "swift", "command": ["poetics-swift"], "include": ["**/*.swift"], "test": { "command": ["swift", "test"] } }
]
```

For Rust it is `["cargo", "test", "--workspace"]`.

It runs every test of the language when a change needs any of them, and not when the
change is only to another language's code. A file that no adapter reads, such as
`package.json`, may matter to each, so all run. For an app without a
`Package.swift`, use the `xcodebuild test` command you already run.

## Checking a push

A pre-push hook runs `poetics verify` and the affected tests before anything leaves
your machine:

```bash
npx poetics hook install --write
```

It compares your commit with the remote's default branch, and stops the push when the
change is not recorded or a test fails. Tests already known to pass on exactly these
files are not run again. To skip it once, use `git push --no-verify`.

- **If you have a pre-push hook already,** or a hook manager such as Husky, nothing is
  written. Add the line it prints to your own hook. A manager must pass on standard
  input (in Lefthook, `use_stdin: true`).
- **Only the checked-out commit is checked,** using the files in your working tree. It
  says so when you push another branch or have uncommitted files.
- **It cannot add recorded runs to the push.** It says when some are not committed, and
  stops the push if `policy.requireEvidence` is set.

In this repository, where the CLI runs from source, write the hook yourself. Put this in
`.git/hooks/pre-push` and make it executable:

```sh
#!/bin/sh
exec pnpm --silent poetics hook pre-push "$@"
```

See [ADR 0044](decisions/0044-what-the-pre-push-hook-checks.md).

## Recording evidence

`@poetics/testlink` is a Vitest reporter that records a run as
[evidence](data-model.md#evidence): which tests passed or failed, against which
code. Install it beside the CLI:

```bash
npm install --save-dev @poetics/cli @poetics/testlink
```

Then add it to the run you want recorded:

```bash
vitest run --reporter=default --reporter=@poetics/testlink
```

In this repository, `pnpm test:evidence` runs it from source, and takes the same
arguments as `pnpm test`:

```bash
POETICS_AGENT=claude-code pnpm test:evidence packages/store
```

- **Run `poetics index --write` first** if you added exports or tests: only units
  linked to a test that ran are recorded.
- **Say who ran it.** `POETICS_AGENT` and `POETICS_MODEL` attribute the run to an
  agent; without them it is recorded as a person's. In a Vitest config, the
  reporter also takes `agent`, `model`, `root` and `lockfile` options.
- **It records failures too**, a file that does not load included. A test that
  passed only on a retry is recorded as failed and as passed.
- **It says why when it records nothing:** the code, a test file or the lockfile
  changed during the run; the run was interrupted or had unhandled errors; or no
  unit is linked to a test that ran. Watch mode is never recorded. The run's own
  exit code never changes.

`poetics verify` accepts a fresh pass in place of a changed test, and reports a
recorded failure ([Evidence](checks-and-coverage.md#evidence)). This repository
does not require evidence, so a pull request does not need any.

### Re-checking evidence in CI

A recorded run is a claim, so CI should not take it on trust. `poetics evidence
recheck` works out which tests a change needs, as `poetics test` does, then:

- runs every one that no recorded run shows passing on exactly these files;
- runs a random quarter of the others again, and at least one;
- fails if a test fails, or if any recorded pass does not hold.

```bash
npx poetics evidence recheck --since origin/main
```

In GitHub Actions, check out with `fetch-depth: 0`, so that the base branch is there
to compare with. `--list` shows the plan without running or choosing anything.

- **The test command must include the reporter,** so that results can be compared:
  `"test": { "command": ["npx", "vitest", "run", "--reporter=default", "--reporter=@poetics/testlink"] }`.
- **Record as the last step before you push.** Any later edit, to private code or a
  fixture too, means the tests run again. So does a base branch that has moved, as
  GitHub tests the merge.
- **Choose how much to run again** in `.poetics/config.json`. `always` names code or
  test files whose tests always run:

  ```json
  "policy": { "recheck": { "sample": 0.5, "always": ["src/auth/**"] } }
  ```

- **Keep a full run somewhere,** such as on the main branch. A false record can escape
  the sample, and a test linked to no unit the change reaches is missed
  ([ADR 0043](decisions/0043-what-ci-re-checks.md)).

This repository runs its whole suite in CI instead.

### Clearing out old evidence

A recorded run is out of date once every unit it covers, every test file in it or
the lockfile has changed. `poetics verify` warns about each one. To delete them all:

```bash
pnpm poetics evidence prune --write
```

Without `--write` it only lists them. It keeps a run that still covers any current
code, and leaves files that are not valid evidence for `poetics verify` to report.
After you move or delete code, run `poetics index --write` first: until then a run of
that code only looks out of date, so `prune` refuses to delete anything.

## Type checks

```bash
pnpm typecheck
```

```bash
pnpm check
```

`pnpm check` runs `sv check` on the Svelte fixture and `tsc` on the React
fixture.

## Browser checks

Test in a browser whenever a change is big or touches anything rendered: the
fixture apps, and later the Storybook addon and editor panels. Unit tests
do not catch a component that compiles but renders wrong.

```bash
pnpm site:dev
```

```bash
pnpm --filter @poetics-fixtures/svelte-app dev
```

Open the printed URL, exercise what you changed, and check the console for
errors. Agents with a browser tool (for example the Claude desktop app's browser
pane, or Playwright) should do the same and report what they saw.

## Evals

`evals/tasks/` holds benchmark tasks; `evals/fixtures/` the apps they run
against. The harness is planned for phase 1. Until then, keep task files and
fixtures in sync when you change either.
