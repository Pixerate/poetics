# 0057. The Rust adapter ships through npm as the Swift one does, and init sets either up

- Status: Accepted
- Date: 2026-12-26
- Follows: [ADR 0050](0050-the-swift-adapter-ships-through-npm.md)

## Context

Everyone who works in a repository needs the adapters its config names, or
`poetics index` stops. ADR 0050 settled that for Swift with one npm package of
prebuilt programs. Rust developers have `cargo install`, but the others in the
repository may not, and a program installed that way is not pinned by it.

`poetics init` also knew Swift alone, by name, throughout.

## Decision

- **`@poetics/adapter-rust` is one npm package** with the program for macOS
  (Apple silicon and Intel) and Linux (x64 and arm64), and a launcher. It is built
  and published from `poetics-rust`.
- **The Linux programs are linked with musl,** so they run on any Linux, Alpine
  included. This costs speed: 2.5 seconds instead of 1.5 for Helix's 215 files.
- **`poetics init` has a table of languages with an adapter of their own,** which
  gives each one's adapter, package, source folder and exclusions. It treats Rust as
  it does Swift, and a repository can have both.
- **Rust's exclusions are its own.** Tests, benches, examples, build scripts,
  `target` and `vendor` are left out, and so are files named `tests.rs`: what says
  that such a file is a test is in the file that declares it. `build` is
  not, as it is an ordinary module name, unless the repository also has TypeScript.
  A folder named `dist` is never read, in any language.

## Consequences

- The package is a few megabytes, as Rust needs no runtime.
- Windows is not supported, though Rust developers use it more than Swift ones do.
  A Windows program is easy to build, but Poetics starts adapters without a shell,
  and npm's launchers on Windows need one. That has to change first.
- A real module named `tests.rs` is left out until someone changes the config.
- `InitPlan.swift` is now `InitPlan.languages`, for anyone who uses it from code.
