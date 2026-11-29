# @poetics/site

## 0.0.1

### Patch Changes

- [#120](https://github.com/Pixerate/poetics/pull/120) [`4f4835a`](https://github.com/Pixerate/poetics/commit/4f4835a9abd5ae3b7752a02d425f6249ea02c1fb) Thanks [@surrealroad](https://github.com/surrealroad)! - Notes can record open items: an `assumption` (something the code relies on that nobody has verified, with the `consequence` if it is false), a `consideration` (something to weigh later, with an optional `trigger`) and `planned` work (linked to its tracker item), each with a `statement` and at least one anchor (ADR 0012). `Note` is now a union of `ProblemNote` (gotchas, workarounds and invariants, with symptoms, cause and fix) and `OpenItemNote`, told apart with `isOpenItem` and `isProblemNote`.
  
  - `GOTCHAS.md` leaves open items out, and `pnpm validate` refuses one with no anchor.
  - `poetics_notes` takes a `kind`, alone or with other criteria, and context packs show open items by their statement. `poetics_record_note` records the new kinds.
  - `poetics:check` warns on a `TODO`, `FIXME` or `HACK` comment a change adds with no reference (`TODO([#123](https://github.com/Pixerate/poetics/issues/123))` or `TODO(note:<id>)`), and on an active assumption with no check.
  - `poetics:coverage` counts open items, assumptions with no check, `notImplemented()` stubs and `TODO` comments. `computeCoverage` takes the source text in scope as an optional last argument.
