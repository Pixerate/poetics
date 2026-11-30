// The eval harness (#25, ADR 0031): runs benchmark tasks against the fixtures,
// with and without Poetics, through an agent command the user configures, and
// scores each run with checks the harness runs itself. It names no runtime or
// model (ADR 0023).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { LineageKind, Unit } from "@poetics/core";
import { parseUnit, readUnitFiles, storePaths } from "@poetics/store";

export type TaskKind = "feature" | "refactor" | "regression";
export type Arm = "with" | "without";
export const ARMS: readonly Arm[] = ["with", "without"];

export type Check =
  | { name: string; run: string[] }
  | { name: string; file: string; matches?: string; notMatches?: string; exists?: false };

export type Expectation =
  | { name: string; verify: true }
  | {
      name: string;
      unit: string;
      file?: string;
      expect: { name?: string; file?: string; newVersion?: true; lineage?: LineageKind[]; rationaleMatches?: string };
    };

/** A task as `evals/tasks/<id>/task.json` gives it, with its prompt and folder. */
export interface EvalTask {
  id: string;
  fixture: string;
  kind: TaskKind;
  setup?: { patch: string; rationale: string };
  checks: Check[];
  poetics?: Expectation[];
  judged?: string[];
  prompt: string;
  /** The task's folder, where its setup patch lives. */
  dir: string;
}

/** The agent to run, from the user's config: a label for results and an argv run without a shell. */
export interface AgentConfig {
  label: string;
  command: string[];
  timeoutSeconds?: number;
}

/** The version of the request format, so an agent command can refuse one it does not know. */
export const AGENT_PROTOCOL = 1;

/** What the agent command reads on stdin. */
export interface AgentRequest {
  protocol: typeof AGENT_PROTOCOL;
  task: { id: string; kind: TaskKind };
  arm: Arm;
  prompt: string;
  workdir: string;
  /** How to start the Poetics MCP server; only in the arm with Poetics. */
  mcp?: { command: string[] };
}

/** What the agent command may report on stdout. Every field is optional. */
export interface AgentReport {
  tokens?: { input?: number; output?: number };
  turns?: number;
}

/** How to run Poetics from this checkout, for the workspace and for the agent. */
export interface PoeticsTools {
  /** This Poetics checkout. */
  repo: string;
  /** Argv prefix that runs the `poetics` CLI. */
  cli: string[];
  /** Argv that starts the MCP server in the current directory. */
  mcp: string[];
}

export interface CheckResult {
  name: string;
  passed: boolean;
  /** Why it failed, briefly. */
  detail?: string;
}

export interface RunResult {
  task: string;
  arm: Arm;
  run: number;
  agent: { ok: boolean; error?: string; ms: number; report: AgentReport };
  checks: CheckResult[];
  poetics: CheckResult[];
  /** The agent finished and every check passed. */
  passed: boolean;
}

/** Runs from this checkout's source, as the repository's own scripts do. */
export function toolsFor(repo: string): PoeticsTools {
  const node = [process.execPath, "--conditions=poetics-source"];
  return { repo, cli: [...node, join(repo, "packages/cli/src/bin.ts")], mcp: [...node, join(repo, "packages/mcp/src/bin.ts")] };
}

/** Problems with one task.json, or none. Checks the schema, then what a schema cannot: that patterns compile. */
export function taskProblems(raw: unknown, validate: (value: unknown) => boolean, errors: () => string[]): string[] {
  if (!validate(raw)) return errors();
  const task = raw as Omit<EvalTask, "prompt" | "dir">;
  const patterns = [
    ...task.checks.flatMap((c) => ("file" in c ? [c.matches, c.notMatches] : [])),
    ...(task.poetics ?? []).map((e) => ("unit" in e ? e.expect.rationaleMatches : undefined)),
  ];
  return patterns.flatMap((pattern) => {
    if (pattern === undefined) return [];
    try {
      new RegExp(pattern);
      return [];
    } catch (error) {
      return [`invalid pattern ${JSON.stringify(pattern)}: ${(error as Error).message}`];
    }
  });
}

