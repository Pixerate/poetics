// Which test files are a unit's own (ADR 0048): the one beside it that names it, or, for a project that keeps
// its tests elsewhere, those of the same package that use it. A Rust file can hold its own tests (ADR 0058).
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { filesInScope, typescriptReads } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";
import type { CodeAdapter } from "./adapters.ts";
import { isTestFile, mayHoldTests } from "./tree.ts";

/** A unit to find tests for, by where its code is now. */
export interface TestedUnit {
  key: string;
  file: string;
  name: string;
  exportedAs?: string;
  /** Whether a test file is worth linking to this unit; every one when absent. */
  accepts?: (test: string) => boolean;
}

/** The test files to link to each of `units`, by unit key, sorted. A unit with none has no entry. */
export async function findTests(root: string, config: PoeticsConfig, adapters: readonly CodeAdapter[], files: readonly string[], units: readonly TestedUnit[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const elsewhere: TestedUnit[] = [];
  for (const unit of units) {
    const beside = siblingTest(root, unit.file, unit.name);
    if (beside === undefined) elsewhere.push(unit);
    else if (unit.accepts?.(beside) ?? true) out.set(unit.key, [beside]);
  }
  if (elsewhere.length === 0) return out;

  const { parseable } = await filesInScope(root, { include: ["**/*"], ...(config.adapters ? { adapters: config.adapters } : {}) });
  const packageOf = packageFinder(root);
  const texts = new Map<string, string>();
  const text = (file: string) => {
    if (!texts.has(file)) texts.set(file, readFileSync(join(root, file), "utf8"));
    return texts.get(file)!;
  };
  const tests = parseable.filter((file) => isTestFile(file) || (file.endsWith(".rs") && mayHoldTests(file, text(file))));
  const adapterOf = (file: string) => adapters.find((adapter) => adapter.reads(file));
  // Resolving uses takes the checker, so only tests that could count are given to it. A default export goes by
  // any name where it is imported, and other languages' unit names, such as `Cart.add(_:)`, are not how code writes them.
  const candidates = new Map<string, TestedUnit[]>();
  for (const unit of elsewhere) {
    const adapter = adapterOf(unit.file);
    for (const test of tests) {
      if (adapterOf(test) !== adapter) continue;
      if (packageOf(test) !== packageOf(unit.file) || !(unit.accepts?.(test) ?? true)) continue;
      if (typescriptReads(test, config.adapters) && unit.exportedAs !== "default" && !text(test).includes(unit.exportedAs ?? unit.name)) continue;
      candidates.set(test, [...(candidates.get(test) ?? []), unit]);
    }
  }
  // Tests in the unit's own file come first, so they are asked about even when their link is there already.
  const own = new Set(tests.filter((test) => !isTestFile(test)));
  for (const unit of new Set([...candidates.values()].flat())) {
    if (own.has(unit.file) && !candidates.get(unit.file)?.includes(unit)) candidates.set(unit.file, [...(candidates.get(unit.file) ?? []), unit]);
  }
  if (candidates.size === 0) return out;
  for (const adapter of adapters) {
    const mine = [...candidates.keys()].filter((test) => adapter.reads(test));
    if (!adapter.usedBy || mine.length === 0) continue;
    const used = adapter.usedBy(mine, files.filter((file) => adapter.reads(file)));
    for (const test of mine) {
      for (const unit of candidates.get(test)!) {
        if (!used.get(test)?.has(unit.key) || !(unit.accepts?.(test) ?? true)) continue;
        if (test !== unit.file && own.has(unit.file) && used.get(unit.file)?.has(unit.key)) continue;
        out.set(unit.key, [...(out.get(unit.key) ?? []), test].sort());
      }
    }
  }
  return out;
}

/** The test file beside `file` (`a.ts` -> `a.test.ts`, `A.svelte` -> `A.test.ts`) when it exists and names `name`. */
function siblingTest(root: string, file: string, name: string): string | undefined {
  const test = file.endsWith(".svelte") ? file.replace(/\.svelte$/, ".test.ts") : file.replace(/\.(tsx?|mts|cts)$/, ".test.$1");
  if (test === file || !existsSync(join(root, test))) return undefined;
  return readFileSync(join(root, test), "utf8").includes(name) ? test : undefined;
}

/** The directory of the nearest package.json above a file, or Package.swift for Swift or Cargo.toml for Rust, or the root. */
function packageFinder(root: string): (file: string) => string {
  const known = new Map<string, string>();
  const of = (dir: string, manifest: string): string => {
    const at = `${dir}/${manifest}`;
    if (!known.has(at)) known.set(at, dir === "." || existsSync(join(root, at)) ? dir : of(posix.dirname(dir), manifest));
    return known.get(at)!;
  };
  return (file) => of(posix.dirname(file), file.endsWith(".swift") ? "Package.swift" : file.endsWith(".rs") ? "Cargo.toml" : "package.json");
}
