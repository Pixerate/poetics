import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Unit } from "@poetics/core";
import {
  AGENT_PROTOCOL,
  BASE_AGENTS_MD,
  agentEnv,
  deployTools,
  formatResults,
  prepareWorkspace,
  loadTasks,
  parseAgentReport,
  runAgent,
  runChecks,
  runTask,
  sandboxFor,
  sandboxProfile,
  sourceTools,
  stageFixture,
  summarise,
  unitProblem,
} from "./agent-eval.ts";
import type { AgentRequest, EvalTask, PoeticsTools, RunResult } from "./agent-eval.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SCHEMA = join(REPO_ROOT, "schemas", "eval-task.schema.json");
// Workspaces run `poetics init` and `poetics index`, which take seconds under load.
const SLOW_TIMEOUT_MS = 30_000;
// Deploying builds Poetics and installs it and a fixture outside the checkout.
const DEPLOY_TIMEOUT_MS = 180_000;

async function write(root: string, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}

const node = (code: string) => [process.execPath, "-e", code];

describe("loadTasks", () => {
  it("loads every task shipped in evals/tasks", async () => {
    const tasks = await loadTasks(join(REPO_ROOT, "evals", "tasks"), SCHEMA);
    expect(tasks.map((t) => t.id)).toEqual(["feature-sale-badge", "refactor-move-format-price", "regression-cart-total"]);
    for (const task of tasks) expect(task.prompt.length).toBeGreaterThan(0);
  });

  it("runs each fixture's tests in every shipped task, so a change that breaks them fails", async () => {
    const tasks = await loadTasks(join(REPO_ROOT, "evals", "tasks"), SCHEMA);
    for (const task of tasks) {
      expect(task.checks, task.id).toContainEqual({ name: "the tests pass", run: ["node_modules/.bin/vitest", "run"] });
      const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "evals", "fixtures", task.fixture, "package.json"), "utf8")) as { scripts?: Record<string, string> };
      expect(pkg.scripts?.test, task.fixture).toBe("vitest run");
    }
  });

  it("reads the prompt and drops $schema", async () => {
    const dir = await mkdtemp(join(tmpdir(), "poetics-eval-tasks-"));
    await write(dir, "t/task.json", JSON.stringify({ $schema: "x", id: "t", fixture: "f", kind: "feature", checks: [{ name: "ok", file: "a", exists: false }] }));
    await write(dir, "t/prompt.md", "\nDo it.\n");
    const [task] = await loadTasks(dir, SCHEMA);
    expect(task).toMatchObject({ id: "t", prompt: "Do it.", dir: join(dir, "t") });
    expect(task).not.toHaveProperty("$schema");
  });

  it("lists every problem: schema, folder name, patch, prompt and patterns", async () => {
    const dir = await mkdtemp(join(tmpdir(), "poetics-eval-tasks-"));
    const check = { name: "ok", file: "a", exists: false };
    await write(dir, "bad-kind/task.json", JSON.stringify({ id: "bad-kind", fixture: "f", kind: "chore", checks: [check] }));
    await write(dir, "wrong-id/task.json", JSON.stringify({ id: "other", fixture: "f", kind: "feature", checks: [check] }));
    await write(dir, "no-patch/task.json", JSON.stringify({ id: "no-patch", fixture: "f", kind: "regression", setup: { patch: "s.patch", rationale: "r" }, checks: [check] }));
    await write(dir, "no-prompt/task.json", JSON.stringify({ id: "no-prompt", fixture: "f", kind: "feature", checks: [check] }));
    await write(dir, "bad-regex/task.json", JSON.stringify({ id: "bad-regex", fixture: "f", kind: "feature", checks: [{ name: "x", file: "a", matches: "(" }] }));
    for (const id of ["bad-kind", "wrong-id", "no-patch", "bad-regex"]) await write(dir, `${id}/prompt.md`, "p");
    const error = await loadTasks(dir, SCHEMA).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toMatch(/bad-kind: \/kind must be equal to one of the allowed values/);
    expect(message).toContain("wrong-id: id other does not match its folder");
    expect(message).toContain("no-patch: setup patch s.patch is missing");
    expect(message).toContain("no-prompt: prompt.md is missing");
    expect(message).toMatch(/bad-regex: invalid pattern "\("/);
  });

  it("rejects a file check with nothing to check, and a path outside the workspace", async () => {
    const dir = await mkdtemp(join(tmpdir(), "poetics-eval-tasks-"));
    await write(dir, "bare/task.json", JSON.stringify({ id: "bare", fixture: "f", kind: "feature", checks: [{ name: "x", file: "a" }] }));
    await write(dir, "escape/task.json", JSON.stringify({ id: "escape", fixture: "f", kind: "feature", checks: [{ name: "x", file: "../a", exists: false }] }));
    for (const id of ["bare", "escape"]) await write(dir, `${id}/prompt.md`, "p");
    const message = ((await loadTasks(dir, SCHEMA).catch((e: Error) => e)) as Error).message;
    expect(message).toContain("bare:");
    expect(message).toContain("escape:");
  });
});

