// What a Vitest run says, in the terms evidence uses. No I/O, so it is tested without running Vitest.
import { relative, sep } from "node:path";
import { isRemoved } from "@poetics/core";
import type { EvidenceTestFile, TestOutcome, Unit } from "@poetics/core";

/** The parts of Vitest's `TestCase` the reporter reads. */
export interface ReportedTest {
  readonly fullName: string;
  result(): { readonly state: "passed" | "failed" | "skipped" | "pending" };
  diagnostic(): { readonly flaky: boolean } | undefined;
}

/** The parts of Vitest's `TestModule` the reporter reads. */
export interface ReportedModule {
  readonly moduleId: string;
  state(): string;
  readonly children: { allTests(): Iterable<ReportedTest> };
}

/** A test file's outcomes, before its hash is known. */
export type FileOutcomes = Omit<EvidenceTestFile, "hash">;

/** `path` relative to `root` with POSIX separators, as the store writes paths. */
export function repoPath(root: string, path: string): string {
  return relative(root, path).split(sep).join("/");
}

/**
 * Each test file's outcomes, sorted by path. A file run by several Vitest projects is listed once
 * with all its tests. A test that passed only on a retry is listed as failed and as passed. A file
 * that failed without a failing test (it did not load, or a hook threw) gets a failed entry under
 * its own path, so evidence never hides it. A file with no tests is left out.
 */
export function outcomesOf(root: string, modules: Iterable<ReportedModule>): FileOutcomes[] {
  const files = new Map<string, FileOutcomes["tests"]>();
  for (const module of modules) {
    const file = repoPath(root, module.moduleId);
    const tests: FileOutcomes["tests"] = [];
    for (const test of module.children.allTests()) {
      const { state } = test.result();
      // Pending means it never finished, so it shows nothing.
      const outcome: TestOutcome = state === "pending" ? "skipped" : state;
      if (outcome === "passed" && test.diagnostic()?.flaky) tests.push({ name: test.fullName, outcome: "failed" });
      tests.push({ name: test.fullName, outcome });
    }
    if (module.state() === "failed" && !tests.some((test) => test.outcome === "failed")) tests.push({ name: file, outcome: "failed" });
    if (tests.length > 0) files.set(file, [...(files.get(file) ?? []), ...tests]);
  }
  return [...files].map(([file, tests]) => ({ file, tests })).sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** The live units linked to a test that ran: one in a linked file, by name when the link names it. */
export function unitsCovered(units: readonly Unit[], files: readonly FileOutcomes[]): Unit[] {
  const ran = new Map(files.map(({ file, tests }) => [file, tests.filter((test) => test.outcome !== "skipped").map((test) => test.name)]));
  // A link may give the test's own name, without the describe blocks Vitest puts before it.
  const names = (full: string, name: string) => full === name || full.endsWith(` > ${name}`);
  return units.filter(
    (unit) => !isRemoved(unit) && (unit.tests ?? []).some((link) => ran.get(link.file)?.some((full) => link.name === undefined || names(full, link.name))),
  );
}
