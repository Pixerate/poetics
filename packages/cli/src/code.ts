// The code as the MCP server's tools, the evidence reporter and poetics verify see it: the units the configured adapters index, each
// joined to the store unit recorded at its place, with the edges between them
// as a composition graph over uids.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computeClosureHashes, contentHash, createGraph, isRemoved } from "@poetics/core";
import type { CompositionGraph, Edge, Hash, Uid, Unit, UnresolvedEdge } from "@poetics/core";
import { createMatcher, filesInScope, readConfig, typescriptReads } from "@poetics/store";
import { adaptersFor, indexReport, readsAny } from "./adapters.ts";
import type { AdaptedUnit } from "./adapters.ts";
import { hasModuleScript, restOf, scriptsOf } from "./rest.ts";

/** The code in no unit that a file's units may use. */
export interface Outside {
  /** The rest of the file: private code, exports that are not units, and its imports. */
  own: string;
  /** The same for each file it can reach through imports whose exports are not all units. */
  imported: Array<[file: string, code: string]>;
}

/** Indexed code joined to the store: units by uid, the graph, untracked code and missing units. */
export interface CodeView {
  /** The indexed code of every live unit found at its recorded place. */
  byUid: ReadonlyMap<Uid, AdaptedUnit>;
  /** Edges between tracked units, resolved by the indexer. */
  graph: CompositionGraph;
  /** Code no unit is recorded for: unrecorded new exports, or moves not yet indexed. */
  untracked: AdaptedUnit[];
  /** Live units with no code at their recorded place, in files the indexer reads. */
  missing: Uid[];
  /** The code in no unit, by file, for the files the TypeScript indexer reads. */
  outside(): ReadonlyMap<string, Outside>;
  /** The unit's source text, from its first declaration to the end of its last. */
  sourceOf(unit: AdaptedUnit): string;
  /** The 1-based lines that text spans, to place stack frames and review comments. */
  linesOf(unit: AdaptedUnit): { startLine: number; endLine: number };
}

/** Indexes the files in scope, reusing the cache, and joins the result to `units`. */
export async function codeView(root: string, units: readonly Unit[]): Promise<CodeView> {
  const config = await readConfig(root);
  const { parseable } = await filesInScope(root, config);
  // The same adapters and cache poetics index uses, so packs and impact see units as it records them.
  const adapters = adaptersFor(root, config, { cache: true });
  const { units: indexed, notRead, imports } = indexReport(adapters, parseable);
  const unread = new Set(notRead);
  // By scope, not existence: a unit whose file was deleted is missing, not out of scope.
  const inScope = createMatcher(config.include, config.exclude ?? []);
  const indexable = (file: string) => inScope(file) && readsAny(adapters, file) && !unread.has(file);
  const files = parseable.filter((file) => typescriptReads(file, config.adapters));
  return joinCode(indexed, units, indexable, (file) => readFileSync(join(root, file), "utf8"), files, imports);
}