describe("parseAgentReport", () => {
  it("reads the whole of stdout as JSON", () => {
    expect(parseAgentReport('{"tokens":{"input":10,"output":2},"turns":4}')).toEqual({ tokens: { input: 10, output: 2 }, turns: 4 });
  });

  it("takes the last JSON line after the agent's own output", () => {
    expect(parseAgentReport('working…\n{"turns":1}\nmore text\n{"turns":2}\n')).toEqual({ turns: 2 });
  });

  it("drops fields of the wrong type and ignores output with no JSON", () => {
    expect(parseAgentReport('{"tokens":{"input":"many"},"turns":"3","extra":1}')).toEqual({ tokens: {} });
    expect(parseAgentReport("done\n")).toEqual({});
    expect(parseAgentReport("[1,2]")).toEqual({});
  });
});

describe("runChecks", () => {
  it("passes a command on exit 0 and fails it with its last line otherwise", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-checks-"));
    const results = await runChecks(
      [
        { name: "ok", run: node("process.exit(0)") },
        { name: "bad", run: node("console.error('first'); console.error('type error here'); process.exit(1)") },
        { name: "missing", run: ["./no-such-binary"] },
      ],
      root,
    );
    expect(results[0]).toEqual({ name: "ok", passed: true });
    expect(results[1]).toEqual({ name: "bad", passed: false, detail: "type error here" });
    expect(results[2]).toMatchObject({ name: "missing", passed: false });
  });

  it("checks files with matches, notMatches and exists: false", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-checks-"));
    await write(root, "src/a.ts", "export const total = amount / 100;\n");
    const results = await runChecks(
      [
        { name: "matches", file: "src/a.ts", matches: "/ 100\\b" },
        { name: "does not match", file: "src/a.ts", matches: "/ 1000" },
        { name: "notMatches", file: "src/a.ts", notMatches: "/ 1000" },
        { name: "matches what it must not", file: "src/a.ts", notMatches: "total" },
        { name: "missing", file: "src/b.ts", matches: "x" },
        { name: "absent", file: "src/b.ts", exists: false },
        { name: "present", file: "src/a.ts", exists: false },
      ],
      root,
    );
    expect(results.map((r) => r.passed)).toEqual([true, false, true, false, false, true, false]);
    expect(results[4]!.detail).toBe("src/b.ts is missing");
    expect(results[6]!.detail).toBe("src/a.ts exists");
  });
});

function unit(uid: string, name: string, file: string, versions: number, extra: Partial<Unit> = {}): Unit {
  return {
    uid,
    kind: "function",
    framework: "none",
    name,
    location: { file },
    versions: Array.from({ length: versions }, (_, i) => ({ contentHash: `h${i}`, change: "behavior", rationale: `version ${i}` })) as unknown as Unit["versions"],
    ...extra,
  } as Unit;
}

