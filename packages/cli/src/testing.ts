// Which tests a change needs, and running them (ADR 0040, ADR 0042). Poetics chooses the files; the
// project's own command runs them.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { impactOf, isRemoved } from "@poetics/core";
import type { Uid } from "@poetics/core";
import { commandAdapterFor, commandAdapters, createMatcher, isParseable, parseUnit, readUnitFiles, storePaths, typescriptReads } from "@poetics/store";
import type { CommandAdapterConfig, PoeticsConfig } from "@poetics/store";
import { codeView } from "./code.ts";
import { declarationsOf } from "./declarations.ts";
import { changesSince, showAt } from "./git.ts";
import { hasModuleScript, restOf } from "./rest.ts";
import { affectsNoTest, isTestFile } from "./tree.ts";

/** The tests of one adapter that has a test command of its own (ADR 0054). They all run, for the files or reasons here. */
export interface AdapterTests {
  adapter: string;
  command: readonly string[];
  /** The test files the change needs, sorted. */
  files: string[];
  /** Why the affected tests cannot be told apart from the rest. */
  whole: string[];
}

/**
 * The tests a change needs. `files` and `whole` are for `test.command`: with any reason in `whole`, that is
 * every test it runs, and `files` is empty. `adapters` is for the adapters with a command of their own.
 */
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
  /** The adapters whose own tests the change needs; none is listed that has nothing to run. */
  adapters: AdapterTests[];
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
  // Reasons and tests are kept apart by the command that runs them, so that a change to one language does not run
  // another's. A file no adapter reads, such as a fixture, may matter to them all.
  const own = commandAdapters(config.adapters).filter((entry) => entry.test);
  const whole = new Map<CommandAdapterConfig | undefined, string[]>([undefined, ...own].map((suite) => [suite, []]));
  const suiteOf = (path: string) => own.find((entry) => entry === commandAdapterFor(path, config.adapters));
  const needAll = (path: string, reason: string) => whole.get(suiteOf(path))!.push(reason);
  // A missing test.command still counts when code of its own needs it, so that running nothing for that code is reported.
  const hasMain = Boolean(config.test?.command?.length) || own.length === 0 || units.some((unit) => !isRemoved(unit) && !suiteOf(unit.location.file));
  const everywhere = hasMain ? [undefined, ...own] : own;
  const code = new Set<string>();
  for (const { status, path, from } of changes) {
    for (const side of from === undefined ? [path] : [path, from]) {
      if (isCode(side)) code.add(side);
      else if (linked.has(side) || isTestFile(side)) add(side, side);
      // The store's own records change with every change; its config decides what is indexed.
      else if (!ignored(side)) {
        const reason = `${side} changed, and nothing says which tests use it`;
        if (isParseable(side, config.adapters) && (suiteOf(side) || hasMain)) needAll(side, reason);
        else for (const suite of everywhere) whole.get(suite)!.push(reason);
      }
    }
    // A new or deleted file can only matter through code that changed to use it, or to stop.
    if (status === "A" || status === "D" || !isCode(path) || !typescriptReads(path, config.adapters)) continue;
    const before = showAt(root, base, from ?? path);
    if (before === undefined) continue;
    const after = readFileSync(join(root, path), "utf8");
    // As the adapters read each text, not as the store records it, so a new or renamed unit still counts as one.
    const names = [before, after].flatMap((text) => declarationsOf(root, config, [{ path, text }]).flatMap((unit) => [unit.name, unit.exportedAs ?? unit.name]));
    const reason = outsideUnits(path, before, after, new Set(names));
    if (reason) needAll(path, `${path}: ${reason}`);
  }

  const reached = new Set<Uid>();
  let unresolvedElsewhere = 0;
  if (code.size > 0) {
    const view = await codeView(root, units);
    const byUid = new Map(units.map((unit) => [unit.uid, unit]));
    const testsOf = (uid: Uid) => (byUid.get(uid)?.tests ?? []).map((test) => test.file);
    for (const file of code) {
      const inFile = units.filter((unit) => unit.location.file === file);
      // The live graph has no edges to code that has gone, so its callers come from what was recorded.
      const gone = new Set(inFile.filter((unit) => !view.byUid.has(unit.uid)).map((unit) => unit.uid));
      const callers = gone.size === 0 ? [] : units.filter((unit) => !isRemoved(unit) && Object.keys(unit.versions.at(-1)?.deps ?? {}).some((uid) => gone.has(uid)));
      const hit = impactOf(view.graph, [...inFile, ...callers].map((unit) => unit.uid)).map((entry) => entry.uid);
      const tests = hit.flatMap(testsOf);
      if (inFile.some((unit) => !isRemoved(unit)) && tests.length === 0) needAll(file, `${file}: no linked test reaches it`);
      for (const uid of hit) reached.add(uid);
      for (const test of tests) add(test, file);
    }
    const unresolved = new Set(view.graph.unresolved.map((use) => use.from));
    const reachedUnresolved = [...unresolved].filter((uid) => reached.has(uid));
    for (const [suite, reasons] of whole) {
      const names = reachedUnresolved.map((uid) => byUid.get(uid)!).filter((unit) => suiteOf(unit.location.file) === suite).map((unit) => unit.name);
      if (names.length > 0) reasons.push(`${nameList(names)} may depend on code the indexer could not resolve`);
    }
    unresolvedElsewhere = unresolved.size - reachedUnresolved.length;
  }
  const reasonsFor = (suite: CommandAdapterConfig | undefined) => [...new Set(whole.get(suite)!)].sort();
  const filesFor = (suite: CommandAdapterConfig | undefined) => [...files.keys()].filter((file) => suiteOf(file) === suite && existsSync(join(root, file))).sort();
  const reasons = reasonsFor(undefined);
  const found = reasons.length > 0 ? [] : filesFor(undefined);
  return {
    base,
    changedCode: [...code].sort(),
    reached: reached.size,
    files: found,
    via: Object.fromEntries(found.map((file) => [file, [...files.get(file)!].sort()])),
    whole: reasons,
    adapters: own
      .map((entry) => ({ adapter: entry.name, command: entry.test!.command, files: filesFor(entry), whole: reasonsFor(entry) }))
      .filter((tests) => tests.files.length + tests.whole.length > 0),
    unresolvedElsewhere,
  };
}

