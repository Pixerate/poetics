// Which tests a change needs, and running them (ADR 0040, ADR 0042). Poetics chooses the files; the
// project's own command runs them.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { impactOf, isRemoved } from "@poetics/core";
import type { Uid } from "@poetics/core";
import { createMatcher, isParseable, parseUnit, readUnitFiles, storePaths, typescriptReads } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";
import { codeView } from "./code.ts";
import { declarationsOf } from "./declarations.ts";
import { changesSince, showAt } from "./git.ts";
import { affectsNoTest, isTestFile } from "./tree.ts";

/** The tests a change needs. With any reason in `whole`, that is every test, and `files` is empty. */
export interface TestPlan {
  base: string;
  /** Code files in scope that changed. */
  changedCode: string[];
  /** Units the change may affect: those in changed files, and all that depend on them. */
  reached: number;
  /** Test files to run, sorted. */
  files: string[];
  /** For each of `files`, the changed files it is there for, sorted. */
  via: Record<string, string[]>;
  /** Why the affected tests cannot be told apart from the rest. */
  whole: string[];
  /** Units not reached that have uses the indexer could not resolve, so may be callers it missed. */
  unresolvedElsewhere: number;
}

/**
 * The tests linked to every unit in a changed file and every unit that depends on one, plus the
 * test files that changed. A whole file counts, since an edit to its private code is in no unit's hash.
 */
export async function planTests(root: string, since: string, config: PoeticsConfig): Promise<TestPlan> {
  const { base, changes } = changesSince(root, since);
  const units = (await readUnitFiles(storePaths(root))).map(parseUnit);
  const linked = new Set(units.flatMap((unit) => (unit.tests ?? []).map((test) => test.file)));
  const inScope = createMatcher(config.include, config.exclude ?? []);
  const ignored = affectsNoTest(config);
  const isCode = (path: string) => inScope(path) && isParseable(path, config.adapters);

  const files = new Map<string, Set<string>>();
  const add = (test: string, via: string) => files.set(test, (files.get(test) ?? new Set()).add(via));
  const whole: string[] = [];
  const code = new Set<string>();
  for (const { status, path, from } of changes) {
    for (const side of from === undefined ? [path] : [path, from]) {
      if (isCode(side)) code.add(side);
      else if (linked.has(side) || isTestFile(side)) add(side, side);
      // The store's own records change with every change; its config decides what is indexed.
      else if (!ignored(side)) whole.push(`${side} changed, and nothing says which tests use it`);
    }
    // A new or deleted file can only matter through code that changed to use it, or to stop.
    if (status === "A" || status === "D" || !isCode(path) || !typescriptReads(path, config.adapters)) continue;
    const before = showAt(root, base, from ?? path);
    if (before === undefined) continue;
    const after = readFileSync(join(root, path), "utf8");
    // As the adapters read each text, not as the store records it, so a new or renamed unit still counts as one.
    const names = [before, after].flatMap((text) => declarationsOf(root, config, [{ path, text }]).flatMap((unit) => [unit.name, unit.exportedAs ?? unit.name]));
    const reason = outsideUnits(path, before, after, new Set(names));
    if (reason) whole.push(`${path}: ${reason}`);
  }

  const reached = new Set<Uid>();
  let unresolvedElsewhere = 0;
  if (code.size > 0) {
    const view = await codeView(root, units);
    const byUid = new Map(units.map((unit) => [unit.uid, unit]));
    const testsOf = (uid: Uid) => (byUid.get(uid)?.tests ?? []).map((test) => test.file);
    for (const file of code) {
      const own = units.filter((unit) => unit.location.file === file);
      // The live graph has no edges to code that has gone, so its callers come from what was recorded.
      const gone = new Set(own.filter((unit) => !view.byUid.has(unit.uid)).map((unit) => unit.uid));
      const callers = gone.size === 0 ? [] : units.filter((unit) => !isRemoved(unit) && Object.keys(unit.versions.at(-1)?.deps ?? {}).some((uid) => gone.has(uid)));
      const hit = impactOf(view.graph, [...own, ...callers].map((unit) => unit.uid)).map((entry) => entry.uid);
      const tests = hit.flatMap(testsOf);
      if (own.some((unit) => !isRemoved(unit)) && tests.length === 0) whole.push(`${file}: no linked test reaches it`);
      for (const uid of hit) reached.add(uid);
      for (const test of tests) add(test, file);
    }
    const unresolved = new Set(view.graph.unresolved.map((use) => use.from));
    const reachedUnresolved = [...unresolved].filter((uid) => reached.has(uid));
    if (reachedUnresolved.length > 0) whole.push(`${nameList(reachedUnresolved.map((uid) => byUid.get(uid)!.name))} may depend on code the indexer could not resolve`);
    unresolvedElsewhere = unresolved.size - reachedUnresolved.length;
  }
  const found = whole.length > 0 ? [] : [...files.keys()].filter((file) => existsSync(join(root, file))).sort();
  return {
    base,
    changedCode: [...code].sort(),
    reached: reached.size,
    files: found,
    via: Object.fromEntries(found.map((file) => [file, [...files.get(file)!].sort()])),
    whole: [...new Set(whole)].sort(),
    unresolvedElsewhere,
  };
}