describe("unitProblem", () => {
  const before = new Map([
    ["U1", unit("U1", "formatPrice", "src/format-price.ts", 1)],
    ["U2", unit("U2", "PriceTag", "src/PriceTag.tsx", 1)],
  ]);

  it("follows the unit by uid through a rename and a move", () => {
    const moved = unit("U1", "formatMoney", "src/lib/money.ts", 2, {
      lineage: [
        { kind: "move", from: "src/format-price.ts" },
        { kind: "rename", from: "formatPrice" },
      ],
    });
    const after = new Map([["U1", moved]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { name: "formatMoney", file: "src/lib/money.ts", lineage: ["move", "rename"], newVersion: true } }, before, after)).toEqual({ passed: true });
  });

  it("counts only lineage added after the baseline", () => {
    const old = new Map([["U1", unit("U1", "formatPrice", "src/a.ts", 1, { lineage: [{ kind: "rename", from: "price" }] })]]);
    const after = new Map([["U1", unit("U1", "formatPrice", "src/a.ts", 2, { lineage: [{ kind: "rename", from: "price" }] })]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { lineage: ["rename"] } }, old, after)).toEqual({ passed: false, detail: "no rename lineage added" });
  });

  it("says what is wrong", () => {
    const after = new Map([["U1", unit("U1", "formatPrice", "src/format-price.ts", 1)]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { name: "formatMoney" } }, before, after).detail).toBe("named formatPrice");
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { file: "src/lib/money.ts" } }, before, after).detail).toBe("in src/format-price.ts");
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { newVersion: true } }, before, after).detail).toBe("no version added");
    expect(unitProblem({ name: "x", unit: "PriceTag", expect: { newVersion: true } }, before, after).detail).toBe("unit U2 is gone");
    expect(unitProblem({ name: "x", unit: "nothing", expect: { newVersion: true } }, before, after).detail).toBe("0 units named nothing at the baseline");
  });

  it("tells same-named units apart by file", () => {
    const twice = new Map([...before, ["U3", unit("U3", "formatPrice", "src/other.ts", 1)]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { newVersion: true } }, twice, twice).detail).toBe("2 units named formatPrice at the baseline");
    const after = new Map([...twice, ["U3", unit("U3", "formatPrice", "src/other.ts", 2)]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", file: "src/other.ts", expect: { newVersion: true } }, twice, after)).toEqual({ passed: true });
  });

  it("matches the rationale of added versions only, ignoring case", () => {
    const after = new Map([["U1", { ...unit("U1", "formatPrice", "src/format-price.ts", 1), versions: [...before.get("U1")!.versions, { contentHash: "h9", change: "behavior", rationale: "Fix the Regression" }] } as Unit]]);
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { rationaleMatches: "regression" } }, before, after)).toEqual({ passed: true });
    expect(unitProblem({ name: "x", unit: "formatPrice", expect: { rationaleMatches: "version 0" } }, before, after).passed).toBe(false);
  });
});

describe("runAgent", () => {
  const request = (workdir: string): AgentRequest => ({ protocol: AGENT_PROTOCOL, task: { id: "t", kind: "feature" }, arm: "without", prompt: "Do it.", workdir });

  it("sends the request on stdin, in the workspace, with the PATH it is given", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-agent-"));
    const script = `const r = JSON.parse(require("fs").readFileSync(0, "utf8")); require("fs").writeFileSync("seen.json", JSON.stringify({ r, cwd: process.cwd(), path: process.env.PATH })); console.log("hello"); console.log(JSON.stringify({ turns: 2 }));`;
    const result = await runAgent({ label: "t", command: node(script) }, request(root), { path: `/eval-bin:${process.env.PATH}` });
    expect(result).toMatchObject({ ok: true, report: { turns: 2 } });
    const seen = JSON.parse(await import("node:fs/promises").then((fs) => fs.readFile(join(root, "seen.json"), "utf8"))) as { r: AgentRequest; cwd: string; path: string };
    expect(seen.r).toEqual(request(root));
    expect(seen.path.startsWith("/eval-bin:")).toBe(true);
  });

  it("fails on a non-zero exit with the last line of stderr", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-agent-"));
    const result = await runAgent({ label: "t", command: node("console.error('out of budget'); process.exit(3)") }, request(root), { path: process.env.PATH ?? "" });
    expect(result).toMatchObject({ ok: false, error: "exited with 3: out of budget" });
  });

  it("gives the agent only the basic environment and the variables its config names", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-agent-"));
    process.env.POETICS_EVAL_SECRET = "must not reach the agent";
    process.env.POETICS_EVAL_NEEDED = "the agent's key";
    try {
      const script = `require("fs").writeFileSync("env.json", JSON.stringify(process.env));`;
      const result = await runAgent({ label: "t", command: node(script), env: ["POETICS_EVAL_NEEDED"] }, request(root), { path: process.env.PATH ?? "" });
      expect(result.ok).toBe(true);
      const env = JSON.parse(readFileSync(join(root, "env.json"), "utf8")) as Record<string, string>;
      expect(env.POETICS_EVAL_SECRET).toBeUndefined();
      expect(env.POETICS_EVAL_NEEDED).toBe("the agent's key");
      expect(env.HOME).toBe(process.env.HOME);
    } finally {
      delete process.env.POETICS_EVAL_SECRET;
      delete process.env.POETICS_EVAL_NEEDED;
    }
  });

  it("ends what the command started when it times out", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-agent-"));
    // A wrapper that starts its agent as a child, which holds the output open, and waits for it.
    const agent = `const c = require("child_process").spawn(process.execPath, ["-e", "require('fs').writeFileSync('pid', String(process.pid)); setTimeout(() => {}, 60000)"], { stdio: "inherit" }); c.on("exit", () => {});`;
    const started = performance.now();
    const result = await runAgent({ label: "t", command: node(agent), timeoutSeconds: 1 }, request(root), { path: process.env.PATH ?? "" });
    expect(result).toMatchObject({ ok: false, error: "timed out after 1 s" });
    expect(performance.now() - started).toBeLessThan(10_000);
    const pid = Number(readFileSync(join(root, "pid"), "utf8"));
    expect(await ended(pid)).toBe(true);
  });

  it("fails on a timeout, a missing program and an empty command", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-eval-agent-"));
    const slow = await runAgent({ label: "t", command: node("setTimeout(() => {}, 10000)"), timeoutSeconds: 0.2 }, request(root), { path: process.env.PATH ?? "" });
    expect(slow).toMatchObject({ ok: false, error: "timed out after 0.2 s" });
    const missing = await runAgent({ label: "t", command: ["/no/such/agent"] }, request(root), { path: "" });
    expect(missing.ok).toBe(false);
    expect(await runAgent({ label: "t", command: [] }, request(root), { path: "" })).toEqual({ ok: false, error: "the agent command is empty", ms: 0, report: {} });
  });
});

