import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileHash } from "@poetics/core";
import type { Evidence, TestLink, TestOutcome, Unit } from "@poetics/core";
import { codeView } from "./code.ts";
import { unitFor, write, writeUnitFile } from "./test-helpers.ts";
import { currentHashes, isStale, linkCovers, readEvidence, readEvidenceRuns, verificationOf } from "./verification.ts";
import type { CurrentHashes } from "./verification.ts";

const UID = "01JB8K0000000000000000000A";
const UID_B = "01JB8K0000000000000000000B";
const RUN_1 = "01JB8K0000000000000000001A";
const RUN_2 = "01JB8K0000000000000000002A";
const TEST = "src/a.test.ts";
const NOW: CurrentHashes = {
  closures: new Map([[UID, fileHash("closure")]]),
  fileHashOf: (file) => (file === "gone.test.ts" ? undefined : fileHash(file)),
};

type Results = Array<[name: string, outcome: TestOutcome]>;
function run(id: string, results: Results, change: { closure?: string; test?: string; lockfile?: string; file?: string } = {}): Evidence {
  const file = change.file ?? TEST;
  return {
    id,
    actor: { kind: "human" },
    runner: { name: "vitest", version: "5.0.0" },
    runtime: { name: "node", version: "24.15.0" },
    lockfile: { file: "pnpm-lock.yaml", hash: fileHash(change.lockfile ?? "pnpm-lock.yaml") },
    testFiles: [{ file, hash: fileHash(change.test ?? file), tests: results.map(([name, outcome]) => ({ name, outcome })) }],
    units: { [UID]: { contentHash: fileHash("content"), closureHash: fileHash(change.closure ?? "closure") } },
  };
}
const unit = (tests: TestLink[] = [{ file: TEST, via: "static" }]): Unit => unitFor(UID, "a", "", { tests });

describe("linkCovers", () => {
  it("covers every test in the file, or the one it names with or without its describe blocks", () => {
    const named: TestLink = { file: TEST, name: "on sale", via: "explicit" };
    expect(linkCovers({ file: TEST, via: "static" }, TEST, "anything")).toBe(true);
    expect(linkCovers(named, TEST, "on sale")).toBe(true);
    expect(linkCovers(named, TEST, "price > on sale")).toBe(true);
    expect(linkCovers(named, TEST, "not on sale")).toBe(false);
    expect(linkCovers(named, "src/b.test.ts", "on sale")).toBe(false);
  });

  it("covers a named test by the entry of a file that did not load", () => {
    expect(linkCovers({ file: TEST, name: "on sale", via: "explicit" }, TEST, TEST)).toBe(true);
  });
});

describe("verificationOf", () => {
  it("is verified by a pass against the current closure, test file and lockfile", () => {
    expect(verificationOf(unit(), [run(RUN_1, [["works", "passed"]])], NOW)).toEqual({ state: "verified", evidence: RUN_1 });
  });

  it("is stale when the closure, the test file or the lockfile has changed, and says which", () => {
    const state = (change: Parameters<typeof run>[2]) => verificationOf(unit(), [run(RUN_1, [["works", "passed"]], change)], NOW);
    expect(state({ closure: "old" })).toEqual({ state: "stale", evidence: RUN_1, changed: ["its code or code it may depend on"] });
    expect(state({ test: "old" })).toEqual({ state: "stale", evidence: RUN_1, changed: [TEST] });
    expect(state({ lockfile: "old" })).toEqual({ state: "stale", evidence: RUN_1, changed: ["pnpm-lock.yaml"] });
  });

  it("is stale when the test file is gone", () => {
    const gone = unit([{ file: "gone.test.ts", via: "static" }]);
    expect(verificationOf(gone, [run(RUN_1, [["works", "passed"]], { file: "gone.test.ts" })], NOW)).toMatchObject({ state: "stale", changed: ["gone.test.ts"] });
  });

  it("is none with no run, only skipped tests, no link to the test, or a run that did not cover the unit", () => {
    const none = { state: "none" };
    const passed = run(RUN_1, [["works", "passed"]]);
    expect(verificationOf(unit(), [], NOW)).toEqual(none);
    expect(verificationOf(unit(), [run(RUN_1, [["works", "skipped"]])], NOW)).toEqual(none);
    expect(verificationOf(unit([{ file: "src/b.test.ts", via: "static" }]), [passed], NOW)).toEqual(none);
    expect(verificationOf(unitFor(UID_B, "b", ""), [passed], NOW)).toEqual(none);
  });

  it("is failing when any linked test fails, even if another passes (ADR 0041)", () => {
    const evidence = [run(RUN_1, [["works", "passed"], ["breaks", "failed"]])];
    expect(verificationOf(unit(), evidence, NOW)).toEqual({ state: "failing", evidence: RUN_1, file: TEST, test: "breaks" });
    expect(verificationOf(unit([{ file: TEST, name: "works", via: "explicit" }]), evidence, NOW)).toMatchObject({ state: "verified" });
  });

  it("takes each test's newest result, so a later partial run does not hide a failure", () => {
    const old = run(RUN_1, [["one", "failed"], ["two", "failed"]]);
    expect(verificationOf(unit(), [run(RUN_2, [["one", "passed"], ["two", "passed"]]), old], NOW)).toEqual({ state: "verified", evidence: RUN_2 });
    expect(verificationOf(unit(), [run(RUN_2, [["one", "passed"], ["two", "skipped"]]), old], NOW)).toMatchObject({ state: "failing", evidence: RUN_1, test: "two" });
    expect(verificationOf(unit(), [run(RUN_2, [["one", "failed"]]), run(RUN_1, [["one", "passed"]])], NOW)).toMatchObject({ state: "failing", evidence: RUN_2 });
  });

  it("counts a test that both failed and passed in one run as failing, whichever came first", () => {
    for (const outcomes of [["failed", "passed"], ["passed", "failed"]] as TestOutcome[][]) {
      expect(verificationOf(unit(), [run(RUN_1, outcomes.map((o) => ["flaky", o]))], NOW)).toMatchObject({ state: "failing", test: "flaky" });
    }
  });

  it("is failing after a file did not load, until a later run gets as far as its tests", () => {
    const broken = run(RUN_2, [[TEST, "failed"]]);
    expect(verificationOf(unit(), [broken, run(RUN_1, [["works", "passed"]])], NOW)).toMatchObject({ state: "failing", test: TEST });
    expect(verificationOf(unit(), [run("01JB8K0000000000000000003A", [["works", "passed"]]), broken], NOW)).toMatchObject({ state: "verified" });
  });

  it("ignores a stale failure when a fresh pass exists", () => {
    expect(verificationOf(unit(), [run(RUN_2, [["works", "failed"]], { closure: "other" }), run(RUN_1, [["works", "passed"]])], NOW)).toMatchObject({ state: "verified" });
  });
});

