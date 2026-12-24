// Whether a unit is verified: what the recorded test runs say about the code as it is now (ADR 0040, ADR 0041).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileHash } from "@poetics/core";
import type { Evidence, Hash, TestLink, Uid, Unit } from "@poetics/core";
import { createValidator, loadBundledSchemaSet, parseEvidence, readEvidenceFiles, storePaths } from "@poetics/store";
import { closureHashesOf } from "./code.ts";
import type { CodeView } from "./code.ts";

/** The hashes evidence is compared with: the code, test files and lockfile as they are now. */
export interface CurrentHashes {
  closures: ReadonlyMap<Uid, Hash>;
  /** Undefined when there is no such file. */
  fileHashOf(file: string): Hash | undefined;
}

/** What the recorded runs say about a unit. `changed` says what differs from the newest run that covered it. */
export type Verification =
  | { state: "verified"; evidence: Uid }
  | { state: "failing"; evidence: Uid; file: string; test: string }
  | { state: "stale"; evidence: Uid; changed: string[] }
  | { state: "none" };

/**
 * Whether a test in `file` is one `link` names. A link may give the test's own name, without the
 * describe blocks before it. A result named after the file itself (it did not load) is about every test in it.
 */
export function linkCovers(link: TestLink, file: string, test: string): boolean {
  if (link.file !== file) return false;
  return link.name === undefined || test === file || test === link.name || test.endsWith(` > ${link.name}`);
}

/**
 * A unit's state from `evidence`, newest first. Only results against the current closure, test file and
 * lockfile count, and only each test's newest: a failure outweighs another test's pass, and within one
 * run a test that both failed and passed (a retry, or two projects) counts as failed.
 */
export function verificationOf(unit: Unit, evidence: readonly Evidence[], now: CurrentHashes): Verification {
  const links = unit.tests ?? [];
  const settled = new Set<string>();
  const loaded = new Set<string>();
  let failing: Verification | undefined;
  let passing: Verification | undefined;
  let stale: Verification | undefined;
  for (const run of evidence) {
    const ran = run.units[unit.uid];
    if (!ran) continue;
    const runChanged = changedSince(run, unit.uid, now);
    for (const { file, hash, tests } of run.testFiles) {
      const results = tests.filter((test) => test.outcome !== "skipped" && links.some((link) => linkCovers(link, file, test.name)));
      if (results.length === 0) continue;
      const changed = now.fileHashOf(file) === hash ? runChanged : [...runChanged, file];
      if (changed.length > 0) {
        stale ??= { state: "stale", evidence: run.id, changed };
        continue;
      }
      const failed = new Set(results.filter((test) => test.outcome === "failed").map((test) => test.name));
      for (const { name } of results) {
        // A later run that got as far as a test shows that the file loads again.
        if (settled.has(`${file}\0${name}`) || (name === file && loaded.has(file))) continue;
        if (failed.has(name)) failing ??= { state: "failing", evidence: run.id, file, test: name };
        else passing ??= { state: "verified", evidence: run.id };
      }
      for (const { name } of results) settled.add(`${file}\0${name}`);
      loaded.add(file);
    }
  }
  return failing ?? passing ?? stale ?? { state: "none" };
}

/** What a run rests on, for one unit, that differs now, in words for a message. The test files are the caller's to compare. */
function changedSince(run: Evidence, uid: Uid, now: CurrentHashes): string[] {
  return [
    ...(now.closures.get(uid) === run.units[uid]?.closureHash ? [] : ["its code or code it may depend on"]),
    ...(now.fileHashOf(run.lockfile.file) === run.lockfile.hash ? [] : [run.lockfile.file]),
  ];
}

/** Whether a run says nothing about the code as it is now: every unit it covered, every test file or the lockfile has changed. */
export function isStale(run: Evidence, now: CurrentHashes): boolean {
  return (
    now.fileHashOf(run.lockfile.file) !== run.lockfile.hash ||
    !run.testFiles.some(({ file, hash }) => now.fileHashOf(file) === hash) ||
    !Object.entries(run.units).some(([uid, ran]) => now.closures.get(uid) === ran.closureHash)
  );
}

/** The store's evidence, newest first. Invalid files are left out, since checkStore reports them and they must not verify anything. */
export async function readEvidence(root: string): Promise<Evidence[]> {
  return (await readEvidenceRuns(root)).runs.map((run) => run.evidence);
}

/** The evidence in the store, or in `dir`, with the file each run is in, newest first, and the files that are not valid evidence. */
export async function readEvidenceRuns(root: string, dir?: string): Promise<{ runs: Array<{ file: string; evidence: Evidence }>; invalid: string[] }> {
  const files = await readEvidenceFiles({ ...storePaths(root), ...(dir === undefined ? {} : { evidence: dir }) });
  if (files.length === 0) return { runs: [], invalid: [] };
  const validator = createValidator(await loadBundledSchemaSet());
  const runs: Array<{ file: string; evidence: Evidence }> = [];
  const invalid: string[] = [];
  for (const file of files) {
    let evidence: Evidence | undefined;
    try {
      evidence = parseEvidence(file);
    } catch {
      // Not JSON.
    }
    if (evidence !== undefined && validator.evidence(evidence).valid) runs.push({ file: file.relativePath, evidence });
    else invalid.push(file.relativePath);
  }
  // Ids are ULIDs, so they sort by when the run was recorded.
  runs.sort((a, b) => (a.evidence.id < b.evidence.id ? 1 : -1));
  return { runs, invalid };
}

/** The working tree's hashes: closures from `view`, which must hold all the code in scope, and files read as asked for. */
export function currentHashes(root: string, view: Pick<CodeView, "byUid" | "untracked" | "outside">): CurrentHashes {
  const closures = closureHashesOf(view);
  const files = new Map<string, Hash | undefined>();
  return {
    closures,
    fileHashOf(file) {
      if (!files.has(file)) files.set(file, hashFile(join(root, file)));
      return files.get(file);
    },
  };
}

function hashFile(path: string): Hash | undefined {
  try {
    return fileHash(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}