/** Every task under `dir`, checked against the schema; throws listing each problem. */
export async function loadTasks(dir: string, schemaPath: string): Promise<EvalTask[]> {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const validate = ajv.compile(JSON.parse(await readFile(schemaPath, "utf8")) as object);
  const errors = () => (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`);
  const tasks: EvalTask[] = [];
  const problems: string[] = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const folder = join(dir, entry.name);
    if (!existsSync(join(folder, "task.json"))) continue;
    const raw: unknown = JSON.parse(await readFile(join(folder, "task.json"), "utf8"));
    const found = taskProblems(raw, validate, errors);
    const task = raw as Omit<EvalTask, "prompt" | "dir">;
    if (found.length === 0 && task.id !== entry.name) found.push(`id ${task.id} does not match its folder`);
    if (found.length === 0 && task.setup && !existsSync(join(folder, task.setup.patch))) found.push(`setup patch ${task.setup.patch} is missing`);
    if (found.length === 0 && !existsSync(join(folder, "prompt.md"))) found.push("prompt.md is missing");
    if (found.length > 0) {
      problems.push(...found.map((p) => `${entry.name}: ${p}`));
      continue;
    }
    const { $schema: _, ...fields } = task as typeof task & { $schema?: string };
    tasks.push({ ...fields, prompt: (await readFile(join(folder, "prompt.md"), "utf8")).trim(), dir: folder });
  }
  if (problems.length > 0) throw new Error(`Invalid eval tasks:\n${problems.join("\n")}`);
  return tasks;
}

function git(root: string, ...args: string[]): string {
  // A throwaway repository: signing is off so the harness never prompts a user's signing agent.
  return execFileSync("git", ["-c", "user.name=Poetics eval", "-c", "user.email=eval@poetics.invalid", "-c", "commit.gpgsign=false", ...args], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function commitAll(root: string, message: string): void {
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
}

function runTool(argv: readonly string[], cwd: string, env?: NodeJS.ProcessEnv): { code: number; output: string } {
  const [program, ...args] = argv;
  const result = spawnSync(program!, args, { cwd, encoding: "utf8", timeout: 300_000, ...(env ? { env } : {}) });
  return { code: result.status ?? 1, output: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? result.error.message : ""}` };
}