/**
 * Why a change to a file may affect code the graph does not know of, if it may. An exported constant
 * or class is no unit, so nothing records who uses it. Imports and re-exports are left out: the units
 * using an import are in this file, and the indexer follows re-exports. `units` are the units' names in either text.
 */
export function outsideUnits(file: string, before: string, after: string, units: ReadonlySet<string>): string | undefined {
  if (file.endsWith(".svelte")) return /<script[^>]*\bmodule\b/.test(before + after) ? "a module script's exports are not all units" : undefined;
  const [was, is] = [before, after].map((text) => restOf(file, text, units));
  if (was!.text === is!.text) return undefined;
  const exported = [...new Set([...was!.exported, ...is!.exported])];
  if (exported.length > 0) return `it exports ${nameList(exported)}, which ${exported.length === 1 ? "is not a unit" : "are not units"}, and code outside its units changed`;
  return units.size === 0 ? "it has no units" : undefined;
}

/** A file's top-level code outside its units, without comments, and the names that code exports. */
function restOf(file: string, text: string, units: ReadonlySet<string>): { text: string; exported: string[] } {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const printer = ts.createPrinter({ removeComments: true });
  const rest: string[] = [];
  const exported: string[] = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) || (ts.isExportDeclaration(statement) && statement.moduleSpecifier)) continue;
    const names = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.map((declaration) => declaration.name.getText(source))
      : [ts.isExportAssignment(statement) ? "default" : ((statement as { name?: ts.Node }).name?.getText(source) ?? "default")];
    const isExport = ts.isExportAssignment(statement) || (ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true);
    if (isExport && names.every((name) => units.has(name))) continue;
    if (isExport) exported.push(...names.filter((name) => !units.has(name)));
    // `export { a, b as c }` of this file's own declarations.
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      exported.push(...statement.exportClause.elements.map((e) => (e.propertyName ?? e.name).getText(source)).filter((name) => !units.has(name)));
    }
    rest.push(printer.printNode(ts.EmitHint.Unspecified, statement, source));
  }
  return { text: rest.join("\n"), exported };
}

function nameList(names: readonly string[]): string {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

/** Whether the plan leaves nothing to run. */
export function hasTests(plan: TestPlan): boolean {
  return plan.whole.length > 0 || plan.files.length > 0;
}

export function formatTestPlan(plan: TestPlan, since: string): string {
  const head = `Poetics test since ${since} (${plan.base.slice(0, 7)}): ${plan.changedCode.length} code file(s) changed, reaching ${plan.reached} unit(s)`;
  if (plan.whole.length > 0) return [`${head}. The whole suite is needed:`, ...plan.whole.map((reason) => `  ${reason}`)].join("\n");
  if (plan.files.length === 0) return `${head}. No tests to run.`;
  return [
    `${head}; ${plan.files.length} test file(s):`,
    ...plan.files.map((file) => `  ${file}`),
    ...(plan.unresolvedElsewhere > 0 ? [`${plan.unresolvedElsewhere} other unit(s) have uses the indexer could not resolve; any that call this code are not covered.`] : []),
  ].join("\n");
}

/**
 * Runs `command` from the repository root without a shell, with the plan's files as its last arguments,
 * or none for the whole suite. Its output goes to this process's, or all to stderr with `quiet`. `env` is added to this process's environment.
 */
export function runTests(root: string, command: readonly string[], plan: Pick<TestPlan, "files">, options: { quiet?: boolean; env?: Record<string, string> } = {}): Promise<number> {
  const [program, ...args] = command;
  return new Promise((resolve, reject) => {
    const child = spawn(program!, [...args, ...plan.files], { cwd: root, env: { ...process.env, ...options.env }, stdio: options.quiet ? ["ignore", 2, 2] : "inherit" });
    child.on("error", (error) => reject(new Error(`could not run ${program}: ${error.message}`)));
    // Killed by a signal, it has no exit code, and did not pass.
    child.on("close", (code) => resolve(code ?? 1));
  });
}
