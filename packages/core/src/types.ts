/** ULID minted the first time Poetics sees a unit. Never changes. */
export type Uid = string;

/**
 * `b3:<64 hex>` from the indexer, or `git:<40 hex>` — a provisional git blob
 * hash of the unit's source text, written by hand before the indexer exists.
 */
export type Hash = `b3:${string}` | `git:${string}`;

export type UnitKind = "function" | "hook" | "component" | "context" | "type";

export type Framework = "react" | "svelte" | "swiftui" | "none";

/**
 * `created` marks a unit's first version and `removed` its last (ADR 0010);
 * `rehash` re-records unchanged code under its indexer hash (ADR 0014); the
 * rest follow the plan's change classes.
 */
export type ChangeClass = "created" | "interface" | "behaviour" | "cosmetic" | "rehash" | "removed";

export type Actor =
  | { kind: "human" }
  | {
      kind: "agent";
      tool: string;
      model?: string;
      session?: string;
      task?: string;
      reviewed: boolean;
    };

/** A typed reference: metadata stores references, never issue or error content. */
export interface Reference {
  kind: string;
  ref: string;
  url?: string;
}

export type Link = string | Reference;

/** How backfill inferred a version's rationale, so it is never mistaken for a recorded one (ADR 0011). */
export interface Inferred {
  by: string;
  confidence: "high" | "medium" | "low";
  sources: Array<"commit" | "changeset" | "comment" | "test" | "doc" | "pull-request" | "issue" | "diff">;
  drafted: boolean;
  reviewed: boolean;
}

export interface Version {
  contentHash: Hash;
  interfaceHash?: Hash;
  closureHash?: Hash;
  provisional?: boolean;
  parent?: Hash | null;
  change: ChangeClass;
  commit?: string;
  actor: Actor;
  rationale: string;
  links?: Link[];
  /** Present when the rationale was inferred by backfill rather than recorded. */
  inferred?: Inferred;
  deps?: Record<Uid, Hash>;
}

export type LineageKind = "rename" | "move" | "split" | "merge";

/** How `poetics index` found a rename or move nobody declared, when it rested on shape alone (ADR 0029). */
export type LineageInference = "similarity" | "lone";

export interface LineageEntry {
  kind: LineageKind;
  from?: string;
  uids?: Uid[];
  commit?: string;
  /** Set when the entry was inferred from similar syntax trees, not declared or found by content or owner. */
  via?: LineageInference;
  /** The similarity the inference rested on, with `via`. */
  score?: number;
}

export interface TestLink {
  file: string;
  name?: string;
  via: "static" | "coverage" | "explicit";
  /** No longer used: whether a test passed is recorded as `Evidence` (ADR 0040). */
  verifiedAgainst?: Hash;
}

export interface UnitLocation {
  file: string;
  export?: string;
}

/** The shape of one `.poetics/units/<uid>.json` file. */
export interface Unit {
  uid: Uid;
  kind: UnitKind;
  framework: Framework;
  name: string;
  owner?: Uid;
  location: UnitLocation;
  versions: Version[];
  /**
   * Versions from before the unit was first recorded, reconstructed from git
   * history and marked inferred, oldest first. Write-once: only extended
   * further back (ADR 0011).
   */
  prehistory?: Version[];
  lineage?: LineageEntry[];
  docs?: string;
  /** The `contentHash` of the version `docs` were last written against (ADR 0035). */
  docsAgainst?: Hash;
  tests?: TestLink[];
}

/** A source span, 0-based and end-exclusive, in the original file. */
export interface Span {
  file: string;
  start: number;
  end: number;
}

/** How one unit uses another. `conforms-to` is a type naming a protocol or superclass it adopts (ADR 0026). */
export type EdgeKind = "renders" | "calls" | "uses-hook" | "uses-context" | "references-type" | "conforms-to";

/** Unit A uses unit B. */
export interface Edge {
  from: Uid;
  to: Uid;
  kind: EdgeKind;
}

/** A use the adapter could not resolve, e.g. a dynamic component. Shown, never guessed. */
export interface UnresolvedEdge {
  from: Uid;
  kind: EdgeKind;
  span: Span;
  reason: string;
}

/** Kinds that record a problem met: what you see, why, and how to get past it. */
export type ProblemNoteKind = "gotcha" | "workaround" | "invariant";

/** Kinds that record something not yet verified or done, anchored to the code it is about (ADR 0012). */
export type OpenItemKind = "assumption" | "consideration" | "planned";

export type NoteKind = ProblemNoteKind | OpenItemKind;

export type NoteStatus = "active" | "resolved" | "superseded";

export interface NoteAnchors {
  units?: Array<{ uid: Uid; observedAt?: Hash }>;
  paths?: string[];
  dependencies?: Array<{ name: string; range?: string }>;
  commands?: string[];
}

export interface NoteCheck {
  kind: "test" | "validator" | "command" | "config";
  ref: string;
  name?: string;
}

interface NoteBase {
  id: Uid;
  area: string;
  title: string;
  anchors: NoteAnchors;
  check?: NoteCheck;
  status: NoteStatus;
  resolvedBy?: Link;
  supersededBy?: Uid;
  actor: Actor;
  links?: Link[];
}

/** A gotcha, workaround or invariant: a problem met, with what you see, its cause and its fix. */
export interface ProblemNote extends NoteBase {
  kind: ProblemNoteKind;
  /** What you see, copied exactly, so an error can be matched to the note. */
  symptoms: string[];
  cause: string;
  fix: string;
}

/** An assumption, consideration or planned work, stated in one or two sentences (ADR 0012). */
export interface OpenItemNote extends NoteBase {
  kind: OpenItemKind;
  /** The assumption, the consideration or the work. */
  statement: string;
  /** For an assumption: what breaks if it is false. */
  consequence?: string;
  /** For a consideration: the condition that makes it relevant. */
  trigger?: string;
  /** For a resolved assumption: whether it held. */
  outcome?: "confirmed" | "refuted";
}

/**
 * A note anchored to what it is about: the shape of one `.poetics/notes/<id>.json` file.
 * GOTCHAS.md is generated from the problem notes.
 */
export type Note = ProblemNote | OpenItemNote;

export type TestOutcome = "passed" | "failed" | "skipped";

/** A program that took part in a recorded test run, such as `vitest` or `node`, and its version. */
export interface EvidenceTool {
  name: string;
  version: string;
}

/** One test file as it was when it ran, and what each of its tests did. */
export interface EvidenceTestFile {
  file: string;
  hash: Hash;
  tests: Array<{ name: string; outcome: TestOutcome }>;
}

/**
 * One recorded test run: the shape of one `.poetics/evidence/<id>.json` file (ADR 0040).
 * A claim by its actor, not a proof, and not history: the file may be deleted.
 */
export interface Evidence {
  /** A ULID, so it also says when the run was recorded. */
  id: Uid;
  actor: Actor;
  runner: EvidenceTool;
  runtime: EvidenceTool;
  lockfile: { file: string; hash: Hash };
  testFiles: EvidenceTestFile[];
  /**
   * One hash of every file that may affect a test, at the time of the run (ADR 0043). Absent from older
   * files, and when the run was not in a git repository or something changed while it ran.
   */
  tree?: Hash;
  /** The hashes, at the time of the run, of each unit linked to these tests. */
  units: Record<Uid, { contentHash: Hash; closureHash: Hash }>;
}
