import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileHash } from "@poetics/core";
import { listEvidenceFiles, parseEvidence, readEvidenceFiles, storePaths } from "@poetics/store";
import { changedFiles, findLockfile, findRoot, recordRun, takeSnapshot } from "./record.ts";
import type { FinishedRun } from "./record.ts";
import { PRICE, makeProject, write } from "./test-helpers.ts";

const TEST_FILE = "src/price.test.ts";

const finished = async (root: string, extra: Partial<FinishedRun> = {}): Promise<FinishedRun> => ({
  root,
  before: await takeSnapshot(root, [TEST_FILE], "pnpm-lock.yaml"),
  files: [{ file: TEST_FILE, tests: [{ name: "rounds", outcome: "passed" }] }],
  actor: { kind: "human" },
  runner: { name: "vitest", version: "5.1.2" },
  runtime: { name: "node", version: "24.15.0" },
  ...extra,
});

describe("findRoot and findLockfile", () => {
  it("find the nearest store above a folder and the lockfile beside it", async () => {
    const root = await makeProject();
    expect(await findRoot(join(root, "src", "deep"))).toBe(root);
    expect(await findRoot("/definitely/not/here")).toBeUndefined();
    expect(await findLockfile(root)).toBe("pnpm-lock.yaml");
    expect(await findLockfile(join(root, "src"))).toBeUndefined();
  });
});

describe("takeSnapshot and changedFiles", () => {
  it("cover the code in scope, the test files and the lockfile, and see edits, additions and deletions", async () => {
    const root = await makeProject();
    const before = await takeSnapshot(root, [TEST_FILE], "pnpm-lock.yaml");
    expect([...before.hashes.keys()]).toEqual(["pnpm-lock.yaml", TEST_FILE, "src/price.ts", "src/round.ts"]);
    expect(changedFiles(before, await takeSnapshot(root, [TEST_FILE], "pnpm-lock.yaml"))).toEqual([]);

    await write(root, "pnpm-lock.yaml", "changed\n");
    await write(root, "src/added.ts", "export {};\n");
    await rm(join(root, "src/round.ts"));
    expect(changedFiles(before, await takeSnapshot(root, [TEST_FILE], "pnpm-lock.yaml"))).toEqual(["pnpm-lock.yaml", "src/added.ts", "src/round.ts"]);
  });
});

describe("recordRun", { timeout: 30_000 }, () => {
  it("says which files it ran on in a git repository, unless one no unit covers changed meanwhile", async () => {
    const root = await makeProject();
    expect(await recordRun(await finished(root))).not.toHaveProperty("tree");
    execFileSync("git", ["init", "-q"], { cwd: root });
    const run = await finished(root);
    expect((await recordRun(run)).tree).toBe(run.before.tree);
    expect(run.before.tree).toMatch(/^b3:/);
    await write(root, "fixtures/made-by-a-test.json", "{}\n");
    expect(await recordRun(run)).not.toHaveProperty("tree");
  });

  it("writes to another folder when given one, and not to the store", async () => {
    const root = await makeProject();
    const evidenceDir = await mkdtemp(join(tmpdir(), "poetics-evidence-"));
    const { id } = await recordRun(await finished(root, { evidenceDir }));
    expect(await readdir(evidenceDir)).toEqual([`${id}.json`]);
    expect(await listEvidenceFiles(storePaths(root))).toEqual([]);
  });

  it("writes the run with the hashes of the files and linked units it ran on", async () => {
    const root = await makeProject();
    const evidence = await recordRun(await finished(root));
    expect((await readEvidenceFiles(storePaths(root))).map(parseEvidence)).toEqual([evidence]);
    expect(evidence.lockfile).toEqual({ file: "pnpm-lock.yaml", hash: fileHash("lockfileVersion: '9.0'\n") });
    expect(evidence.testFiles).toMatchObject([{ file: TEST_FILE, tests: [{ name: "rounds", outcome: "passed" }] }]);
    expect(Object.keys(evidence.units)).toEqual([PRICE]);
  });

  it("gives a unit a new closure hash, and the same content hash, when a dependency was edited since", async () => {
    const root = await makeProject();
    const first = await recordRun(await finished(root));
    await write(root, "src/round.ts", "export function round(n: number): number {\n  return Math.floor(n + 0.5);\n}\n");
    const second = await recordRun(await finished(root));
    expect(second.units[PRICE]!.contentHash).toBe(first.units[PRICE]!.contentHash);
    expect(second.units[PRICE]!.closureHash).not.toBe(first.units[PRICE]!.closureHash);
  });

  it("refuses when nothing ran, nothing is linked, or the code changed meanwhile, and writes nothing", async () => {
    const root = await makeProject();
    await expect(recordRun(await finished(root, { files: [{ file: TEST_FILE, tests: [{ name: "rounds", outcome: "skipped" }] }] }))).rejects.toThrow("no test ran");
    await expect(recordRun(await finished(root, { files: [{ file: "src/other.test.ts", tests: [{ name: "x", outcome: "passed" }] }] }))).rejects.toThrow("no unit is linked");

    const run = await finished(root);
    await write(root, "src/round.ts", "export function round(n: number): number {\n  return n;\n}\n");
    await expect(recordRun(run)).rejects.toThrow("src/round.ts changed during the run");
    expect(await listEvidenceFiles(storePaths(root))).toEqual([]);
  });

  it("refuses when the linked unit's code is not where the store says", async () => {
    const root = await makeProject();
    await write(root, "src/price.ts", "export function renamed(): void {}\n");
    await expect(recordRun(await finished(root))).rejects.toThrow("run poetics index");
  });
});
