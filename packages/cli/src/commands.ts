export interface CommandSpec {
  name: string;
  usage: string;
  /** One short line for `poetics help`; the summary is for `poetics <command> --help`. */
  brief: string;
  summary: string;
}

/** The CLI surface from docs/plan.md, "Developer workflow and tooling". */
export const COMMANDS: readonly CommandSpec[] = [
  { name: "init", usage: "poetics init [--write] [--agents]", brief: "Adopt Poetics in a repository", summary: "Adopt Poetics: detect React and Svelte, write config, and create units with a snapshot backfill; a dry run without --write. --agents is planned" },
  { name: "backfill", usage: "poetics backfill --snapshot [--offline] [--draft [--draft-private]] [--write] | --history [<from>] [<to>] [--include-removed] [--offline] [--draft [--draft-private]] [--write]", brief: "Create units, or their history, for code recorded late", summary: "Create units for code with none (--snapshot), or reconstruct each unit's history before it was recorded (--history, over the first-parent commits after <from> up to <to>; --include-removed also recovers exports deleted before they were recorded), rationale inferred from the repository's own evidence, with pull requests from GitHub when a token is found unless --offline (ADR 0011), and drafted by the command in backfill.draft.command with --draft (ADR 0017); a dry run without --write" },
  { name: "index", usage: "poetics index [--since <ref>] [--write] [--rationale <text>] [--agent <tool> [--model <id>]]", brief: "Record what changed in the code since a ref", summary: "Record what changed in the code since a ref: versions, moves and renames with lineage, new and removed units, test links to renamed test files and to new tests beside a unit; a dry run without --write" },
  { name: "log", usage: "poetics log <unit>", brief: "Version history of one unit", summary: "Version history of one unit, with rationale and commits" },
  { name: "why", usage: "poetics why <unit>", brief: "The rationale chain behind a unit's current version", summary: "The rationale chain that led to the current version" },
  { name: "changes", usage: "poetics changes [from] [to] [--impact]", brief: "Every recorded change between two refs, and why", summary: "Every recorded change between two refs and why, grouped by commit, removals included" },
  { name: "impact", usage: "poetics impact [ref]", brief: "Components whose closure changed since a ref", summary: "Components whose closure changed since a branch or commit" },
  { name: "diff", usage: "poetics diff <unit> <a> <b>", brief: "Semantic diff between two versions of a unit", summary: "Semantic diff between two versions of a unit" },
  { name: "verify", usage: "poetics verify [--since <ref>]", brief: "Check .poetics/ and that the code's changes are recorded", summary: "Validate .poetics/ against the schemas and store rules, and list unverified units, stale docs, unresolved edges and unrecorded changes since a ref; non-zero exit for CI" },
  { name: "test", usage: "poetics test [--since <ref>] [--list]", brief: "Run the tests a change affects", summary: "Run the tests linked to the units a change since a ref (default HEAD) reaches, and the test files it changed, with the command in test.command; or the whole suite, saying why, when the change may affect code the graph does not know of (ADR 0042). --list shows them and runs nothing" },
  { name: "coverage", usage: "poetics coverage", brief: "How much of the code .poetics/ covers", summary: "How much of the codebase .poetics/ covers, against policy thresholds" },
  { name: "hash", usage: "poetics hash <file>[#name]", brief: "Content and interface hashes for a file's units", summary: "The indexer's content and interface hashes for the units in a file, for recording a version" },
  { name: "rehash", usage: "poetics rehash [--write] [--agent <tool> [--model <id>]]", brief: "Replace provisional git: hashes with b3: ones", summary: "Replace provisional git: hashes with b3: ones by appending rehash versions (ADR 0014); a dry run without --write" },
  { name: "uid", usage: "poetics uid [count]", brief: "Print new uids for hand-written unit and note files", summary: "Print new uids (ULIDs) for hand-written unit and note files" },
  { name: "gotchas", usage: "poetics gotchas [--check]", brief: "Generate GOTCHAS.md from .poetics/notes/", summary: "Generate GOTCHAS.md from .poetics/notes/, or with --check exit 1 if it is out of date" },
  { name: "docs", usage: "poetics docs sync [--write]", brief: "Write stored docs into the code as doc comments", summary: "Write stored docs as TSDoc and @component comments where the code has none, and list units whose doc comment differs (ADR 0036); a dry run without --write" },
  { name: "evidence", usage: "poetics evidence prune [--write] | recheck [--since <ref>] [--list]", brief: "Re-check recorded test runs, or delete old ones", summary: "recheck: in CI, run the tests a change needs that no recorded run shows passing on exactly these files, and a random sample of the rest, failing if any result is not as recorded (ADR 0043). prune: delete the evidence files that match no current code: every unit they cover, every test file or the lockfile has changed since (ADR 0040); a dry run without --write" },
  { name: "hook", usage: "poetics hook pre-push [--since <ref>] [<remote> <url>] | install [--write]", brief: "Check a push before it leaves, as a git hook", summary: "pre-push: what the git hook runs. Compares the checked-out commit with the remote's default branch, and stops the push when the change is not recorded or a test it needs fails; tests known to pass on exactly these files are not run again (ADR 0044). install: write the hook to .git/hooks, never over another; a dry run without --write" },
];
