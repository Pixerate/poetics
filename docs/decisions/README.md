# Decision records

One short record per significant choice, numbered in order. Unit rationale
links to them with `{ "kind": "decision", "ref": "docs/decisions/0002-…" }`.
Open questions live as GitHub issues labelled `question`; each is closed by a
new record here.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-text-is-source-of-truth.md) | Source text stays the source of truth | Accepted |
| [0002](0002-hybrid-json-sqlite-store.md) | JSON unit files in git, SQLite as a local index | Accepted |
| [0003](0003-typescript-compiler-api.md) | TypeScript compiler API, not tree-sitter | Accepted |
| [0004](0004-provisional-hashes.md) | Provisional git blob hashes until the indexer exists | Accepted |
| [0005](0005-node-24-type-stripping.md) | Node 24, native type stripping and `node:sqlite` | Accepted |
| [0006](0006-notes-replace-gotchas.md) | Gotchas are anchored notes; GOTCHAS.md is generated | Accepted |
| [0007](0007-change-check-and-coverage.md) | A per-change check and a coverage report | Accepted |
| [0008](0008-out-of-process-adapters.md) | Non-TypeScript adapters run out of process | Accepted |
| [0009](0009-changes-between-refs.md) | "What changed, and why" between two refs | Accepted |
| [0010](0010-removed-versions.md) | Removal is a version; unit files are never deleted | Accepted |
| [0011](0011-backfill.md) | Backfill: capture the current state, then the history behind it | Accepted |
| [0012](0012-open-items-as-notes.md) | Assumptions, considerations and planned work are notes | Accepted |
| [0013](0013-compiler-api-without-ts-morph.md) | The TypeScript compiler API directly, without ts-morph | Accepted |
| [0014](0014-rehash-versions.md) | The rehash is an appended version | Accepted |
| [0015](0015-contradictions-in-intent.md) | Contradictions in intent are found by reading recorded intent together | Proposed |
| [0016](0016-context-units.md) | React contexts are units of their own kind | Accepted |
| [0017](0017-drafting-through-a-command.md) | Rationale is drafted by a command the repository configures | Accepted |
| [0018](0018-backfill-confidence-is-unit-specific.md) | Backfill confidence is high only for evidence about this unit alone | Accepted |
| [0019](0019-backfill-rationale-leads-with-the-doc-comment.md) | Backfill rationale leads with the unit's doc comment when the change's text is shared | Accepted |
| [0020](0020-svelte-through-svelte2tsx.md) | Svelte components enter the TypeScript program through svelte2tsx | Accepted |
| [0021](0021-svelte-context-units.md) | Svelte contexts are context units, keyed by what declares them | Accepted |
| [0022](0022-backfill-thin-commit-evidence.md) | Backfill counts what a commit introduced when it was made, and always leads with the doc comment | Accepted |
| [0023](0023-agent-runtimes.md) | Skills ship once in the Agent Skills format, and evals run an agent through a configured command | Accepted |
| [0024](0024-rehash-after-rule-changes.md) | A rehash also follows an adapter rule change | Accepted |
| [0025](0025-out-of-process-adapter-contract.md) | Out-of-process adapters answer batched JSON requests on stdin and stdout | Accepted |
| [0026](0026-swift-units.md) | Swift units are non-private declarations, with SwiftUI views as components | Accepted |
| [0027](0027-members-follow-their-owner.md) | A member follows its owner when the owner is renamed or moved | Accepted |
| [0028](0028-lone-pair-in-a-file.md) | A lone removed and created unit in one file pair at a lower threshold | Accepted |
| [0029](0029-inferred-lineage-says-how.md) | Lineage inferred from shape says how it was found | Accepted |
| [0030](0030-lone-pair-keeps-base-name.md) | A lone pair that keeps its base name matches at any similarity | Accepted |
| [0031](0031-eval-tasks-and-agent-protocol.md) | Eval tasks are scored by checks the harness runs, and the agent command speaks JSON | Accepted |
| [0032](0032-reverts-repeat-a-content-hash.md) | A revert is a new version, and may repeat an earlier content hash | Accepted |
| [0033](0033-skills-name-only-poetics-commands.md) | The skills name only `poetics` commands, and the store package ships its schemas | Accepted |
| [0034](0034-eval-agent-sandbox.md) | The eval harness runs the agent in a sandbox that hides the checkout | Accepted |
| [0035](0035-set-docs-writes-source.md) | Setting a unit's docs writes its doc comment in the source | Accepted |
| [0036](0036-docs-sync-fills-gaps.md) | `poetics docs sync` fills gaps and never overwrites a doc comment | Accepted |
| [0037](0037-index-keeps-docs-in-step.md) | `poetics index` keeps stored docs in step with the doc comment | Accepted |
| [0038](0038-fewer-mcp-tools.md) | The MCP server serves twelve tools, not fifteen | Superseded by [0039](0039-thirteen-mcp-tools.md) |
| [0039](0039-thirteen-mcp-tools.md) | The MCP server serves thirteen tools, and `poetics_verify` becomes `poetics_status` | Accepted |
| [0040](0040-test-evidence.md) | Test results are recorded as evidence, against the code and closure they ran on | Accepted |
| [0041](0041-a-failing-test-outweighs-a-pass.md) | A recorded failure outweighs another test's pass | Accepted |
| [0042](0042-which-tests-a-change-needs.md) | `poetics test` runs the linked tests a change reaches, or everything when it cannot tell | Accepted |
| [0043](0043-what-ci-re-checks.md) | CI trusts a recorded pass only on exactly the same files, and runs whatever is not recorded | Accepted |
| [0044](0044-what-the-pre-push-hook-checks.md) | The pre-push hook checks the checked-out commit, and never installs itself over another | Accepted |
| [0045](0045-evidence-covers-code-with-no-unit.md) | A recorded run goes stale when code with no unit that the unit may use changes | Accepted |
| [0046](0046-the-cli-ships-the-skills.md) | The CLI ships the skills, and `poetics init --agents` only adds files | Accepted |
| [0047](0047-package-imports-lead-to-source.md) | An import of another package in the repository leads to its source | Accepted |
| [0048](0048-tests-are-linked-by-what-they-use.md) | Tests kept away from the code are linked by what they use | Accepted |
| [0049](0049-unedited-skills-are-updated.md) | Installed skills nobody edited are updated, known by the hashes of shipped versions | Accepted |
| [0050](0050-the-swift-adapter-ships-through-npm.md) | The Swift adapter ships through npm, as one package of prebuilt programs | Accepted |
| [0051](0051-swift-overloads-are-one-unit.md) | Swift overloads that differ only in types are one unit | Accepted |
| [0052](0052-a-views-body-is-part-of-the-view.md) | The body of a SwiftUI view is part of the view, not a unit | Accepted |
| [0053](0053-swift-tests-are-linked-through-the-adapter.md) | Swift tests are linked by reading them with the code | Accepted |
| [0054](0054-an-adapter-can-name-its-test-command.md) | An adapter can name the command that runs its language's tests | Accepted |
| [0055](0055-rust-units-include-private-code.md) | Rust units are every function, type and trait, private ones too | Accepted |
| [0056](0056-rust-methods-follow-their-type-and-trait.md) | A Rust method follows its type and its trait when either is renamed | Accepted |
| [0057](0057-the-rust-adapter-ships-through-npm.md) | The Rust adapter ships through npm as the Swift one does, and init sets either up | Accepted |
| [0058](0058-rust-tests-are-linked-by-the-adapter.md) | A Rust file can hold its own tests, so its adapter says what they use | Accepted |

New records copy [`template.md`](template.md).
