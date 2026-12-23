# 0041. A recorded failure outweighs another test's pass

- Status: Accepted (2026-12-23)
- Date: 2026-12-23

## Context

[ADR 0040](0040-test-evidence.md) says a unit is verified while it has "a
passing result, from a test linked to the unit", recorded against its current
closure, test file and lockfile. Most links name a whole test file, so read
literally, one pass among ten failures verifies the unit. It also does not say
which result counts when several runs, or one run with retries, disagree about
the same code.

## Decision

This settles what ADR 0040 left open; the rest of it stands.

- **Only fresh results count,** and of those, only each test's newest. A run of
  part of a file does not hide a failure in the tests it left out.
- **Any linked test whose newest fresh result is a failure makes the unit
  failing,** not verified, whatever else passed.
- **Within one run, a test that both failed and passed counts as failed.** It
  passed on a retry, or passed in one Vitest project and failed in another;
  evidence cannot tell which. A later clean run clears it.
- **A file that did not load fails every link to it,** until a later run gets as
  far as its tests.
- **`poetics verify` reports a recorded failure even when a linked test
  changed.** A changed test stands in for missing evidence, not for evidence
  that the code is broken.

## Consequences

- A flaky test keeps its units unverified until it passes cleanly. That is a
  warning by default, and an error under `policy.requireEvidence`.
- Deleting the evidence of a failure hides it. Evidence is a claim that anyone
  may delete, so only a re-run the author does not control catches that, as
  ADR 0040 says.
