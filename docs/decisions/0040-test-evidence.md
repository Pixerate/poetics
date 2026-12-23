# 0040. Test results are recorded as evidence, against the code and closure they ran on

- Status: Accepted (2026-12-23)
- Date: 2026-12-17

## Context

The plan promises that a unit is **unverified** when it gets a `behaviour`
or `interface` version and "none of its linked tests changed or ran green
against it", and that the pull request report lists "units changed without
passing linked tests". Each test link has a `verifiedAgainst` hash for this.
Nothing writes it today. `poetics verify` can only check that a linked test
file *changed*, not that any test *passed*, and `poetics_unit` can only say
whether the field matches, which it never does.

So whether a change works is still answered only by CI rerunning the whole
suite on a clean machine. For developers who work only through coding
agents, that leaves two problems:

- **Agents already run the tests,** often several times a task, but nothing
  keeps the result. CI then runs them all again, and a reviewer has only the
  agent's word for what passed.
- **Branch CI checks the branch, not the merge.** A change on `main` to
  something a unit depends on can break it after its tests passed, and
  nothing records that the pass no longer applies.

Poetics already has what is needed to fix both: links from tests to units,
content hashes for each unit, and closure hashes that change when anything
a unit depends on changes (`@poetics/core`'s graph computes them, the plan's
"Composition and version propagation"). What is missing is a record of
which tests passed against which code.

Options considered for where results live:

- **`verifiedAgainst` on each test link, in the unit file.** It holds one
  hash and no outcome, runner or environment. Every test run would rewrite
  unit files, which are append-only history, and two branches that run the
  same test would conflict.
- **A local cache (`.poetics/cache/`).** It costs nothing, but nobody else
  sees it: not CI, not a reviewer, not the next agent.
- **Git notes on commits.** They are not pushed or fetched by default, and
  they attach to commits, while a result is about code content, which
  survives rebases and merges that change the commit.
- **Tracked evidence files, one per test run.** They are visible to everyone
  who has the repository. Each run has its own file, so two branches never
  conflict. Results are keyed by content, so they survive rebases.

## Decision

**A test run that Poetics records writes one evidence file,**
`.poetics/evidence/<ulid>.json`, validated by `schemas/evidence.schema.json`.
It holds:

- the run's actor, as a version records it (an agent's is unreviewed);
- the runner and its version, the runtime version, and the hash of the
  lockfile;
- for each test that ran: its file, its name, the hash of the test file, and
  its outcome (`passed`, `failed` or `skipped`);
- for each unit linked to those tests: its uid, and its content and closure
  hashes at the time of the run.

Failures are recorded as well as passes, so a test that fails and then
passes against the same code shows up as flaky.

**Evidence is not history.** A version says why code changed, and is never
deleted. Evidence says that some code passed some tests, and anyone can
reproduce it by running them again. So evidence files may be deleted, and
`poetics verify` reports evidence that matches no current code as stale
rather than as an error. This is the only part of `.poetics/` that may be
deleted. `poetics verify` still forbids deleting units and rewriting
versions.

**A unit is verified while it has fresh passing evidence.** That means a
passing result, from a test linked to the unit, recorded against the unit's
current closure hash, with the test file's current hash and the current
lockfile hash. A change anywhere in the unit's closure makes the evidence
stale, including one that came in through a merge. So does a change to the
test or to the dependencies.

**`poetics verify` uses evidence when it exists.** For a `behaviour` or
`interface` change, the `unverified` warning now asks for fresh passing
evidence, or failing that, a changed linked test, as today. A new policy
setting, `policy.requireEvidence`, turns the warning into an error. It is
for repositories that rely on recorded runs in place of a full CI run. The
default stays a warning.

**Results come from the project's own test runner,** through a reporter that
the planned `@poetics/testlink` package provides, Vitest first. The runner
command is read from the config, so Poetics does not choose a runner or any
other tool. Poetics records and checks results; it never decides how tests
are run.

**`verifiedAgainst` is no longer used.** It stays in the schema so that
existing files remain valid. `poetics_unit` and the context pack derive
`verified` from evidence.

## Consequences

- Agents can prove their work: the run they already do becomes a record that
  a reviewer, CI or the next agent can check without rerunning it.
- CI can become a re-check. It confirms that every changed unit has fresh
  evidence, then reruns a sample of it, or all of it for paths a policy marks
  as sensitive, and fails if any result differs. The sample should be chosen
  from something the agent cannot predict before pushing, such as the CI
  run's own randomness. CI then becomes much cheaper, but it stays
  independent of the agent.
- **Evidence is a claim, not a proof.** An agent, careless or prompt-injected,
  can write a passing result it never ran. Evidence is attributed to whoever
  wrote it, and unreviewed when an agent wrote it. Only a re-run that the
  agent does not control catches a false record, so repositories that drop
  CI entirely give up that check. The docs must say so.
- Tests no unit owns, such as end-to-end tests, count only through explicit
  links. Typecheck, lint and build are out of scope: Poetics does not run or
  record project-wide checks.
- Evidence adds files to the repository. They should be marked as generated
  in `.gitattributes` so that diffs and reviews skip them. A
  `poetics evidence prune` command deletes stale files.
- Follow-ups, each in its own change:
  - the evidence schema, its type in `@poetics/core`, its store check and
    index table (`INDEX_SCHEMA_VERSION`), and `docs/data-model.md`;
  - the Vitest reporter in `@poetics/testlink`, and the config fields for
    the runner command and `policy.requireEvidence`;
  - closure hashes in `poetics verify`, which today reads only changed
    files;
  - `poetics test`, which runs the tests linked to the units a change
    reaches, and the whole suite when those units have unresolved uses;
  - a pre-push hook;
  - the CI re-check.
- On acceptance, `docs/plan.md` ("Linking tests to units", "CI", the
  bootstrap ladder) and `docs/data-model.md` are updated to match.