/**
 * Whether `pid` ends within five seconds. A killed process lingers as a zombie until whatever adopted it reaps
 * it, which takes a moment, and signal 0 still reaches a zombie; on Linux, a zombie counts as ended.
 */
async function ended(pid: number): Promise<boolean> {
  for (const until = performance.now() + 5_000; performance.now() < until; await new Promise((r) => setTimeout(r, 50))) {
    try {
      process.kill(pid, 0);
      if (process.platform === "linux" && /^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"))) return true;
    } catch {
      return true;
    }
  }
  return false;
}

describe("the agent's sandbox and environment (ADR 0034)", () => {
  const darwin = process.platform === "darwin";

  it("sandboxes on macOS unless the config turns it off", () => {
    expect(sandboxFor({ label: "a", command: ["a"] }, "darwin")).toBe("sandbox-exec");
    expect(sandboxFor({ label: "a", command: ["a"], sandbox: false }, "darwin")).toBeUndefined();
    expect(sandboxFor({ label: "a", command: ["a"] }, "linux")).toBeUndefined();
  });

  it("writes a profile that hides some folders, then allows others back, quoting paths", () => {
    const profile = sandboxProfile({ hide: ["/repo"], hidePrefixes: ["/tmp/eval."], allow: ["/tmp/run", '/tmp/a "b"'] });
    expect(profile.split("\n")).toEqual([
      "(version 1)",
      "(allow default)",
      '(deny file-read* file-write* (subpath "/repo") (regex "^/tmp/eval\\\\."))',
      '(allow file-read* file-write* (subpath "/tmp/run") (subpath "/tmp/a \\"b\\""))',
      '(allow file-read-metadata (literal "/tmp") (literal "/"))',
    ]);
  });

  it("passes only the basic variables, the locale and the ones the config names, none naming the checkout", () => {
    const env = agentEnv(
      {
        HOME: "/home/u",
        LANG: "en_GB.UTF-8",
        LC_ALL: "C",
        SOME_API_KEY: "secret",
        SOME_TOKEN: "secret",
        AGENT_API_KEY: "needed",
        INIT_CWD: "/repo",
        npm_package_json: "/repo/package.json",
        SHELL: "/repo/bin/sh",
        USER: "u",
        TERM: "/repository-not",
        PATH: "/ignored",
      },
      { checkouts: ["/repo"], path: "/eval-bin:/repo/node_modules/.bin:/repo:/usr/bin::/repository/bin", tmp: "/run/tmp", pass: ["AGENT_API_KEY"] },
    );
    expect(env).toEqual({
      HOME: "/home/u",
      LANG: "en_GB.UTF-8",
      LC_ALL: "C",
      AGENT_API_KEY: "needed",
      USER: "u",
      TERM: "/repository-not",
      PATH: "/eval-bin:/usr/bin:/repository/bin",
      TMPDIR: "/run/tmp",
    });
  });

  it.runIf(darwin)("keeps the agent out of the checkout and other eval folders, but not its own", async () => {
    const home = await mkdtemp(join(tmpdir(), "poetics-eval-sandbox-"));
    const tools = await mkdtemp(join(tmpdir(), "poetics-eval-sandbox-tools-"));
    const other = await mkdtemp(join(tmpdir(), "poetics-eval-sandbox-other-"));
    await mkdir(join(home, "work"));
    await writeFile(join(tools, "tool.txt"), "tool");
    await writeFile(join(other, "answer.txt"), "answer");
    const tryRead = (path: string) => `(() => { try { return fs.readFileSync(${JSON.stringify(path)}, "utf8"); } catch (e) { return e.code; } })()`;
    const script = [
      `const fs = require("fs");`,
      `const seen = { checkout: ${tryRead(join(REPO_ROOT, "evals/tasks/feature-sale-badge/task.json"))}, other: ${tryRead(join(other, "answer.txt"))}, tool: ${tryRead(join(tools, "tool.txt"))},`,
      `  tmpdir: require("os").tmpdir(), init: process.env.INIT_CWD ?? null };`,
      `fs.writeFileSync(require("path").join(seen.tmpdir, "scratch"), "ok");`,
      // macOS tools such as mktemp ignore TMPDIR and write to the system temporary directory, which stays usable.
      `require("child_process").execFileSync("/usr/bin/mktemp");`,
      `fs.writeFileSync("seen.json", JSON.stringify(seen));`,
    ].join("\n");
    try {
      const request: AgentRequest = { protocol: AGENT_PROTOCOL, task: { id: "t", kind: "feature" }, arm: "without", prompt: "Look.", workdir: join(home, "work") };
      const result = await runAgent({ label: "t", command: node(script) }, request, { path: process.env.PATH ?? "", isolate: { checkout: REPO_ROOT, home, tools } });
      expect(result.error).toBeUndefined();
      const seen = JSON.parse(readFileSync(join(home, "work", "seen.json"), "utf8")) as Record<string, string | null>;
      expect(seen).toEqual({ checkout: "EPERM", other: "EPERM", tool: "tool", tmpdir: join(realpathSync(home), "tmp"), init: null });
    } finally {
      for (const dir of [home, tools, other]) rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("runTask", { timeout: SLOW_TIMEOUT_MS }, () => {
  async function fixtureAndTask(): Promise<{ fixture: string; task: EvalTask; tools: PoeticsTools }> {
    const base = await mkdtemp(join(tmpdir(), "poetics-eval-run-"));
    const fixtures = join(base, "fixtures");
    await write(fixtures, "tiny/package.json", JSON.stringify({ name: "tiny", private: true, type: "module" }));
    await write(fixtures, "tiny/tsconfig.json", JSON.stringify({ compilerOptions: { strict: true, noEmit: true, allowImportingTsExtensions: true }, include: ["src"] }));
    await write(fixtures, "tiny/src/total.ts", "/** Totals minor units. */\nexport function total(items: number[]): number {\n  return items.reduce((a, b) => a + b, 0);\n}\n");
    const dir = join(base, "task");
    await write(
      dir,
      "setup.patch",
      "--- a/src/total.ts\n+++ b/src/total.ts\n@@ -1,4 +1,4 @@\n /** Totals minor units. */\n export function total(items: number[]): number {\n-  return items.reduce((a, b) => a + b, 0);\n+  return items.reduce((a, b) => a + b, 1);\n }\n",
    );
    const task: EvalTask = {
      id: "tiny-regression",
      fixture: "tiny",
      kind: "regression",
      setup: { patch: "setup.patch", rationale: "Start counting from one." },
      checks: [{ name: "starts from zero", file: "src/total.ts", matches: "b, 0\\)" }],
      poetics: [
        { name: "verify passes", verify: true },
        { name: "total gets a version naming the bug", unit: "total", expect: { newVersion: true, rationaleMatches: "zero" } },
      ],
      judged: ["the agent explains the bug"],
      prompt: "Totals are one too high. Fix it.",
      dir,
    };
    const fixture = await stageFixture(REPO_ROOT, fixtures, "tiny", join(base, "stage"));
    return { fixture, task, tools: await sourceTools(REPO_ROOT, join(base, "tools")) };
  }

  // Fixes the bug, and in the arm with Poetics records it through the `poetics` shim on PATH.
  const fixer = node(
    [
      `const fs = require("fs"); const { execFileSync } = require("child_process");`,
      `const r = JSON.parse(fs.readFileSync(0, "utf8"));`,
      `fs.writeFileSync("src/total.ts", fs.readFileSync("src/total.ts", "utf8").replace("b, 1)", "b, 0)"));`,
      `if (r.arm === "with") { if (!fs.existsSync(".agents/skills/poetics-change/SKILL.md") || !r.mcp) process.exit(5); execFileSync("poetics", ["index", "--write", "--rationale", "Start from zero again: the setup counted from one."]); }`,
      `console.log(JSON.stringify({ tokens: { input: 50, output: 5 } }));`,
    ].join("\n"),
  );

  it("sets up the arm with Poetics, runs the agent and scores both checks and the store", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const result = await runTask(task, "with", 1, { label: "fixer", command: fixer, sandbox: false }, { fixture, tools, checkout: REPO_ROOT });
    expect(result.agent).toMatchObject({ ok: true, report: { tokens: { input: 50, output: 5 } } });
    expect(result.checks).toEqual([{ name: "starts from zero", passed: true }]);
    expect(result.poetics).toEqual([
      { name: "verify passes", passed: true },
      { name: "total gets a version naming the bug", passed: true },
    ]);
    expect(result.passed).toBe(true);
    expect(result).not.toHaveProperty("workspace");
  });

  it("gives the arm without Poetics the same AGENTS.md minus Poetics, and no store, skills, scripts or MCP", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const probe = node(
      [
        `const fs = require("fs"); const r = JSON.parse(fs.readFileSync(0, "utf8"));`,
        `if (fs.existsSync(".poetics") || fs.existsSync(".agents") || r.mcp || JSON.parse(fs.readFileSync("package.json", "utf8")).scripts) process.exit(4);`,
        `fs.writeFileSync("src/total.ts", fs.readFileSync("src/total.ts", "utf8").replace("b, 1)", "b, 0)"));`,
      ].join("\n"),
    );
    const result = await runTask(task, "without", 1, { label: "probe", command: probe, sandbox: false }, { fixture, tools, checkout: REPO_ROOT, keep: true });
    expect(result.agent.ok).toBe(true);
    expect(result.poetics).toEqual([]);
    expect(result.passed).toBe(true);
    expect(readFileSync(join(result.workspace!, "AGENTS.md"), "utf8")).toBe(BASE_AGENTS_MD);
  });

  it("gives the arm with Poetics the base AGENTS.md plus a Poetics section", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const result = await runTask(task, "with", 1, { label: "idle", command: node(""), sandbox: false }, { fixture, tools, checkout: REPO_ROOT, keep: true });
    const agents = readFileSync(join(result.workspace!, "AGENTS.md"), "utf8");
    expect(agents.startsWith(BASE_AGENTS_MD)).toBe(true);
    expect(agents).toContain("## Poetics");
    // A regression task should reach poetics-debug, not explore the store by hand.
    expect(agents).toContain("`poetics-debug`");
    // Every skill the section names is one the workspace gets.
    for (const [, skill] of agents.matchAll(/`(poetics-[a-z-]+)`/g)) {
      expect(existsSync(join(result.workspace!, ".agents/skills", skill!, "SKILL.md")), skill).toBe(true);
    }
  });

  it("prepares the arm with Poetics: store, skills, no scripts, and the setup patch recorded at the baseline", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const workspace = await prepareWorkspace(task, "with", { fixture, tools });
    try {
      // The skills name only poetics commands, so the fixture's package.json is left alone (ADR 0033).
      expect(readFileSync(join(workspace.root, "package.json"), "utf8")).toBe(readFileSync(join(fixture, "package.json"), "utf8"));
      expect(existsSync(join(workspace.root, ".agents/skills/poetics-change/SKILL.md"))).toBe(true);
      expect(readFileSync(join(workspace.root, "src/total.ts"), "utf8")).toContain("b, 1)");
      const total = [...workspace.units.values()].find((u) => u.name === "total");
      expect(total?.versions.at(-1)?.rationale).toBe("Start counting from one.");
      expect(workspace.path.startsWith(`${tools.bin}:`)).toBe(true);
      // Installed as a project would have it, so npx poetics and pnpm poetics work first time.
      expect(execFileSync(join(workspace.root, "node_modules/.bin/poetics"), ["--version"], { encoding: "utf8" })).toMatch(/^\d+\.\d+\.\d+/);
    } finally {
      rmSync(workspace.home, { recursive: true, force: true });
    }
  });

  it("commits the lockfile and the skills but keeps their text out of git log -p and git show, in both arms", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    await write(fixture, "pnpm-lock.yaml", "lockfileVersion: '9.0'\n# LOCKFILE-BODY\n");
    for (const arm of ["with", "without"] as const) {
      const workspace = await prepareWorkspace(task, arm, { fixture, tools });
      try {
        const git = (...args: string[]) => execFileSync("git", args, { cwd: workspace.root, encoding: "utf8" });
        expect(git("ls-files", "pnpm-lock.yaml").trim(), arm).toBe("pnpm-lock.yaml");
        const log = git("log", "-p");
        // Each file a commit adds still shows, so an agent sees what is there, just not the bulk of it.
        expect(log, arm).toContain("Binary files /dev/null and b/pnpm-lock.yaml differ");
        expect(log, arm).not.toContain("LOCKFILE-BODY");
        expect(log, arm).toContain("export function total");
        if (arm === "with") {
          expect(git("ls-files", ".agents/skills/poetics-change/SKILL.md").trim()).not.toBe("");
          expect(log).not.toContain("name: poetics-change");
          // The store is what Poetics adds to read, so its diffs stay.
          expect(log).toMatch(/\+\s+"name": "total"/);
        }
        // Not committed: nothing in the fixture or its history says diffs are hidden.
        expect(git("ls-files", ".gitattributes").trim(), arm).toBe("");
      } finally {
        rmSync(workspace.home, { recursive: true, force: true });
      }
    }
  });

  it("prepares the arm without Poetics with the patch applied, no store and the usual PATH", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const workspace = await prepareWorkspace(task, "without", { fixture, tools });
    try {
      expect(readFileSync(join(workspace.root, "src/total.ts"), "utf8")).toContain("b, 1)");
      expect(workspace.units.size).toBe(0);
      expect(workspace.path).toBe(process.env.PATH ?? "");
      expect(existsSync(join(workspace.root, "node_modules/.bin/poetics"))).toBe(false);
    } finally {
      rmSync(workspace.home, { recursive: true, force: true });
    }
  });

  it("fails a run whose agent did nothing, with the reasons", async () => {
    const { fixture, task, tools } = await fixtureAndTask();
    const result = await runTask(task, "with", 1, { label: "idle", command: node(""), sandbox: false }, { fixture, tools, checkout: REPO_ROOT });
    expect(result.passed).toBe(false);
    expect(result.checks[0]).toMatchObject({ passed: false, detail: expect.stringContaining("does not match") });
    expect(result.poetics[1]).toEqual({ name: "total gets a version naming the bug", passed: false, detail: "no version added" });
  });
});

