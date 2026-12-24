import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Evidence } from "@poetics/core";
import { parseEvidence, readEvidenceFiles, storePaths } from "@poetics/store";
import reporter, { EvidenceReporter } from "./index.ts";
import { actorFrom } from "./reporter.ts";
import { PRICE, makeProject, write } from "./test-helpers.ts";

const VITEST = join(dirname(createRequire(import.meta.url).resolve("vitest/package.json")), "vitest.mjs");
const REPORTER = join(dirname(fileURLToPath(import.meta.url)), "index.ts");
const SOURCE = ["poetics-source"];

/** Runs Vitest itself on a project, as a person would, with the reporter loaded from its path. */
async function vitestRun(root: string, env: Record<string, string> = {}): Promise<{ code: number; out: string; evidence: Evidence[] }> {
  const config = { resolve: { conditions: SOURCE }, ssr: { resolve: { conditions: SOURCE } }, test: { globals: true } };
  await write(root, "vitest.config.mjs", `export default ${JSON.stringify(config)};\n`);
  const args = ["--conditions=poetics-source", VITEST, "run", "--root", root, "--reporter=default", `--reporter=${REPORTER}`];
  // The outer run's own settings, and whoever runs it, must not leak in.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VITEST|POETICS_|NODE_ENV$)/.test(name)));
  const { code, out } = await new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, args, { cwd: root, env: { ...clean, ...env, NO_COLOR: "1" } }, (error, stdout, stderr) => {
      done({ code: error ? Number(error.code) : 0, out: stdout + stderr });
    });
  });
  return { code, out, evidence: (await readEvidenceFiles(storePaths(root))).map(parseEvidence) };
}

describe("actorFrom", () => {
  it("is a person unless an agent is named, the environment first", () => {
    expect(actorFrom({}, {})).toEqual({ kind: "human" });
    expect(actorFrom({ agent: "a", model: "m" }, {})).toEqual({ kind: "agent", tool: "a", model: "m", reviewed: false });
    expect(actorFrom({ agent: "a" }, { POETICS_AGENT: "b" })).toEqual({ kind: "agent", tool: "b", reviewed: false });
  });
});

describe("EvidenceReporter under Vitest", { timeout: 60_000 }, () => {
  it("writes where POETICS_EVIDENCE_DIR says, for poetics evidence recheck", async () => {
    const root = await makeProject();
    const dir = join(root, "elsewhere");
    const { out, evidence } = await vitestRun(root, { POETICS_EVIDENCE_DIR: dir });
    expect(out).toContain(`Poetics: recorded ${dir}/`);
    expect(evidence).toEqual([]);
    expect(await readdir(dir)).toHaveLength(1);
  });

  it("is the package's default export, which --reporter loads", () => {
    expect(reporter).toBe(EvidenceReporter);
  });

  it("records a passing run, attributed to the agent", async () => {
    const { code, out, evidence } = await vitestRun(await makeProject(), { POETICS_AGENT: "some-agent" });
    expect(out).toMatch(/Poetics: recorded \.poetics\/evidence\/\w+\.json: 1 test file\(s\), 1 unit\(s\)/);
    expect(code).toBe(0);
    expect(evidence).toHaveLength(1);
    expect(evidence[0]).toMatchObject({
      actor: { kind: "agent", tool: "some-agent", reviewed: false },
      runner: { name: "vitest" },
      runtime: { name: "node", version: process.versions.node },
      testFiles: [{ file: "src/price.test.ts", tests: [{ name: "rounds", outcome: "passed" }] }],
    });
    expect(Object.keys(evidence[0]!.units)).toEqual([PRICE]);
  });

  it("records failures, a file that does not load included, and leaves the exit code alone", async () => {
    const root = await makeProject();
    await write(root, "src/price.test.ts", 'test("group", () => expect(1).toBe(2));\n');
    await write(root, "src/broken.test.ts", 'import "./missing.ts";\ntest("never", () => {});\n');
    const { code, evidence } = await vitestRun(root);
    expect(code).toBe(1);
    expect(evidence[0]!.testFiles.map(({ file, tests }) => ({ file, tests }))).toEqual([
      { file: "src/broken.test.ts", tests: [{ name: "src/broken.test.ts", outcome: "failed" }] },
      { file: "src/price.test.ts", tests: [{ name: "group", outcome: "failed" }] },
    ]);
  });

  it("does not record a run during which the code changed", async () => {
    const root = await makeProject();
    await write(root, "src/price.test.ts", 'import { appendFileSync } from "node:fs";\ntest("edits", () => appendFileSync("src/round.ts", "// edited\\n"));\n');
    const { code, out, evidence } = await vitestRun(root);
    expect(out).toContain("Poetics: evidence not recorded: src/round.ts changed during the run; run the tests again");
    expect(code).toBe(0);
    expect(evidence).toEqual([]);
  });

  it("does not record a run with an unhandled error", async () => {
    const root = await makeProject();
    await write(root, "src/price.test.ts", 'test("leaks", async () => {\n  void Promise.reject(new Error("late"));\n  await new Promise((done) => setTimeout(done, 20));\n});\n');
    const { out, evidence } = await vitestRun(root);
    expect(out).toContain("Poetics: evidence not recorded: the run had 1 unhandled error(s)");
    expect(evidence).toEqual([]);
  });
});
