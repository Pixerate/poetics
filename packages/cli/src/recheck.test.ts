import { readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Evidence, TestOutcome } from "@poetics/core";
import type { PoeticsConfig } from "@poetics/store";
import { differencesIn, formatRecheckPlan, formatRecheckResult, needsRun, pickRandom, planRecheck, recheck } from "./recheck.ts";
import { run } from "./run.ts";
import { FN_A, SCOPE, makeGitRepo, runGit, unitFor, write, writeUnitFile } from "./test-helpers.ts";
import { treeHash } from "./tree.ts";

const UID_A = "01JB8K0000000000000000000A";
const UID_B = "01JB8K0000000000000000000B";
const RUN_1 = "01JB8K0000000000000000001A";
const RUN_2 = "01JB8K0000000000000000002A";
const HASH = `b3:${"0".repeat(64)}`;
const A_TEST = "src/a.test.ts";
const B_TEST = "src/b.test.ts";

/** Reports `test 1` of each file it is given as evidence would, with outcomes from outcomes.json, as a runner with the reporter does. */
const RUNNER = `
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const files = process.argv.slice(2);
const outcomes = existsSync("outcomes.json") ? JSON.parse(readFileSync("outcomes.json", "utf8")) : {};
writeFileSync("ran.json", JSON.stringify(files));
const dir = process.env.POETICS_EVIDENCE_DIR;
const tool = { name: "x", version: "1" };
const testFiles = files.filter((file) => outcomes[file] !== "missing").map((file) => ({ file, hash: "${HASH}", tests: [{ name: "test 1", outcome: outcomes[file] ?? "passed" }] }));
if (!outcomes.silent) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + "/${RUN_2}.json", JSON.stringify({ id: "${RUN_2}", actor: { kind: "human" }, runner: tool, runtime: tool, lockfile: { file: "x", hash: "${HASH}" }, testFiles, units: { "${UID_A}": { contentHash: "${HASH}", closureHash: "${HASH}" } } }));
}
process.exit(outcomes.exit ?? 0);
`;

const configWith = (recheck?: { sample?: number; always?: string[] }): PoeticsConfig => ({
  ...SCOPE,
  adapters: ["typescript"],
  test: { command: [process.execPath, "runner.cjs"], ignore: ["**/*.md", "outcomes.json", "ran.json"] },
  ...(recheck ? { policy: { recheck } } : {}),
});

/** `b` calls `a`, each with a linked test, and `a` has changed since the last commit, so both tests are needed. */
async function repo(config = configWith()): Promise<string> {
  const root = await makeGitRepo(UID_A);
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
  await write(root, "runner.cjs", RUNNER);
  await write(root, "src/b.ts", 'import { a } from "./a.ts";\nexport function b() {\n  return a();\n}\n');
  await write(root, B_TEST, "// test\n");
  await writeUnitFile(root, unitFor(UID_B, "b", "", { location: { file: "src/b.ts" }, tests: [{ file: B_TEST, via: "static" }] }));
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", "repo");
  await write(root, "src/a.ts", `${FN_A.replace("1", "2")}\n`);
  return root;
}

async function record(root: string, results: Record<string, TestOutcome>, options: { id?: string; tree?: boolean } = {}): Promise<void> {
  const id = options.id ?? RUN_1;
  const tree = await treeHash(root, configWith());
  const tool = { name: "x", version: "1" };
  const run: Evidence = {
    id,
    actor: { kind: "human" },
    runner: tool,
    runtime: tool,
    lockfile: { file: "x", hash: HASH as Evidence["lockfile"]["hash"] },
    ...(options.tree === false ? {} : { tree: tree! }),
    testFiles: Object.entries(results).map(([file, outcome]) => ({ file, hash: HASH as Evidence["lockfile"]["hash"], tests: [{ name: "test 1", outcome }] })),
    units: { [UID_A]: { contentHash: HASH as Evidence["lockfile"]["hash"], closureHash: HASH as Evidence["lockfile"]["hash"] } },
  };
  await write(root, `.poetics/evidence/${id}.json`, JSON.stringify(run));
}
const BOTH = { [A_TEST]: "passed", [B_TEST]: "passed" } as const;