/**
 * Why a change to a file may affect code the graph does not know of, if it may. An exported constant
 * or class is no unit, so nothing records who uses it. Imports and re-exports are left out: the units
 * using an import are in this file, and the indexer follows re-exports. `units` are the units' names in either text.
 */
export function outsideUnits(file: string, before: string, after: string, units: ReadonlySet<string>): string | undefined {
  if (file.endsWith(".svelte")) return hasModuleScript(before) || hasModuleScript(after) ? "a module script's exports are not all units" : undefined;
  const [was, is] = [before, after].map((text) => restOf(file, text, units));
  if (was!.text === is!.text) return undefined;
  const exported = [...new Set([...was!.exported, ...is!.exported])];
  if (exported.length > 0) return `it exports ${nameList(exported)}, which ${exported.length === 1 ? "is not a unit" : "are not units"}, and code outside its units changed`;
  return units.size === 0 ? "it has no units" : undefined;
}

function nameList(names: readonly string[]): string {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

/** Whether the plan leaves anything to run. */
export function hasTests(plan: Pick<TestPlan, "files" | "whole" | "adapters">): boolean {
  return needsMain(plan) || plan.adapters.length > 0;
}

/** Whether anything is left for `test.command` itself. */
function needsMain(plan: Pick<TestPlan, "files" | "whole">): boolean {
  return plan.whole.length > 0 || plan.files.length > 0;
}

/** Whether the plan needs `test.command` and the config has none. */
export function lacksCommand(plan: Pick<TestPlan, "files" | "whole">, config: PoeticsConfig): boolean {
  return needsMain(plan) && !config.test?.command?.length;
}

export function formatTestPlan(plan: TestPlan, since: string): string {
  const head = `Poetics test since ${since} (${plan.base.slice(0, 7)}): ${plan.changedCode.length} code file(s) changed, reaching ${plan.reached} unit(s)`;
  const adapters = formatAdapterTests(plan.adapters);
  if (plan.whole.length > 0) return [`${head}. The whole suite is needed:`, ...plan.whole.map((reason) => `  ${reason}`), ...adapters].join("\n");
  if (plan.files.length === 0) return adapters.length > 0 ? [`${head}.`, ...adapters].join("\n") : `${head}. No tests to run.`;
  return [
    `${head}; ${plan.files.length} test file(s):`,
    ...plan.files.map((file) => `  ${file}`),
    ...(plan.unresolvedElsewhere > 0 ? [`${plan.unresolvedElsewhere} other unit(s) have uses the indexer could not resolve; any that call this code are not covered.`] : []),
    ...adapters,
  ].join("\n");
}

/** What each adapter's own command runs, and what for. */
export function formatAdapterTests(adapters: readonly AdapterTests[]): string[] {
  return adapters.flatMap(({ adapter, command, files, whole }) => [`Every ${adapter} test is needed (${command.join(" ")}), for:`, ...[...whole, ...files].map((line) => `  ${line}`)]);
}

/**
 * Runs what a plan needs: `test.command` when it has anything for it, then each adapter's own command, all of them
 * even when one fails. Returns the first exit code that is not 0. `env` is only for `test.command`.
 */
export async function runPlan(root: string, config: PoeticsConfig, plan: Pick<TestPlan, "files" | "whole" | "adapters">, options: { quiet?: boolean; env?: Record<string, string> } = {}): Promise<number> {
  const { env, ...shared } = options;
  let failed = 0;
  if (needsMain(plan)) failed = await runTests(root, config.test!.command!, plan, options);
  for (const { command } of plan.adapters) {
    const code = await runTests(root, command, { files: [] }, shared);
    failed ||= code;
  }
  return failed;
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
