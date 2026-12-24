# 0043. CI trusts a recorded pass only on exactly the same files, and runs whatever is not recorded

- Status: Accepted (2026-12-24)
- Date: 2026-12-24

## Context

[ADR 0040](0040-test-evidence.md) plans a CI re-check that "confirms that every
changed unit has fresh evidence, then reruns a sample of it, or all of it for
paths a policy marks as sensitive, and fails if any result differs". That leaves
open which evidence is good enough to skip a test, and what happens to a change
with none.

Fresh evidence, as ADR 0040 defines it, is not good enough. A unit's hashes leave
out private code beside it, exported constants, fixtures and test helpers
([ADR 0042](0042-which-tests-a-change-needs.md)). Edit an unexported helper after
recording a run, and the run still looks fresh. That is acceptable for a warning
in `poetics verify`, but not for a check that decides which tests CI runs.

Options considered:

- **Trust fresh evidence, and distrust files whose private code changed since the
  base.** Nothing says whether the run came before or after that edit, so most
  changes here would be distrusted, and a merge from the base would be missed.
- **Record a hash of each code file.** It covers private code, but not fixtures or
  helpers, and adds about a hundred lines to each evidence file.
- **Record one hash of every file that may affect a test.** One line, and exact.
  Any later edit, or a merge that brings one in, means running the tests again.

## Decision

- **A run records `tree`:** one hash of the name and contents of every file git
  tracks or would add, except those that affect no test under ADR 0042
  (`test.ignore`, and the store's records). It is left out outside a git
  repository, with a submodule, or when a file changed during the run.
- **`poetics evidence recheck` starts from the tests ADR 0042 says the change
  needs.** A test file counts as recorded only when the newest run of it on
  exactly the current files passed every test. A failed or skipped test does not
  count.
- **It runs every needed test that is not recorded,** instead of failing for want of
  evidence. Missing evidence costs CI time, never safety. A repository that wants
  to insist on evidence has `policy.requireEvidence`.
- **Of the recorded files, it runs a random share again:** `policy.recheck.sample`,
  a quarter by default and never none, chosen after the push from the system's
  randomness. It prints which. Those named by `policy.recheck.always`, or needed
  because of changed code it names, always run again.
- **Any difference fails,** test by test: a recorded pass that failed, was skipped or
  did not run. The runner's exit code alone would miss a file it never ran, so the
  test command must include the reporter. Its results go to a temporary folder,
  named by `POETICS_EVIDENCE_DIR`.
- **When the whole suite is needed, it runs the whole suite.** A change to
  `.poetics/config.json` is such a case, so a change cannot lower its own sample.

## Consequences

- A run saves CI time only when it was the last thing done before the push, and
  when CI checks out the same files. GitHub tests a pull request merged with its
  base, so once the base has moved, everything needed runs. That is the right
  answer, since nobody has tested that merge.
- **A false record can still get through.** With a quarter sampled, one false file
  among many is caught about one time in four. Repeating it gets caught, but one
  bad change may land. Set `always` for code where that is not acceptable.
- It inherits what ADR 0042 misses: a test linked to no unit the change reaches.
  Run the whole suite somewhere too, such as on the main branch.
- Results may differ honestly between machines, such as a test skipped on one
  system. That fails the re-check when it is sampled.
- This repository keeps running its whole suite in CI. It commits no evidence, so
  a re-check would save nothing.