describe("planRecheck", () => {
  it("runs everything the change needs when nothing is recorded, and nothing when nothing changed", async () => {
    const root = await repo();
    expect(await planRecheck(root, "HEAD", configWith())).toMatchObject({ unrecorded: [A_TEST, B_TEST], recorded: [], sample: 0 });
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "a");
    const none = await planRecheck(root, "HEAD", configWith());
    expect(needsRun(none)).toBe(false);
    expect(formatRecheckPlan(none, "HEAD")).toMatch(/No tests to run\.$/);
  });

  it("samples what a run recorded as passing on exactly these files, always at least one", async () => {
    const root = await repo();
    await record(root, BOTH);
    const plan = await planRecheck(root, "HEAD", configWith());
    expect(plan).toMatchObject({ unrecorded: [], always: [], recorded: [A_TEST, B_TEST], sample: 1 });
    expect(formatRecheckPlan(plan, "HEAD")).toContain("2 recorded as passing, 1 of them to run again, chosen at random:");
    expect((await planRecheck(root, "HEAD", configWith({ sample: 1 }))).sample).toBe(2);
  });

  it("does not trust a run once private code, which no unit's hash covers, has changed", async () => {
    const root = await repo();
    await record(root, BOTH);
    await write(root, "src/a.ts", `const hidden = 1;\n${FN_A.replace("1", "2")}\n`);
    expect((await planRecheck(root, "HEAD", configWith())).unrecorded).toEqual([A_TEST, B_TEST]);
  });

  it("does not trust a run that does not say which files it ran on, or a file with a failed or skipped test", async () => {
    const root = await repo();
    await record(root, BOTH, { tree: false });
    expect((await planRecheck(root, "HEAD", configWith())).recorded).toEqual([]);
    await record(root, { [A_TEST]: "failed", [B_TEST]: "skipped" });
    expect((await planRecheck(root, "HEAD", configWith())).recorded).toEqual([]);
  });

  it("takes the newest run of a file", async () => {
    const root = await repo();
    await record(root, BOTH);
    await record(root, { [A_TEST]: "failed" }, { id: RUN_2 });
    expect(await planRecheck(root, "HEAD", configWith())).toMatchObject({ unrecorded: [A_TEST], recorded: [B_TEST] });
  });

  it("always runs tests that policy names, for the test file or the changed code it is there for", async () => {
    const root = await repo();
    await record(root, BOTH);
    expect(await planRecheck(root, "HEAD", configWith({ always: ["src/b.test.ts"] }))).toMatchObject({ always: [B_TEST], recorded: [A_TEST] });
    expect(await planRecheck(root, "HEAD", configWith({ always: ["src/a.ts"] }))).toMatchObject({ always: [A_TEST, B_TEST], recorded: [], sample: 0 });
  });

  it("needs the whole suite when the change is to the config that decides what is trusted", async () => {
    const root = await repo();
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...configWith({ sample: 0.01 }) }));
    await record(root, BOTH);
    const plan = await planRecheck(root, "HEAD", configWith());
    expect(plan).toMatchObject({ recorded: [], unrecorded: [] });
    expect(needsRun(plan)).toBe(true);
    expect(formatRecheckPlan(plan, "HEAD")).toContain("The whole suite is needed:\n  .poetics/config.json changed");
  });
});

describe("pickRandom", () => {
  it("picks distinct items, no more than there are", () => {
    expect(pickRandom(["a", "b", "c"], 2, () => 0)).toEqual(["a", "b"]);
    expect(pickRandom(["a", "b", "c"], 2, (max) => max - 1)).toEqual(["b", "c"]);
    expect(pickRandom(["a", "b"], 5)).toEqual(["a", "b"]);
    const seen = new Set(Array.from({ length: 200 }, () => pickRandom(["a", "b", "c"], 1)[0]));
    expect(seen).toEqual(new Set(["a", "b", "c"]));
  });
});

describe("differencesIn", () => {
  const reports = (tests: Array<[string, TestOutcome]>) => [{ testFiles: [{ file: "t", hash: HASH, tests: tests.map(([name, outcome]) => ({ name, outcome })) }] }] as unknown as Evidence[];
  const recorded = { file: "t", hash: HASH, tests: [{ name: "x", outcome: "passed" }] } as Evidence["testFiles"][number];
  it("names each test that failed, was skipped, did not run or was left out of the record", () => {
    expect(differencesIn(recorded, reports([["x", "passed"], ["new", "passed"]]))).toEqual([]);
    expect(differencesIn(recorded, reports([["x", "failed"], ["x", "passed"]]))).toEqual(["t: x: recorded as passed, but failed here"]);
    expect(differencesIn(recorded, reports([["x", "skipped"]]))).toEqual(["t: x: recorded as passed, but skipped here"]);
    expect(differencesIn(recorded, reports([["left out", "failed"]]))).toEqual(["t: x: recorded as passed, but did not run", "t: left out: not in the recorded run, but failed here"]);
  });
});