describe("isStale", () => {
  it("is true once the lockfile, every test file or every closure has changed", () => {
    expect(isStale(run(RUN_1, []), NOW)).toBe(false);
    for (const change of [{ closure: "old" }, { test: "old" }, { lockfile: "old" }]) expect(isStale(run(RUN_1, [], change), NOW)).toBe(true);
  });
});

describe("readEvidence", () => {
  it("is newest first, and leaves out files that are not valid evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-evidence-"));
    expect(await readEvidence(root)).toEqual([]);
    const save = (name: string, value: unknown) => write(root, `.poetics/evidence/${name}.json`, JSON.stringify(value));
    const [first, second] = [run(RUN_1, [["works", "passed"]]), run(RUN_2, [["works", "passed"]])];
    await save(RUN_1, first);
    await save(RUN_2, second);
    const { lockfile: _lockfile, ...invalid } = run("01JB8K0000000000000000003A", [["works", "passed"]]);
    await save(invalid.id, invalid);
    await write(root, ".poetics/evidence/01JB8K0000000000000000004A.json", "{");
    expect(await readEvidence(root)).toEqual([second, first]);
    expect(await readEvidenceRuns(root)).toEqual({
      runs: [{ file: `.poetics/evidence/${RUN_2}.json`, evidence: second }, { file: `.poetics/evidence/${RUN_1}.json`, evidence: first }],
      invalid: [`.poetics/evidence/${invalid.id}.json`, ".poetics/evidence/01JB8K0000000000000000004A.json"],
    });
    await write(root, `elsewhere/${RUN_1}.json`, JSON.stringify(first));
    expect(await readEvidenceRuns(root, join(root, "elsewhere"))).toEqual({ runs: [{ file: `elsewhere/${RUN_1}.json`, evidence: first }], invalid: [] });
  });
});

describe("currentHashes", () => {
  it("changes a unit's closure when code it calls changes, and hashes files as they are", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-hashes-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
    await write(root, "src/b.ts", "export function b(): number {\n  return 1;\n}\n");
    await write(root, "src/a.ts", 'import { b } from "./b.ts";\nexport function a(): number {\n  return b();\n}\n');
    const units = [unitFor(UID, "a", ""), unitFor(UID_B, "b", "", { location: { file: "src/b.ts" } })];
    for (const u of units) await writeUnitFile(root, u);
    const before = currentHashes(root, await codeView(root, units));
    expect(before.fileHashOf("src/a.ts")).toMatch(/^b3:/);
    expect(before.fileHashOf("missing.ts")).toBeUndefined();
    await write(root, "src/b.ts", "export function b(): number {\n  return 2;\n}\n");
    const after = currentHashes(root, await codeView(root, units));
    expect(after.closures.get(UID)).not.toBe(before.closures.get(UID));
    expect(after.fileHashOf("src/a.ts")).toBe(before.fileHashOf("src/a.ts"));
  });
});
