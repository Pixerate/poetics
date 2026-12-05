// Writes a unit's docs into its doc comment, so the code and the store agree
// (ADR 0035): a TSDoc block above a declaration, or a Svelte component's
// <!-- @component --> comment. The file is read back with the adapter that read
// it, and the write undone unless the adapter reads the docs given.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { docsOutdated, isRemoved } from "@poetics/core";
import { filesInScope, parseUnit, readUnitFiles, storePaths } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";
import { adaptersFor, indexWith, readTextsWith } from "./adapters.ts";
import type { AdaptedUnit, CodeAdapter } from "./adapters.ts";

/** Where a unit's doc comment goes: what an adapter read about it. */
export type DocTarget = Pick<AdaptedUnit, "key" | "kind" | "framework" | "span">;

/** Whether `target` is a Svelte component, whose docs are its file's `@component` comment. */
function isSvelteComponent(target: DocTarget): boolean {
  return target.kind === "component" && target.framework === "svelte" && target.span.file.endsWith(".svelte");
}

/** `text` with `docs` as the doc comment of `target`, replacing the one it has. */
export function withDocComment(text: string, target: DocTarget, docs: string): string {
  const body = docs.trim();
  if (body === "") throw new Error("docs must be a non-empty string");
  if (isSvelteComponent(target)) {
    if (body.includes("-->")) throw new Error("docs cannot contain -->, which would end the @component comment");
    const comment = `<!-- @component\n${body}\n-->`;
    const existing = /<!--\s*@component\b[\s\S]*?-->/.exec(text);
    return existing ? text.slice(0, existing.index) + comment + text.slice(existing.index + existing[0].length) : `${comment}\n${text}`;
  }
  if (body.includes("*/")) throw new Error("docs cannot contain */, which would end the doc comment");
  const start = target.span.start;
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const indent = /^[ \t]*$/.test(text.slice(lineStart, start)) ? text.slice(lineStart, start) : "";
  const before = text.slice(0, start);
  const trimmed = before.trimEnd();
  // A doc comment is the /** */ block straight before the declaration, with only whitespace between.
  const open = trimmed.endsWith("*/") ? trimmed.lastIndexOf("/**") : -1;
  const isDoc = open >= 0 && !trimmed.slice(open).startsWith("/***") && !trimmed.slice(open + 3, -2).includes("*/");
  const tags = isDoc ? tagsOf(trimmed.slice(open, trimmed.length)) : [];
  const comment = render(body, tags, indent);
  if (isDoc) return `${text.slice(0, open)}${comment}\n${indent}${text.slice(start)}`;
  return `${before}${comment}\n${indent}${text.slice(start)}`;
}

/** The tag lines (`@param`, `@returns`, …) of a doc comment, from the first to the end, as written. */
function tagsOf(comment: string): string[] {
  const lines = comment
    .slice(3, -2)
    .split("\n")
    .map((line) => line.replace(/^\s*\*? ?/, "").trimEnd());
  const first = lines.findIndex((line) => line.trimStart().startsWith("@"));
  if (first < 0) return [];
  const tags = lines.slice(first);
  while (tags.length > 0 && tags.at(-1) === "") tags.pop();
  return tags;
}

function render(body: string, tags: readonly string[], indent: string): string {
  const lines = [...body.split("\n").map((line) => line.trimEnd()), ...(tags.length > 0 ? ["", ...tags] : [])];
  if (lines.length === 1) return `/** ${lines[0]} */`;
  return ["/**", ...lines.map((line) => (line === "" ? `${indent} *` : `${indent} * ${line}`)), `${indent} */`].join("\n");
}

const normal = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/**
 * Writes `docs` as the doc comment of the unit `target` in the repository at
 * `root`, checked by reading the file back with the in-process adapter. Files
 * only an out-of-process adapter reads are refused (ADR 0035).
 */
export async function writeDocs(root: string, config: Pick<PoeticsConfig, "adapters" | "typescript">, target: DocTarget, docs: string): Promise<void> {
  const file = target.span.file;
  const typescript = typescriptOf(root, config);
  if (!typescript.reads(file)) throw new Error(`Cannot write docs in ${file}: only files the TypeScript adapter reads (.ts, .tsx, .svelte) can have their doc comments written`);
  const path = join(root, file);
  const text = await readFile(path, "utf8");
  const next = checkedDocComment(typescript, text, target, docs);
  if (next !== text) await writeFile(path, next);
}

function typescriptOf(root: string, config: Pick<PoeticsConfig, "adapters" | "typescript">): CodeAdapter {
  return adaptersFor(root, config).find((adapter) => adapter.name === "typescript")!;
}

/** `withDocComment`, refused unless `typescript` reads the new text's doc comment as `docs`. */
function checkedDocComment(typescript: CodeAdapter, text: string, target: DocTarget, docs: string): string {
  const next = withDocComment(text, target, docs);
  const read = readTextsWith([typescript], [{ path: target.span.file, text: next }])
    .get(target.span.file)
    ?.find((unit) => unit.key === target.key);
  if (normal(read?.docs) !== normal(docs)) {
    throw new Error(`Cannot write docs for ${target.key}: the doc comment would read back as ${JSON.stringify(read?.docs ?? "")}, not the docs given`);
  }
  return next;
}

interface SyncUnit {
  uid: string;
  name: string;
  file: string;
}

/** What `poetics docs sync` would do: it fills gaps and never overwrites a doc comment (ADR 0036). */
export interface DocsSyncPlan {
  /** Units with stored docs and no doc comment: the docs are written as one. */
  write: Array<SyncUnit & { docs: string }>;
  /** Units whose stored docs and doc comment differ, left for a person or `poetics_set_docs` to settle. */
  differs: Array<SyncUnit & { stored: string; code: string }>;
  /** Units with stored docs that cannot be written, with what to do first. */
  skipped: Array<SyncUnit & { reason: string }>;
  /** Units whose doc comment already reads as their stored docs. */
  inSync: number;
}

