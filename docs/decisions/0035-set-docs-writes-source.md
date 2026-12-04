# 0035. Setting a unit's docs writes its doc comment in the source

- Status: Accepted
- Date: 2026-12-04

## Context

`poetics_set_docs` was declared as "updates a unit's docs, tied to its current
version". A unit's `docs` are copied from its doc comment (TSDoc, or a Svelte
`<!-- @component -->` comment) when the unit is created, and `poetics verify`
lists stored docs that differ from the code's as stale. [ADR 0001](0001-text-is-source-of-truth.md)
says the code wins when it and the store disagree.

Storing docs only would leave the store holding docs the code does not, flagged
stale as soon as they are written, until `poetics docs sync` exists. Changing
the stale rule to fit would reverse ADR 0001 for docs.

## Decision

Setting a unit's docs writes the doc comment in the source first, then stores
the same text:

- A function, hook, context or type, in a `.ts`, `.tsx` or `.svelte.ts` file or
  a Svelte component's script, gets a TSDoc block just above its first
  declaration. An existing block is replaced; its tags (`@param`, `@returns`,
  …) are kept after the new text.
- A Svelte component gets its `<!-- @component -->` comment replaced, or one
  added at the top of the file.
- The new text is read with the adapter that read the file, and nothing is
  written unless the adapter reads exactly the docs given.
- Files only an out-of-process adapter reads are refused: the adapter protocol
  reads code and does not write it.

The unit then stores `docs` and `docsAgainst`, the `contentHash` of its latest
version when the docs were written. The code must match that version, so
`poetics index` has to have recorded any code change first. Doc comments never
change a content hash, so writing one needs no new version.

## Consequences

- Code and store agree after every write, and editors show the docs at once.
- `docsAgainst` lets a later check flag docs written against an older
  interface, as the plan's "Docs" section intends. That check is not built yet.
- `poetics docs sync` can reuse the same writer for every unit.
- Other languages need a write operation in the adapter protocol before their
  docs can be set.
