# 0055. Rust units are every function, type and trait, private ones too

- Status: Accepted
- Date: 2026-12-26

## Context

A Rust adapter speaks the contract in [ADR 0025](0025-out-of-process-adapter-contract.md)
and has to decide what a unit is. TypeScript records exports, and Swift every
declaration that is not `private` ([ADR 0026](0026-swift-units.md)). Rust differs
from both:

- **Everything is private unless it says otherwise.** In ripgrep, axum and Helix,
  private functions hold 44%, 35% and 40% of the lines in functions. `poetics
  verify` would pass when any of them was edited without a record. Private is
  also wider than in Swift: a module's private items can be used by the modules
  inside it, in other files.
- **Methods are written outside their type,** in `impl` blocks anywhere in the
  crate, and a trait's methods have no visibility of their own.
- **Paths say where a name comes from,** so far more can be resolved from the
  source than in Swift.
- **Unit tests are in the same file** as the code they test.

Options for private code:

- **Leave it out,** as in the other languages. Fewer records, and a large part of
  the code with no history.
- **Leave it out by default, with a setting.** Two repositories would then mean
  different things by a unit, and changing the setting creates or removes
  thousands of them.
- **Record it.** More to write for each change, and nothing goes unnoticed.

## Decision

**Units are functions, structs, enums, unions, traits, type aliases, methods, and
trait methods with a body,** whatever their visibility. Not units:

- **Test code:** what `#[test]` or `#[cfg(test)]` marks.
- **Code declared inside a function,** which is part of that function.
- **Constants and statics,** as in TypeScript.
- **What a macro makes.** Items written inside a macro that takes items, such as
  `pin_project!`, are units.

**Names are Rust's own:** `Canvas::draw`, `<Canvas as From<Size>>::from`, and
`imp::open` in an inline module. Declarations of one name in one file, as under
different `#[cfg]`s, are one unit.

**A method belongs to its type, and is not part of it.** An edit to a method is a
change to that method alone. A trait's content leaves out the bodies of the
methods it provides, for the same reason. A type's interface has its public
fields, and the traits it implements anywhere in the batch.

**Hashes are taken over tokens,** not over the parser's syntax tree, so a new
version of the parser cannot change them.

**Links follow modules, `use`, crate names and the types the source states.** One
is made only when one unit can be meant. A call through a trait, on a value of
unknown type, or to one of several implementations is unresolved, with its reason.

## Consequences

- Recording private code gives ripgrep 2,604 units instead of 1,092, Helix 4,345
  instead of 3,149, and axum 1,275 instead of 964. Ripgrep grows most because
  each of its flags is a private type with several trait methods.
- Checked against rust-analyzer, at least 99% of the links to functions are right
  in all three. They are 90%, 82% and 73% of the ones it finds, in ripgrep, axum
  and Helix, and most of the others are reported as unresolved.
- A file that uses syntax the parser does not know is reported as not read, and
  keeps its records.
- An edit to a constant or to a macro is not noticed.
- [ADR 0053](0053-swift-tests-are-linked-through-the-adapter.md) finds tests by file,
  and most Rust tests have no file of their own.
  [ADR 0058](0058-rust-tests-are-linked-by-the-adapter.md) links them another way.
- The identity gate runs on ripgrep and axum, as it does on Swift. It led to
  [ADR 0056](0056-rust-methods-follow-their-type-and-trait.md).
- The adapter lives in its own repository, `poetics-rust`, and ships through npm
  ([ADR 0057](0057-the-rust-adapter-ships-through-npm.md)).