interface Pending {
  entry: SyncUnit & { docs: string };
  target: DocTarget;
}

/** Compares every live unit's stored docs with its doc comment, and checks each comment it would write. */
export async function planDocsSync(root: string, config: PoeticsConfig): Promise<DocsSyncPlan> {
  const plan: DocsSyncPlan = { write: [], differs: [], skipped: [], inSync: 0 };
  const pending = await pendingWrites(root, config, plan);
  for (const [file, writes] of pending) {
    const text = await readFile(join(root, file), "utf8");
    const { failed } = applyAll(typescriptOf(root, config), text, writes);
    for (const { entry } of writes) {
      const reason = failed.get(entry.uid);
      if (reason) plan.skipped.push({ uid: entry.uid, name: entry.name, file: entry.file, reason });
      else plan.write.push(entry);
    }
  }
  const byUid = (a: SyncUnit, b: SyncUnit) => (a.uid < b.uid ? -1 : 1);
  plan.write.sort(byUid);
  plan.skipped.sort(byUid);
  return plan;
}

/** Writes the doc comments `plan` lists, one file at a time. Returns how many were written. */
export async function applyDocsSync(root: string, config: PoeticsConfig, plan: DocsSyncPlan): Promise<number> {
  const wanted = new Set(plan.write.map((entry) => entry.uid));
  const pending = await pendingWrites(root, config, { write: [], differs: [], skipped: [], inSync: 0 });
  let written = 0;
  for (const [file, writes] of pending) {
    const mine = writes.filter(({ entry }) => wanted.has(entry.uid));
    if (mine.length === 0) continue;
    const path = join(root, file);
    const text = await readFile(path, "utf8");
    const result = applyAll(typescriptOf(root, config), text, mine);
    if (result.text !== text) await writeFile(path, result.text);
    written += mine.length - result.failed.size;
  }
  return written;
}

/** The doc comments to write, by file; fills in `plan`'s differences, skips and units in sync. */
async function pendingWrites(root: string, config: PoeticsConfig, plan: DocsSyncPlan): Promise<Map<string, Pending[]>> {
  const { parseable } = await filesInScope(root, config);
  const typescript = typescriptOf(root, config);
  const code = new Map(indexWith(adaptersFor(root, config), parseable).map((unit) => [place(unit.span.file, unit.name, unit.kind === "type"), unit]));
  const units = (await readUnitFiles(storePaths(root))).map(parseUnit).sort((a, b) => (a.uid < b.uid ? -1 : 1));
  const pending = new Map<string, Pending[]>();
  for (const unit of units) {
    if (isRemoved(unit) || unit.docs === undefined || unit.docs.trim() === "") continue;
    const where = { uid: unit.uid, name: unit.name, file: unit.location.file };
    // By the unit's own name, as poetics index matches.
    const at: AdaptedUnit | undefined = code.get(place(unit.location.file, unit.name, unit.kind === "type"));
    if (!at) plan.skipped.push({ ...where, reason: `no ${unit.kind} ${unit.name} in ${unit.location.file} that the indexer can read` });
    else if (at.docs !== undefined && at.docs.trim() !== "") {
      if (normal(at.docs) === normal(unit.docs)) plan.inSync++;
      else plan.differs.push({ ...where, stored: unit.docs, code: at.docs });
    } else if (!typescript.reads(at.span.file)) {
      plan.skipped.push({ ...where, reason: "only files the TypeScript adapter reads (.ts, .tsx, .svelte) can have their doc comments written" });
    } else if (docsOutdated(unit)) {
      plan.skipped.push({ ...where, reason: "its docs were written against an earlier interface; rewrite them with poetics_set_docs" });
    } else {
      const list = pending.get(at.span.file) ?? [];
      list.push({ entry: { ...where, docs: unit.docs }, target: at });
      pending.set(at.span.file, list);
    }
  }
  return pending;
}

/**
 * Writes each pending comment into `text`, last declaration first so earlier
 * spans stay where the indexer found them. A comment that cannot be written is
 * left out, with why, and the rest still go in.
 */
function applyAll(typescript: CodeAdapter, text: string, writes: readonly Pending[]): { text: string; failed: Map<string, string> } {
  const failed = new Map<string, string>();
  let next = text;
  for (const { entry, target } of [...writes].sort((a, b) => b.target.span.start - a.target.span.start)) {
    try {
      next = checkedDocComment(typescript, next, target, entry.docs);
    } catch (error) {
      failed.set(entry.uid, (error as Error).message);
    }
  }
  return { text: next, failed };
}

function place(file: string, name: string, isType: boolean): string {
  return `${file}#${name}#${isType ? "type" : "value"}`;
}

/** The dry-run or result text of `poetics docs sync`. */
export function formatDocsSync(plan: DocsSyncPlan, written?: number): string {
  const lines = [
    ...plan.write.map((e) => `${written === undefined ? "would write" : "wrote"}: ${e.file}#${e.name} (${e.uid})`),
    ...plan.differs.map((e) => `differs: ${e.file}#${e.name} (${e.uid}): the doc comment is not the stored docs; settle it with poetics_set_docs, or leave it`),
    ...plan.skipped.map((e) => `skipped: ${e.file}#${e.name} (${e.uid}): ${e.reason}`),
  ];
  const verb = written === undefined ? `Would write ${plan.write.length}` : `Wrote ${written}`;
  lines.push(`${verb} doc comment(s); ${plan.differs.length} differ; ${plan.skipped.length} skipped; ${plan.inSync} in sync.`);
  return lines.join("\n");
}