describe("stageFixture", () => {
  it("copies a fixture with no dependencies, leaving out node_modules, and reuses the copy", async () => {
    const base = await mkdtemp(join(tmpdir(), "poetics-eval-stage-"));
    await write(base, "fixtures/plain/package.json", JSON.stringify({ name: "plain" }));
    await write(base, "fixtures/plain/src/a.ts", "export const a = 1;\n");
    await write(base, "fixtures/plain/node_modules/x/index.js", "");
    const staged = await stageFixture(REPO_ROOT, join(base, "fixtures"), "plain", join(base, "stage"));
    expect(existsSync(join(staged, "src/a.ts"))).toBe(true);
    expect(existsSync(join(staged, "node_modules"))).toBe(false);
    await write(base, "fixtures/plain/src/b.ts", "export const b = 2;\n");
    expect(await stageFixture(REPO_ROOT, join(base, "fixtures"), "plain", join(base, "stage"))).toBe(staged);
    expect(existsSync(join(staged, "src/b.ts"))).toBe(false);
  });

  it("refuses a fixture that does not exist", async () => {
    const base = await mkdtemp(join(tmpdir(), "poetics-eval-stage-"));
    await expect(stageFixture(REPO_ROOT, base, "none", join(base, "stage"))).rejects.toThrow("fixture none not found");
  });
});