describe("recheck", () => {
  const ran = async (root: string) => JSON.parse(await readFile(join(root, "ran.json"), "utf8")) as string[];

  it("runs what is unrecorded and the sample, trusts the rest, and leaves the store alone", async () => {
    const config = configWith();
    const root = await repo();
    await record(root, BOTH);
    let chosen: string[] = [];
    const result = await recheck(root, config.test!.command!, await planRecheck(root, "HEAD", config), config, { quiet: true, onSample: (files) => (chosen = files) });
    expect(result).toMatchObject({ rechecked: chosen, differences: [], reported: true, exitCode: 0 });
    expect(await ran(root)).toEqual(chosen);
    expect([...chosen, ...result.trusted].sort()).toEqual([A_TEST, B_TEST]);
    expect(formatRecheckResult(result)).toBe("Passed. 1 recorded test file(s) run again with the same results; 1 taken as recorded.");
    expect(await readdir(join(root, ".poetics/evidence"))).toEqual([`${RUN_1}.json`]);
  });

  it("reports a recorded pass that does not hold, even when the runner exits 0", async () => {
    const config = configWith({ sample: 1 });
    const root = await repo();
    await record(root, BOTH);
    await write(root, "outcomes.json", JSON.stringify({ [A_TEST]: "failed", [B_TEST]: "missing" }));
    const result = await recheck(root, config.test!.command!, await planRecheck(root, "HEAD", config), config, { quiet: true });
    expect(result.exitCode).toBe(0);
    expect(formatRecheckResult(result)).toBe(
      `Results that are not as recorded:\n  ${A_TEST}: test 1: recorded as passed, but failed here\n  ${B_TEST}: test 1: recorded as passed, but did not run`,
    );
  });
});

describe("poetics evidence recheck", () => {
  const execIn = async (root: string, ...argv: string[]) => {
    const [out, err]: [string[], string[]] = [[], []];
    const code = await run(argv, { out: (t) => out.push(t), err: (t) => err.push(t) }, root);
    return { code, out: out.join("\n"), err: err.join("\n") };
  };

  it("lists without running, and exits 0, 1 or 2 by what the run shows", async () => {
    const root = await repo();
    const listed = await execIn(root, "evidence", "recheck", "--list");
    expect(listed.code).toBe(0);
    expect(listed.out).toContain("2 with no recorded pass on exactly these files, to run:");
    expect(await readdir(root)).not.toContain("ran.json");

    // Nothing to compare, so the runner need not report.
    await write(root, "outcomes.json", JSON.stringify({ silent: true }));
    expect((await execIn(root, "evidence", "recheck", "--json")).code).toBe(0);
    await record(root, BOTH);
    const silent = await execIn(root, "evidence", "recheck", "--json");
    expect([silent.code, JSON.parse(silent.err)]).toMatchObject([2, { error: "no-results" }]);
    await write(root, "outcomes.json", JSON.stringify({ silent: true, exit: 1 }));
    expect((await execIn(root, "evidence", "recheck", "--json")).code).toBe(1);
    await write(root, "outcomes.json", JSON.stringify({ [A_TEST]: "skipped", [B_TEST]: "skipped" }));
    const differs = await execIn(root, "evidence", "recheck", "--json");
    expect([differs.code, JSON.parse(differs.out).differences]).toMatchObject([1, [expect.stringContaining("but skipped here")]]);
    await rm(join(root, "outcomes.json"));
    expect((await execIn(root, "evidence", "recheck", "--since", "HEAD", "--json")).code).toBe(0);
  });

  it("refuses bad arguments, an unknown ref and a missing command", async () => {
    const root = await repo();
    expect((await execIn(root, "evidence", "recheck", "--write")).code).toBe(2);
    expect((await execIn(root, "evidence", "recheck", "--since", "nowhere")).code).toBe(2);
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...SCOPE, adapters: ["typescript"] }));
    expect(await execIn(root, "evidence", "recheck")).toMatchObject({ code: 2, err: expect.stringContaining("Set the command that runs your tests") });
  });
});
