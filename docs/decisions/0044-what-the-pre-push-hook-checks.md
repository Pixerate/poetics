# 0044. The pre-push hook checks the checked-out commit, and never installs itself over another

- Status: Accepted (2026-12-24)
- Date: 2026-12-24

## Context

[ADR 0040](0040-test-evidence.md) lists a pre-push hook without saying what it
does. Its use is to catch, before a push, what CI would otherwise report minutes
later: a change that is not recorded, or a test that fails.

Some things a hook cannot do:

- It cannot add to the push. Evidence recorded by the tests it runs is not in the
  commits being pushed.
- It cannot test any commit but the one checked out, since the tests need the
  installed dependencies and the files in place.
- It cannot be enforced: `git push --no-verify` skips it.

Git also hands a hook `GIT_DIR` when pushing from a worktree. Tests that make
throwaway repositories, as this repository's do, would then write to the real one.

## Decision

- **`poetics hook pre-push` runs the checks of `poetics verify`, then the tests that
  `poetics test` would choose,** against the remote's default branch, as CI does. An
  error or a failed test stops the push. Warnings are only counted.
- **It does not run again what is known to pass.** It leaves out test files with a
  recorded pass on exactly the current files ([ADR 0043](0043-what-ci-re-checks.md)),
  and all of them when the last push from here passed on those files and that base.
  The second is kept in `.poetics/cache/`, never committed. Nothing is sampled: the
  hook helps the person pushing, who could skip it anyway.
- **It says what it did not check:** another branch, an unknown default branch, or
  uncommitted files that the checks see and the push lacks. None of these stops the
  push. Tags and deletions need no check.
- **Under `policy.requireEvidence`, uncommitted evidence stops the push,** with a
  message to commit it and push again. The tests run first there, since they may
  record what the other check needs.
- **It drops git's repository variables** before it does anything.
- **`poetics hook install --write` writes `.git/hooks/pre-push`** only when there is
  none, or one Poetics wrote. With another hook, or `core.hooksPath` set, it prints
  the line to add instead. `poetics init` does not install it.

## Consequences

- The first push of a change takes as long as its tests; a second push of the same
  files takes seconds.
- It does not replace CI: it can be skipped, it runs on one machine, and it checks
  the branch, not its merge.
- A hook manager must pass on standard input and arguments. Without the input, the
  hook finds nothing being pushed, and says so.
- This completes the follow-ups of ADR 0040.