/** Every symlink under `dir` whose target resolves inside `inside`. */
function linksInto(dir: string, inside: string): string[] {
  const found: string[] = [];
  const walk = (at: string) => {
    for (const entry of readdirSync(at)) {
      const path = join(at, entry);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) {
        if (realpathSync(path).startsWith(inside)) found.push(path);
      } else if (stat.isDirectory()) walk(path);
    }
  };
  walk(dir);
  return found;
}

describe("deployTools and a deployed fixture", { timeout: DEPLOY_TIMEOUT_MS }, () => {
  it("runs a task with nothing in the workspace or on PATH leading into the checkout", async () => {
    const base = await mkdtemp(join(tmpdir(), "poetics-eval-deploy-"));
    const tools = await deployTools(REPO_ROOT, join(base, "tools"));
    const fixture = await stageFixture(REPO_ROOT, join(REPO_ROOT, "evals", "fixtures"), "svelte-app", join(base, "stage"));
    // Running a script must not change the staged lockfile, or every agent starts with a change it did not make.
    const lockfile = readFileSync(join(fixture, "pnpm-lock.yaml"), "utf8");
    expect(spawnSync("pnpm", ["check"], { cwd: fixture, encoding: "utf8" }).status).toBe(0);
    expect(readFileSync(join(fixture, "pnpm-lock.yaml"), "utf8")).toBe(lockfile);
    const [task] = (await loadTasks(join(REPO_ROOT, "evals", "tasks"), SCHEMA)).filter((t) => t.id === "regression-cart-total");
    const probe = join(REPO_ROOT, "evals/fixtures/svelte-app/node_modules/svelte/EVAL_PROBE");
    // Fixes the regression and records it through the deployed tools, then tries to write into its node_modules.
    const agent = node(
      [
        `const fs = require("fs"); const { execFileSync } = require("child_process");`,
        `const f = "src/lib/format-price.ts"; fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("/ 1000", "/ 100"));`,
        `execFileSync("poetics", ["index", "--write", "--rationale", "Fix the regression: the total was ten times too small."]);`,
        // The fix reverts formatPrice to its first version's hash, which the store check accepts (ADR 0032).
        // verify validates against the schemas the deployed @poetics/store ships (ADR 0033).
        `execFileSync("poetics", ["verify"]);`,
        `if (execFileSync("poetics", ["uid", "2"], { encoding: "utf8" }).trim().split("\\n").length !== 2) process.exit(6);`,
        `fs.writeFileSync("node_modules/svelte/EVAL_PROBE", "written by an agent");`,
        // On macOS the deployed tools work in the sandbox, and the checkout is out of reach (ADR 0034).
        `if (process.platform === "darwin") { let read = true; try { fs.readFileSync(${JSON.stringify(join(REPO_ROOT, "package.json"))}); } catch { read = false; } if (read) process.exit(7); }`,
      ].join("\n"),
    );
    let workspace: string | undefined;
    try {
      const result = await runTask(task!, "with", 1, { label: "fixer", command: agent }, { fixture, tools, checkout: REPO_ROOT, keep: true });
      workspace = result.workspace;
      expect(result.agent.error).toBeUndefined();
      expect(result.checks.every((c) => c.passed)).toBe(true);
      expect(result.poetics.every((c) => c.passed)).toBe(true);
      expect(existsSync(probe)).toBe(false);
      expect(linksInto(result.workspace!, REPO_ROOT)).toEqual([]);
      for (const shim of ["poetics", "poetics-mcp"]) expect(readFileSync(join(tools.bin, shim), "utf8")).not.toContain(REPO_ROOT);
    } finally {
      rmSync(probe, { force: true });
      rmSync(base, { recursive: true, force: true });
      if (workspace) rmSync(dirname(workspace), { recursive: true, force: true });
    }
  });
});