/** The join itself, apart from the file system, so it can be tested on its own. `files` are those to look for code outside units in, and `imports` what each imports. */
export function joinCode(
  indexed: readonly AdaptedUnit[],
  units: readonly Unit[],
  indexable: (file: string) => boolean,
  read: (file: string) => string,
  files: readonly string[] = [],
  imports: ReadonlyMap<string, readonly string[]> = new Map(),
): CodeView {
  const place = (file: string, name: string, kind: string) => `${file}#${name}#${kind === "type" ? "type" : "value"}`;
  const byPlace = new Map(indexed.map((unit) => [place(unit.span.file, unit.name, unit.kind), unit]));
  const byUid = new Map<Uid, AdaptedUnit>();
  const uidOfKey = new Map<string, Uid>();
  const missing: Uid[] = [];
  for (const unit of units) {
    if (isRemoved(unit)) continue;
    const code = byPlace.get(place(unit.location.file, unit.name, unit.kind));
    if (code) {
      byUid.set(unit.uid, code);
      uidOfKey.set(code.key, unit.uid);
    } else if (indexable(unit.location.file)) {
      missing.push(unit.uid);
    }
  }

  const edges: Edge[] = [];
  const unresolved: UnresolvedEdge[] = [];
  for (const [uid, code] of byUid) {
    for (const edge of code.edges) {
      const to = uidOfKey.get(edge.to);
      if (to) edges.push({ from: uid, to, kind: edge.kind });
    }
    for (const use of code.unresolved) unresolved.push({ from: uid, ...use });
  }

  const texts = new Map<string, string>();
  const text = (file: string) => {
    if (!texts.has(file)) texts.set(file, read(file));
    return texts.get(file)!;
  };
  let outside: ReadonlyMap<string, Outside> | undefined;
  const lineAt = (source: string, offset: number) => source.slice(0, offset).split("\n").length;
  return {
    byUid,
    graph: createGraph(edges, unresolved),
    untracked: indexed.filter((unit) => !uidOfKey.has(unit.key)),
    missing,
    outside: () => (outside ??= outsideOf(files, indexed, imports, text)),
    sourceOf(unit) {
      return text(unit.span.file).slice(unit.span.start, unit.span.end);
    },
    linesOf(unit) {
      const source = text(unit.span.file);
      return { startLine: lineAt(source, unit.span.start), endLine: lineAt(source, unit.span.end) };
    },
  };
}

function outsideOf(files: readonly string[], indexed: readonly AdaptedUnit[], imports: ReadonlyMap<string, readonly string[]>, text: (file: string) => string): Map<string, Outside> {
  // By what the adapters index, not what the store records: recording a unit changes no code.
  const names = new Map<string, Set<string>>();
  for (const { span, name, exportedAs } of indexed) names.set(span.file, (names.get(span.file) ?? new Set()).add(name).add(exportedAs ?? name));
  const rests = new Map<string, { own: string; shared: boolean; open: boolean }>();
  for (const file of files) {
    const units = names.get(file) ?? new Set();
    const svelte = file.endsWith(".svelte");
    // A component's own hash covers its whole file, but not that of a function in its script.
    const rest = svelte ? restOf(`${file}.ts`, scriptsOf(text(file)), new Set()) : restOf(file, text(file), units);
    const shared = svelte ? hasModuleScript(text(file)) : rest.exported.length > 0 || (units.size === 0 && rest.text !== "");
    rests.set(file, { own: JSON.stringify([rest.text, rest.imports]), shared, open: shared || rest.reexports });
  }
  const out = new Map<string, Outside>();
  for (const file of files) {
    // Through a file of nothing but units there is no need to look further: their own closures cover what they use.
    const seen = new Set([file]);
    const queue = [...(imports.get(file) ?? [])];
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (rests.get(next)?.open !== false) queue.push(...(imports.get(next) ?? []));
    }
    seen.delete(file);
    out.set(file, { own: rests.get(file)!.own, imported: [...seen].filter((at) => rests.get(at)?.shared).sort().map((at) => [at, rests.get(at)!.own]) });
  }
  return out;
}

/**
 * The closure hash of every unit in the view, from the code as it is now: the unit, all it depends on,
 * and the code in no unit that they may use, which the graph does not know of (ADR 0045). It leaves out
 * a use the indexer could not resolve, files out of scope, and units that only code in no unit uses.
 */
export function closureHashesOf(view: Pick<CodeView, "byUid" | "untracked" | "outside">): Map<Uid, Hash> {
  const outside = view.outside();
  const own = (code: AdaptedUnit): Hash => {
    const beside = outside.get(code.span.file);
    return beside ? contentHash([code.contentHash, beside.own, beside.imported]) : code.contentHash;
  };
  // By key, with untracked code in it, so that recording a unit does not make a run of the same code look stale.
  const all = new Map([...view.byUid.values(), ...view.untracked].map((code) => [code.key, code]));
  const edges = [...all.values()].flatMap((code) => code.edges.filter((edge) => all.has(edge.to)).map((edge) => ({ from: code.key, to: edge.to, kind: edge.kind })));
  const closures = computeClosureHashes(createGraph(edges), new Map([...all].map(([key, code]) => [key, own(code)])));
  return new Map([...view.byUid].map(([uid, code]) => [uid, closures.get(code.key)!]));
}
