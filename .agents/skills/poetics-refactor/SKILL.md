---
name: poetics-refactor
description: Use before renaming, moving, splitting or merging any function, hook or component in a Poetics repo, so the unit keeps its identity and history.
---

# Refactor without losing identity

`poetics` is the Poetics CLI; run it through your package manager
(`npx poetics`, or `pnpm poetics` in the Poetics repository).

A unit's `uid` never changes. Renames and moves keep the same unit file; you
record what happened so history carries over. `poetics index` infers
renames and moves; for what it queues, and for every split and merge, call
`poetics_declare_lineage` with the kind, the old units (`from`) and the new
places as `file#name` (`to`). It is checked against the code: a declaration
the code disagrees with is rejected with the reason, and nothing is written.
Without an MCP server, step 3 below is the same thing by hand.

1. **Before touching code**, find every unit you will rename, move, split or
   merge (`poetics_context_pack` or `poetics_search`; see `poetics-orient`)
   and note each uid. `poetics_impact` with those `units` lists the callers a
   rename or move will touch.
2. **Make the code change**, then run `poetics index` (a dry run). You do
   not need to declare anything first. It follows renames and moves itself,
   including a move and a rename at once, and with edits, by content or by
   syntax-tree similarity, whether you moved files with git or deleted and
   rewrote them. It lists each as a `>` line, and the tests it relinks as `=`
   lines; `--write` records them with lineage. Lines starting with `?` are
   matches it would not guess (look-alikes): declare those as in step 3, and
   run it again. Splits and merges are never inferred.
3. **Declare lineage** with `poetics_declare_lineage` (`kind`, `from` uids,
   `to` as `file#name`) only for each `?` line, and every split and merge. If it is rejected, fix the code or the declaration; never delete
   units to get past it. By hand, without the server, in each unit file:
   - **Rename or move:** keep the same file and uid. Update `name` and/or
     `location.file`, and append to `lineage`:
     `{ "kind": "move", "from": "src/old/path.ts" }` or
     `{ "kind": "rename", "from": "oldName" }`.
   - **Split:** the original uid continues as the part that keeps the old
     name. Mint uids for the new parts (`poetics uid 2`); each new unit's
     `lineage` gets `{ "kind": "split", "uids": ["<original uid>"] }` and the
     original gets `{ "kind": "split", "uids": ["<new uids>"] }`.
   - **Merge:** the surviving unit gets `{ "kind": "merge", "uids": [<merged uids>] }`.
     Do not delete the merged units' files; append a final `removed` version
     (see `poetics-change`) with rationale "Merged into <uid>: <why>" so their
     history stays readable.
4. **Append a version** to each unit whose source text changed, per
   `poetics-change`. A pure move with identical text needs no new version.
5. **Check**: `poetics_verify`, then `poetics verify` and the tests. The
   check fails a unit whose name or location changed without a new lineage
   entry, a unit left behind in a deleted file, and a deleted unit file.

Never work around a problem by deleting unit files or rewriting `versions`.
If a declaration does not fit these cases, stop and ask.
