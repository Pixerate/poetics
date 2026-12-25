# 0047. An import of another package in the repository leads to its source

- Status: Accepted
- Date: 2026-12-25

## Context

In a monorepo, packages import each other by name, and `package.json` sends the
name to built files such as `dist/index.d.ts`. The indexer resolved imports as
TypeScript does, so a use across packages ended at a declaration that is no
unit, and there was no edge. In a trial on a repository with React and Svelte
packages around a shared core, none of the 100 edges between packages was
found. `poetics_impact` said a change to a core function reached one other
unit, where it reached five, and reported nothing missing. This repository did
not show it, because its packages resolve to source through a condition of
their own.

Options considered:

- **Document a tsconfig with `paths`** that map each name to its source. It
  works, but every monorepo has to know to write one, and nothing says so when
  it is missing.
- **Follow declaration maps** (`index.d.ts.map`) to the source. Exact, but many
  builds write none, bundled types lose them, and an unbuilt package has none.
- **Work out the source file from the built file's path** and the package's
  `exports`, by the conventions builds follow.

## Decision

**An import that names a package of the repository is resolved to that
package's source.** Its packages are those of the `package.json` files above
the files in scope, so no workspace configuration is read. The built path,
from TypeScript or from `package.json`, is mapped by replacing its output
folder with `src/`, `src/lib/`, `lib/` or the package's root, skipping a folder
that only names a module format. A package's own entry falls back to its index.

- An import that already resolves to source, through `paths` or a condition,
  keeps that file.
- An import that resolves to a copy installed in `node_modules` keeps it: it is
  another version, not the code here.
- When no source is found, each use is listed as unresolved, naming the
  package. A missing edge is shown, never silent.

Files reached this way count as project files, not packages: changing one
re-indexes what imports it, and recorded test runs cover it
([ADR 0045](0045-evidence-covers-code-with-no-unit.md)).

## Consequences

- Impact, callers, closure hashes and `poetics test` cross packages with no
  configuration, and give the same answer whether the packages are built or not.
- A change to a shared package now reaches the packages that use it, so it
  makes more recorded runs stale and asks for more tests. Both were missed
  before.
- Types now come from source, so an inferred type can print differently from
  before. `poetics index` records those units once, as `rehash` versions.
- Dependencies are recorded when a unit gets a version, so in a store made
  before this, `poetics verify` warns about callers in other packages only once
  those callers have been recorded again. The live graph has them at once.
- A build whose output does not mirror its source needs `paths` in the
  configured tsconfig. The unresolved uses say when.
