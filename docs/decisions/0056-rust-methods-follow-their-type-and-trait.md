# 0056. A Rust method follows its type and its trait when either is renamed

- Status: Accepted
- Date: 2026-12-26
- Refines: [ADR 0027](0027-members-follow-their-owner.md), for
  [ADR 0055](0055-rust-units-include-private-code.md)'s names

## Context

ADR 0027 lets a member follow its renamed owner by comparing names within the
owner: what comes after the owner's name and a dot. Rust's names have no dot, and
a trait's method has its type in the middle: `<ErrorCode as From<i64>>::from`.
So the stage found nothing for Rust.

Renaming types and traits one at a time, in ripgrep, axum and Helix, lost or
queued 18 of the 1,002 units whose names changed. They were all methods too small
for similarity, or alike:

- **13 changed name and content together** when their type was renamed, such as
  `ErrorCode::code`.
- **5 implement a trait that was renamed.** Its name is in theirs, but it is not
  their owner, and their own type had not changed.

## Decision

- **The name within an owner is worked out for Rust too.** It is `draw` for
  `Canvas::draw`, and `<_ as From<Size>>::from` for
  `<Canvas as From<Size>>::from`. The owner's module is left out, and the owner
  is replaced everywhere in the name, since a trait's arguments can name it.
- **A method follows its trait.** When a matched type changed its name, a method
  still open whose name says `as` pairs with the one in the same file whose name
  is the same but for that rename. It is recorded with `via: "owner"`.

Both need the whole of the rest of the name to be the same, so neither guesses.

## Consequences

- In the same test, with every eligible type in ripgrep and axum and a sample of
  Helix's, no unit is lost, queued or misplaced.
- A method whose trait was renamed and whose file moved in the same change is
  matched by content or similarity, or not at all.
- Names in other languages have no `::`, so their matching does not change.
