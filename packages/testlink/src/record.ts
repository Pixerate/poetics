// Turns a finished run into an evidence file, or says why it did not (ADR 0040).
import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { closureHashesOf, codeView, treeHash } from "@poetics/cli";
import { fileHash, mintUid } from "@poetics/core";
import type { Actor, Evidence, EvidenceTool, Hash } from "@poetics/core";
import { createEvidence, createValidator, filesInScope, loadBundledSchemaSet, parseUnit, readConfig, readUnitFiles, storePaths } from "@poetics/store";
import { unitsCovered } from "./outcomes.ts";
import type { FileOutcomes } from "./outcomes.ts";

const LOCKFILES = ["pnpm-lock.yaml", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "bun.lock"];

/** The files a run's evidence rests on, hashed: the code in scope, the test files and the lockfile. */
export interface Snapshot {
  lockfile: string;
  testFiles: readonly string[];
  hashes: ReadonlyMap<string, Hash>;
  /** Undefined when it cannot be known. */
  tree: Hash | undefined;
}

/** Why a run was not recorded. Expected, unlike an error, and shown to the person as it is. */
export class NotRecorded extends Error {}

/** The nearest folder at or above `from` that has a Poetics store. */
export async function findRoot(from: string): Promise<string | undefined> {
  for (let dir = from; ; dir = dirname(dir)) {
    if (await exists(storePaths(dir).config)) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

/** The lockfile at `root`, for whichever package manager wrote it. */
export async function findLockfile(root: string): Promise<string | undefined> {
  for (const name of LOCKFILES) if (await exists(join(root, name))) return name;
  return undefined;
}

/** Hashes everything a run's evidence rests on, as it is now. `testFiles` and `lockfile` are relative to `root`. */
export async function takeSnapshot(root: string, testFiles: readonly string[], lockfile: string): Promise<Snapshot> {
  const config = await readConfig(root);
  const { parseable } = await filesInScope(root, config);
  const files = [...new Set([...parseable, ...testFiles, lockfile])].sort();
  const hashes = await Promise.all(
    files.map(async (file): Promise<[string, Hash] | undefined> => {
      const text = await readFile(join(root, file), "utf8").catch(() => undefined);
      return text === undefined ? undefined : [file, fileHash(text)];
    }),
  );
  return { lockfile, testFiles, hashes: new Map(hashes.filter((entry) => entry !== undefined)), tree: await treeHash(root, config) };
}

/** The files added, removed or edited between two snapshots, sorted. */
export function changedFiles(before: Snapshot, after: Snapshot): string[] {
  const files = new Set([...before.hashes.keys(), ...after.hashes.keys()]);
  return [...files].filter((file) => before.hashes.get(file) !== after.hashes.get(file)).sort();
}

/** A finished run: what its tests did, who ran it and with what. */
export interface FinishedRun {
  root: string;
  /** Taken before any test file loaded. */
  before: Snapshot;
  files: readonly FileOutcomes[];
  actor: Actor;
  runner: EvidenceTool;
  runtime: EvidenceTool;
  /** Where to write, when not to the store: poetics evidence recheck reads the results of its own run there. */
  evidenceDir?: string;
}

/**
 * Writes the run's evidence file and returns it. Refuses with `NotRecorded` when no test ran, when
 * no unit is linked to one, or when a file the run rests on changed while it ran: the tests may have
 * loaded either version, so no hash would be true of the run.
 */
export async function recordRun(run: FinishedRun): Promise<Evidence> {
  const { root, before, files, actor, runner, runtime } = run;
  if (!files.some((file) => file.tests.some((test) => test.outcome !== "skipped"))) throw new NotRecorded("no test ran");

  const paths = { ...storePaths(root), ...(run.evidenceDir === undefined ? {} : { evidence: run.evidenceDir }) };
  const units = (await readUnitFiles(paths)).map(parseUnit);
  const covered = unitsCovered(units, files);
  if (covered.length === 0) throw new NotRecorded("no unit is linked to the tests that ran; poetics index links a test beside its unit");

  const view = await codeView(root, units);
  const closures = closureHashesOf(view);
  // After the code was indexed, so an edit made during either is caught.
  const after = await takeSnapshot(root, before.testFiles, before.lockfile);
  const changed = changedFiles(before, after);
  if (changed.length > 0) {
    const more = changed.length > 3 ? ` and ${changed.length - 3} more` : "";
    throw new NotRecorded(`${changed.slice(0, 3).join(", ")}${more} changed during the run; run the tests again`);
  }

  const entries = covered.flatMap((unit) => {
    const code = view.byUid.get(unit.uid);
    return code ? [[unit.uid, { contentHash: code.contentHash, closureHash: closures.get(unit.uid)! }] as const] : [];
  });
  if (entries.length === 0) throw new NotRecorded("no unit linked to the tests that ran has code where the store records it; run poetics index");

  const hashOf = (file: string): Hash => {
    const hash = before.hashes.get(file);
    if (hash === undefined) throw new NotRecorded(`${file} could not be read when the run started`);
    return hash;
  };
  const evidence: Evidence = {
    id: mintUid(),
    actor,
    runner,
    runtime,
    lockfile: { file: before.lockfile, hash: hashOf(before.lockfile) },
    // A test may write files of its own. The run still counts, but not as one on known files.
    ...(before.tree !== undefined && before.tree === after.tree ? { tree: before.tree } : {}),
    testFiles: files.map(({ file, tests }) => ({ file, hash: hashOf(file), tests })),
    units: Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1))),
  };
  await createEvidence({ paths, actor, validator: createValidator(await loadBundledSchemaSet()) }, evidence);
  return evidence;
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}