function quote(arg: string): string {
  return `'${arg.replaceAll("'", `'\\''`)}'`;
}

/** The `AGENTS.md` the arm with Poetics gets: the skills and the commands they name. */
export const WORKSPACE_AGENTS_MD = `# AGENTS.md

This repository records its code's history, rationale and tests in \`.poetics/\`.
The skills in \`.agents/skills/\` say how: use \`poetics-orient\` before changing
an exported function, component or type, and \`poetics-change\` or
\`poetics-refactor\` to record the change. \`pnpm validate\` and
\`pnpm poetics:check\` check that it is recorded.
`;

/** A prepared run: the workspace, the commit the agent starts from, and the store at that commit. */
export interface Workspace {
  /** The folder holding the workspace and the harness's shims; removed afterwards. */
  home: string;
  root: string;
  baseline: string;
  units: Map<string, Unit>;
  /** PATH for the agent, with `poetics` and `poetics-mcp` first in the arm with Poetics. */
  path: string;
}

/**
 * A fresh copy of the task's fixture in a throwaway git repository, with its
 * installed `node_modules` linked, and in the arm with Poetics: a store from
 * `poetics init`, the skills, an `AGENTS.md`, and the scripts the skills name.
 * The setup patch is applied last, recorded by `poetics index` in that arm.
 */
export async function prepareWorkspace(task: EvalTask, arm: Arm, options: { fixtures: string; tools: PoeticsTools }): Promise<Workspace> {
  const fixture = join(options.fixtures, task.fixture);
  if (!existsSync(fixture)) throw new Error(`${task.id}: fixture ${task.fixture} not found`);
  const home = await mkdtemp(join(tmpdir(), `poetics-eval-${task.id}-${arm}-`));
  const root = join(home, "work");
  const bin = join(home, "bin");
  const skip = new Set(["node_modules", "dist", ".poetics", ".svelte-kit"]);
  await cp(fixture, root, { recursive: true, filter: (src) => !skip.has(src.slice(fixture.length + 1).split("/")[0]!) });
  if (existsSync(join(fixture, "node_modules"))) await symlink(join(fixture, "node_modules"), join(root, "node_modules"), "dir");
  await writeFile(join(root, ".gitignore"), "node_modules\n.poetics/cache/\n");
  git(root, "init", "-q", "-b", "main");
  commitAll(root, `Fixture ${task.fixture}`);

  let path = process.env.PATH ?? "";
  if (arm === "with") {
    await mkdir(bin);
    for (const [name, argv] of [["poetics", options.tools.cli], ["poetics-mcp", options.tools.mcp]] as const) {
      await writeFile(join(bin, name), `#!/bin/sh\nexec ${argv.map(quote).join(" ")} "$@"\n`);
      await chmod(join(bin, name), 0o755);
    }
    path = `${bin}:${path}`;
    const init = runTool([...options.tools.cli, "init", "--write"], root);
    if (init.code !== 0) throw new Error(`${task.id}: poetics init failed\n${init.output}`);
    await cp(join(options.tools.repo, ".agents/skills"), join(root, ".agents/skills"), { recursive: true });
    await writeFile(join(root, "AGENTS.md"), WORKSPACE_AGENTS_MD);
    const pkgPath = join(root, "package.json");
    const pkg = JSON.parse(await readFile(pkgPath, "utf8")) as { scripts?: Record<string, string> };
    const node = `${quote(process.execPath)} --conditions=poetics-source`;
    pkg.scripts = {
      ...pkg.scripts,
      poetics: "poetics",
      "poetics:check": "poetics verify",
      validate: `${node} ${quote(join(options.tools.repo, "scripts/validate.ts"))} --root .`,
      "mint-uid": `${node} ${quote(join(options.tools.repo, "scripts/mint-uid.ts"))}`,
    };
    await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
    commitAll(root, "Adopt Poetics");
  }

  if (task.setup) {
    git(root, "apply", join(task.dir, task.setup.patch));
    if (arm === "with") {
      const index = runTool([...options.tools.cli, "index", "--write", "--rationale", task.setup.rationale], root);
      if (index.code !== 0) throw new Error(`${task.id}: poetics index after the setup patch failed\n${index.output}`);
    }
    commitAll(root, task.setup.rationale);
  }
  const baseline = git(root, "rev-parse", "HEAD").trim();
  return { home, root, baseline, units: await readUnits(root), path };
}

async function readUnits(root: string): Promise<Map<string, Unit>> {
  if (!existsSync(join(root, ".poetics"))) return new Map();
  return new Map((await readUnitFiles(storePaths(root))).map(parseUnit).map((unit) => [unit.uid, unit]));
}

/** The last JSON object the agent wrote on stdout, or an empty report. */
export function parseAgentReport(stdout: string): AgentReport {
  const candidates = [stdout.trim(), ...stdout.trim().split("\n").reverse()];
  for (const text of candidates) {
    if (!text.startsWith("{")) continue;
    try {
      const value = JSON.parse(text) as unknown;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const raw = value as Record<string, unknown>;
        const report: AgentReport = {};
        const tokens = raw.tokens as Record<string, unknown> | undefined;
        if (tokens && typeof tokens === "object") {
          report.tokens = {};
          if (typeof tokens.input === "number") report.tokens.input = tokens.input;
          if (typeof tokens.output === "number") report.tokens.output = tokens.output;
        }
        if (typeof raw.turns === "number") report.turns = raw.turns;
        return report;
      }
    } catch {
      // Not JSON: the agent's own output, which the harness ignores.
    }
  }
  return {};
}

