// Writes a unit's docs into its doc comment, so the code and the store agree
// (ADR 0035): a TSDoc block above a declaration, or a Svelte component's
// <!-- @component --> comment. The file is read back with the adapter that read
// it, and the write undone unless the adapter reads the docs given.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PoeticsConfig } from "@poetics/store";
import { adaptersFor, readTextsWith } from "./adapters.ts";
import type { AdaptedUnit } from "./adapters.ts";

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
  const typescript = adaptersFor(root, config).find((adapter) => adapter.name === "typescript")!;
  if (!typescript.reads(file)) throw new Error(`Cannot write docs in ${file}: only files the TypeScript adapter reads (.ts, .tsx, .svelte) can have their doc comments written`);
  const path = join(root, file);
  const text = await readFile(path, "utf8");
  const next = withDocComment(text, target, docs);
  const read = readTextsWith([typescript], [{ path: file, text: next }])
    .get(file)
    ?.find((unit) => unit.key === target.key);
  if (normal(read?.docs) !== normal(docs)) {
    throw new Error(`Cannot write docs for ${target.key}: the doc comment would read back as ${JSON.stringify(read?.docs ?? "")}, not the docs given`);
  }
  if (next !== text) await writeFile(path, next);
}
