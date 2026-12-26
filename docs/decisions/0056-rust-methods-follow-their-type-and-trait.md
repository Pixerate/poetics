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

Renaming a trait's own method is worse. It renames that method in every
implementation at once, and those are often alike: ripgrep's `Flag` has over a
hundred, most of whose `doc_variable` returns `None`. Renaming each trait's methods
one at a time queued 263 of the 750 units it renamed in ripgrep.

## Decision

- **The name within an owner is worked out for Rust too.** It is `draw` for
  `Canvas::draw`, and `<_ as From<Size>>::from` for
  `<Canvas as From<Size>>::from`. The owner's module is left out, and the owner
  is replaced everywhere in the name, since a trait's arguments can name it.
- **A method follows its trait.** When a matched type changed its name, a method
  still open whose name says `as` pairs with the one in the same file whose name
  is the same but for that rename. It is recorded with `via: "owner"`.

- **A renamed method is matched within its implementation.** One `impl` of a trait,
  in one file, is a small place with little to confuse a method with. Methods with
  the same content on both sides pair, when each side has one. Then a lone pair
  does, at the similarity [ADR 0028](0028-lone-pair-in-a-file.md) asks of a file's.

The first two need the rest of the name to be the same, and the third needs the
same implementation, so none has two answers to choose from.

## Consequences

- In the same test, with every eligible type in ripgrep and axum and a sample of
  Helix's, no unit is lost, queued or misplaced. The same holds for every method of
  a trait that all three declare.
- A method whose trait was renamed and whose file moved in the same change is
  matched by content or similarity, or not at all.
- Names in other languages have no `::`, so their matching does not change.