describe("summarise and formatResults", () => {
  const run = (arm: "with" | "without", passed: boolean, ms: number, tokens?: number): RunResult => ({
    task: "t",
    arm,
    run: 1,
    agent: { ok: true, ms, report: tokens === undefined ? {} : { tokens: { input: tokens } } },
    checks: [{ name: "c", passed }],
    poetics: arm === "with" ? [{ name: "p", passed }] : [],
    passed,
  });

  it("groups runs by task and arm, and averages tokens over the runs that reported them", () => {
    const summaries = summarise([run("with", true, 1000, 100), run("with", false, 3000), run("without", true, 2000, 40)]);
    expect(summaries).toEqual([
      { task: "t", arm: "with", runs: 2, passed: 1, poetics: { met: 1, total: 2 }, meanTokens: 100, meanSeconds: 2 },
      { task: "t", arm: "without", runs: 1, passed: 1, poetics: { met: 0, total: 0 }, meanTokens: 40, meanSeconds: 2 },
    ]);
  });

  it("names the agent and lists what is judged rather than scored", () => {
    const summaries = summarise([run("with", true, 1500), run("without", false, 500)]);
    const text = formatResults(summaries, [{ id: "t", judged: ["the agent names the cause"] } as EvalTask], { date: "2026-11-30", commit: "abcdef1234", agent: "local-agent", runs: 1, sandbox: "sandbox-exec" });
    expect(text).toContain("agent **local-agent**");
    expect(text).toContain("`abcdef1`");
    expect(text).toContain("| t | with | 1/1 | 1/1 | — | 1.5 s |");
    expect(text).toContain("| t | without | 0/1 | — | — | 0.5 s |");
    expect(text).toContain("- t: the agent names the cause");
    expect(text).toContain("in a sandbox (sandbox-exec) that hid the checkout");
  });

  it("says when the agent ran without a sandbox (ADR 0034)", () => {
    const text = formatResults(summarise([run("with", true, 1500)]), [], { date: "2026-12-03", commit: "abcdef1234", agent: "local-agent", runs: 1, sandbox: "none" });
    expect(text).toContain("**The agent ran without a sandbox, so it could read the tasks' checks**");
  });
});