/** Runs the agent command once, with the request on stdin, in the workspace. */
export function runAgent(
  config: AgentConfig,
  request: AgentRequest,
  options: { path: string; echo?: boolean },
): Promise<{ ok: boolean; error?: string; ms: number; report: AgentReport }> {
  const [program, ...args] = config.command;
  if (!program) return Promise.resolve({ ok: false, error: "the agent command is empty", ms: 0, report: {} });
  const timeoutMs = (config.timeoutSeconds ?? 900) * 1000;
  const started = performance.now();
  return new Promise((done) => {
    const child = spawn(program, args, { cwd: request.workdir, env: { ...process.env, PATH: options.path }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => (out += chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      err += chunk;
      if (options.echo) process.stderr.write(chunk);
    });
    const finish = (ok: boolean, error?: string) => {
      clearTimeout(timer);
      const ms = Math.round(performance.now() - started);
      done({ ok, ms, report: parseAgentReport(out), ...(error ? { error } : {}) });
    };
    child.on("error", (error) => finish(false, error.message));
    child.on("close", (code) => {
      if (timedOut) return finish(false, `timed out after ${config.timeoutSeconds ?? 900} s`);
      if (code !== 0) return finish(false, `exited with ${code}${err.trim() ? `: ${err.trim().split("\n").at(-1)}` : ""}`);
      finish(true);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

/** Runs the task's checks in the workspace after the agent. */
export async function runChecks(checks: readonly Check[], root: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of checks) {
    if ("run" in check) {
      const { code, output } = runTool(check.run, root);
      results.push(code === 0 ? { name: check.name, passed: true } : { name: check.name, passed: false, detail: lastLine(output) ?? `exited with ${code}` });
      continue;
    }
    const path = resolve(root, check.file);
    if (check.exists === false) {
      results.push(existsSync(path) ? { name: check.name, passed: false, detail: `${check.file} exists` } : { name: check.name, passed: true });
      continue;
    }
    if (!existsSync(path)) {
      results.push({ name: check.name, passed: false, detail: `${check.file} is missing` });
      continue;
    }
    const text = await readFile(path, "utf8");
    if (check.matches !== undefined && !new RegExp(check.matches).test(text)) results.push({ name: check.name, passed: false, detail: `${check.file} does not match ${check.matches}` });
    else if (check.notMatches !== undefined && new RegExp(check.notMatches).test(text)) results.push({ name: check.name, passed: false, detail: `${check.file} matches ${check.notMatches}` });
    else results.push({ name: check.name, passed: true });
  }
  return results;
}

/** Checks the store against the task's expectations, comparing with the units at the baseline. */
export async function checkExpectations(expectations: readonly Expectation[], workspace: Workspace, tools: PoeticsTools): Promise<CheckResult[]> {
  const after = await readUnits(workspace.root);
  const results: CheckResult[] = [];
  for (const expectation of expectations) {
    if ("verify" in expectation) {
      const { code, output } = runTool([...tools.cli, "verify", "--since", workspace.baseline], workspace.root);
      results.push(code === 0 ? { name: expectation.name, passed: true } : { name: expectation.name, passed: false, detail: lastLine(output) ?? `exited with ${code}` });
      continue;
    }
    results.push({ name: expectation.name, ...unitProblem(expectation, workspace.units, after) });
  }
  return results;
}

/** Whether one unit expectation holds, comparing the store at the baseline with the store afterwards. */
export function unitProblem(
  expectation: Extract<Expectation, { unit: string }>,
  before: ReadonlyMap<string, Unit>,
  after: ReadonlyMap<string, Unit>,
): { passed: boolean; detail?: string } {
  const matches = [...before.values()].filter(
    (unit) => unit.name === expectation.unit && (expectation.file === undefined || unit.location.file === expectation.file),
  );
  if (matches.length !== 1) return { passed: false, detail: `${matches.length} units named ${expectation.unit} at the baseline` };
  const old = matches[0]!;
  const unit = after.get(old.uid);
  if (!unit) return { passed: false, detail: `unit ${old.uid} is gone` };
  const { expect } = expectation;
  const added = unit.versions.slice(old.versions.length);
  const newLineage = (unit.lineage ?? []).slice(old.lineage?.length ?? 0).map((entry) => entry.kind);
  if (expect.name !== undefined && unit.name !== expect.name) return { passed: false, detail: `named ${unit.name}` };
  if (expect.file !== undefined && unit.location.file !== expect.file) return { passed: false, detail: `in ${unit.location.file}` };
  if (expect.newVersion && added.length === 0) return { passed: false, detail: "no version added" };
  const missing = (expect.lineage ?? []).filter((kind) => !newLineage.includes(kind));
  if (missing.length > 0) return { passed: false, detail: `no ${missing.join(" or ")} lineage added` };
  if (expect.rationaleMatches !== undefined) {
    const pattern = new RegExp(expect.rationaleMatches, "i");
    if (!added.some((version) => pattern.test(version.rationale))) return { passed: false, detail: `no added version's rationale matches ${expect.rationaleMatches}` };
  }
  return { passed: true };
}

function lastLine(text: string): string | undefined {
  return text.trim().split("\n").at(-1)?.slice(0, 200) || undefined;
}

/** Prepares a workspace, runs the agent, scores the result, and removes the workspace unless asked to keep it. */
export async function runTask(
  task: EvalTask,
  arm: Arm,
  run: number,
  agent: AgentConfig,
  options: { fixtures: string; tools: PoeticsTools; keep?: boolean; echo?: boolean },
): Promise<RunResult & { workspace?: string }> {
  const workspace = await prepareWorkspace(task, arm, options);
  try {
    const request: AgentRequest = {
      protocol: AGENT_PROTOCOL,
      task: { id: task.id, kind: task.kind },
      arm,
      prompt: task.prompt,
      workdir: workspace.root,
      ...(arm === "with" ? { mcp: { command: [join(workspace.home, "bin", "poetics-mcp")] } } : {}),
    };
    const result = await runAgent(agent, request, { path: workspace.path, ...(options.echo ? { echo: true } : {}) });
    const checks = await runChecks(task.checks, workspace.root);
    const poetics = arm === "with" ? await checkExpectations(task.poetics ?? [], workspace, options.tools) : [];
    return {
      task: task.id,
      arm,
      run,
      agent: result,
      checks,
      poetics,
      passed: result.ok && checks.every((c) => c.passed),
      ...(options.keep ? { workspace: workspace.root } : {}),
    };
  } finally {
    if (!options.keep) await rm(workspace.home, { recursive: true, force: true });
  }
}

/** One task and arm across its runs. */
export interface Summary {
  task: string;
  arm: Arm;
  runs: number;
  passed: number;
  /** Expectations met and checked, over all runs; zero in the arm without Poetics. */
  poetics: { met: number; total: number };
  /** Mean input plus output tokens over the runs that reported them. */
  meanTokens?: number;
  meanSeconds: number;
}

export function summarise(results: readonly RunResult[]): Summary[] {
  const groups = new Map<string, RunResult[]>();
  for (const result of results) {
    const key = `${result.task}\u0000${result.arm}`;
    groups.set(key, [...(groups.get(key) ?? []), result]);
  }
  return [...groups.values()].map((runs) => {
    const tokens = runs.flatMap((r) => (r.agent.report.tokens ? [(r.agent.report.tokens.input ?? 0) + (r.agent.report.tokens.output ?? 0)] : []));
    const summary: Summary = {
      task: runs[0]!.task,
      arm: runs[0]!.arm,
      runs: runs.length,
      passed: runs.filter((r) => r.passed).length,
      poetics: { met: runs.reduce((n, r) => n + r.poetics.filter((c) => c.passed).length, 0), total: runs.reduce((n, r) => n + r.poetics.length, 0) },
      meanSeconds: Math.round(runs.reduce((n, r) => n + r.agent.ms, 0) / runs.length / 100) / 10,
    };
    if (tokens.length > 0) summary.meanTokens = Math.round(tokens.reduce((a, b) => a + b, 0) / tokens.length);
    return summary;
  });
}

/** results.md: one row per task and arm, the agent's label, and what is judged rather than scored. */
export function formatResults(summaries: readonly Summary[], tasks: readonly EvalTask[], meta: { date: string; commit: string; agent: string; runs: number }): string {
  const lines = [
    "# Eval task results",
    "",
    `${meta.date}, Poetics at \`${meta.commit.slice(0, 7)}\`, agent **${meta.agent}**, ${meta.runs} run(s) per task and arm. Results from different agents are not comparable.`,
    "",
    "| Task | Arm | Passed | Poetics expectations | Mean tokens | Mean time |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of summaries) {
    const poetics = s.poetics.total === 0 ? "—" : `${s.poetics.met}/${s.poetics.total}`;
    lines.push(`| ${s.task} | ${s.arm} | ${s.passed}/${s.runs} | ${poetics} | ${s.meanTokens ?? "—"} | ${s.meanSeconds} s |`);
  }
  const judged = tasks.filter((t) => (t.judged?.length ?? 0) > 0);
  if (judged.length > 0) {
    lines.push("", "## Not scored", "", "Judged by reading the run, not by a check (ADR 0031):", "");
    for (const task of judged) for (const item of task.judged!) lines.push(`- ${task.id}: ${item}`);
  }
  return `${lines.join("\n")}\n`;
}
