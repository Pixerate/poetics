# 0051. Swift overloads that differ only in types are one unit

- Status: Accepted
- Date: 2026-12-26
- Replaces: the rule on overloads in [ADR 0026](0026-swift-units.md)

## Context

A Swift unit is named with its argument labels, so `f(_: Int)` and
`f(_: String)` share the name `f(_:)`. ADR 0026 refused them as ambiguous and
reported them as unresolved. In practice:

- Nothing showed the report. `poetics index` recorded nothing, and `poetics
  verify` passed, when a top-level overload was added or edited. Inside a type
  the edit showed only as a change to the type.
- They are common. Alamofire has 35 such names, `init(_:)` among them.
- Calls to them had no link, so impact was missing too.

Options:

- **Warn about them.** The check would no longer pass silently, but the code
  would still have no history.
- **Put types in the name,** `f(_: Int)`. Each overload gets its own history.
  But a name would need types only when there is a second overload, so adding
  one renames the first. Always including them renames every Swift unit, and
  every change of a parameter's type becomes a rename.
- **Join them into one unit,** as the TypeScript adapter does with overloads,
  and as ADR 0026 does with `#if` branches.

## Decision

Declarations in one file with the same full name are one unit.

- Its content covers all of them, so an edit to any is a change to the unit.
- Its interface is the set of their interfaces. Their order does not count.
- Its span runs from the first to the last, and its signature text lists each.
- A call whose labels fit any of them links to the unit. The type of the result
  is used to resolve further links only when all of them return the same type.

Overloads in different files stay separate units, as their keys differ.

## Consequences

- Every non-private Swift function has a unit, so `verify` notices each edit.
- A version does not say which overload changed; its rationale should.
- Adding an overload is an interface change to an existing unit, not a new unit.
- The interface hash of a type with such members changes, so the adapter's
  `rules` goes to 2. After upgrading, `poetics index --write` appends `rehash`
  versions to those types and creates the missing units. Until then `verify`
  still passes on code that has not changed.
- Released as `@poetics/adapter-swift` 0.2.0.
