# 0052. The body of a SwiftUI view is part of the view, not a unit

- Status: Accepted
- Date: 2026-12-26
- Refines: [ADR 0026](0026-swift-units.md)'s owned members

## Context

ADR 0026 makes each computed property of a type an owned unit, `body`
included. An edit to a member is an edit to its owner too, so changing a line
in a view recorded two versions that said the same: one for `Row.body` and one
for `Row`. In trials on real apps this was most of the noise in a SwiftUI pull
request.

Other members earn their own history because other code calls them. Only
SwiftUI calls `body`. It is what the view is, as the markup is what a Svelte
component is, and that has no unit of its own.

## Decision

`body` is not a unit when the type it is declared in says, in the same file,
that it is one of the things SwiftUI asks for a body: `View`, `ViewModifier`,
`App`, `Scene`, `Commands`, `ToolbarContent`, `CustomizableToolbarContent`,
`Widget` or `WidgetBundle`.

- The type's content hash already covers it, so an edit to `body` is still a
  change to the view, and still has to be recorded.
- What `body` uses, such as the views it renders, is linked from the view.
- A `body` declared in an extension stays a unit, because the type's content
  covers only its own declaration.
- When only another file says that the type is a view, `body` stays a unit too:
  Poetics also reads files alone, and must find the same units.

Separately, `poetics verify` no longer counts an owner that repeats its
member's rationale towards the warning about one rationale used for several
units. The owner has a version only because the member changed.

## Consequences

- Changing a view's body records one version, not two. IceCubesApp goes from
  1869 units to 1679, with no code left out.
- Other computed properties, such as `var header: some View`, are still units,
  so editing one still records two versions.
- After upgrading, `poetics index --write` records each old `body` unit as
  removed, once, with a warning for each. Their history is kept.
- The interface hash of apps, scenes and modifiers changes, as `body` was a
  member of it, so the adapter's `rules` goes to 3. Views' own do not change.
- Released as `@poetics/adapter-swift` 0.3.0.
