# 0050. The Swift adapter ships through npm, as one package of prebuilt programs

- Status: Accepted (2026-12-26)
- Date: 2026-12-26

## Context

[ADR 0008](0008-out-of-process-adapters.md) put the Swift adapter in its own
repository as a SwiftPM package, and did not say how people get it. Building it
takes a Swift toolchain and several minutes, since it compiles swift-syntax.

That matters more than convenience. When a repository's config names the
adapter and the program is missing, `poetics index` stops, even for someone who
only changed TypeScript. So everyone who works in the repository needs it,
whether or not they have Swift.

ADR 0008 was wary of "shipping prebuilt toolchain-dependent executables through
npm". That was about running SwiftSyntax inside Node. Two things have changed:
the adapter is a separate program behind a protocol, and Swift can link its
runtime into the program, so nothing depends on the user's toolchain.

Options for distributing it:

- **Build from source.** Nothing to publish, but it needs Swift everywhere,
  including on Linux CI that only runs `poetics verify`.
- **Homebrew, or programs on GitHub releases.** Not pinned by the repository, so
  two people could index with different versions.
- **One npm package for each platform**, chosen through `optionalDependencies`,
  as esbuild does. The smallest download, but it is four packages to bootstrap
  and publish, and lockfiles written on one platform can lose the others.
- **One npm package holding every platform's program.** One thing to publish and
  pin. Everyone downloads the programs they don't use.

## Decision

- `@poetics/adapter-swift` is one npm package with the program for macOS
  (Apple silicon and Intel) and Linux (x64 and arm64), and a small launcher that
  runs the right one. It is built and published from `poetics-swift`.
- The Linux programs link Swift's runtime in, and are built on the oldest glibc
  Swift is published for: 2.34. Alpine and Windows are not supported, and the
  launcher says so.
- The adapter uses only Foundation's essentials, which keeps the package small
  enough for this to be reasonable.
- Poetics looks for an adapter's command in the repository's
  `node_modules/.bin` before `PATH`. The MCP server, git hooks and a global
  `poetics` do not run through npm, and would otherwise miss a program that is
  installed.

## Consequences

- Installing a repository's dependencies is enough to index its Swift code, and
  the lockfile pins the version that computes its hashes.
- A repository that is only Swift needs a `package.json`, as it already does to
  pin `@poetics/cli`.
- The package is a download of tens of megabytes. If that becomes a problem, it
  can move to one package for each platform behind the same name.
- Each release needs a macOS runner and both kinds of Linux runner. GitHub
  sometimes has no macOS runner free, and the release waits.
- Projects install it as an optional dependency. npm refuses to install a package
  that does not support the platform, so as a dev dependency it would stop every
  install on Windows, where only Poetics itself needs to be missing.
- This settles only distribution. The rest of ADR 0008 stands.
