// The eval harness (#25, ADR 0031): runs benchmark tasks against the fixtures,
// with and without Poetics, through an agent command the user configures, and
// scores each run with checks the harness runs itself. It names no runtime or
// model (ADR 0023).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { constants, existsSync, mkdirSync, realpathSync } from "node:fs";
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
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
  /** False runs the agent without the sandbox that hides the checkout (ADR 0034). Default true. */
  sandbox?: boolean;
  /** Names of environment variables the agent's runtime needs, such as its API key, passed on beside the basic ones (ADR 0034). */
  env?: string[];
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

/** How the harness and the agent run Poetics. */
export interface PoeticsTools {
  /** Holds `poetics` and `poetics-mcp`, put first on the agent's PATH in the arm with Poetics. */
  bin: string;
  /** Argv prefix that runs the `poetics` CLI, for setting up and checking workspaces. */
  cli: string[];
  /** The skills, copied to the workspace's `.agents/skills/`. */
  skills: string;
  /** The folder the tools are deployed in, which the sandboxed agent may read (ADR 0034). */
  root: string;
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

async function writeShims(bin: string, shims: Record<string, readonly string[]>): Promise<void> {
  await mkdir(bin, { recursive: true });
  for (const [name, argv] of Object.entries(shims)) {
    await writeFile(join(bin, name), `#!/bin/sh\nexec ${argv.map(quote).join(" ")} "$@"\n`);
    await chmod(join(bin, name), 0o755);
  }
}

/**
 * Runs Poetics from this checkout's source. The shims and scripts lead into
 * the checkout, where the tasks and their answers are, so this is for the
 * harness's own tests only (ADR 0031).
 */
export async function sourceTools(repo: string, home: string): Promise<PoeticsTools> {
  const node = [process.execPath, "--conditions=poetics-source"];
  const cli = [...node, join(repo, "packages/cli/src/bin.ts")];
  const bin = join(home, "bin");
  await writeShims(bin, { poetics: cli, "poetics-mcp": [...node, join(repo, "packages/mcp/src/bin.ts")] });
  return { bin, cli, skills: join(repo, ".agents/skills"), root: home };
}

function pnpm(args: readonly string[], cwd: string): void {
  const result = spawnSync("pnpm", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`pnpm ${args.join(" ")} failed\n${result.stdout ?? ""}${result.stderr ?? ""}${result.error?.message ?? ""}`);
}

/**
 * Builds Poetics and deploys the CLI and MCP server, with their dependencies,
 * into `home`, outside the checkout: nothing on the agent's PATH or in its
 * workspace links back to where the tasks are (ADR 0031). The skills name only
 * `poetics` commands, so the workspace needs no scripts of its own (ADR 0033).
 */
export async function deployTools(repo: string, home: string): Promise<PoeticsTools> {
  pnpm(["build"], repo);
  for (const name of ["cli", "mcp"]) pnpm(["--filter", `@poetics/${name}`, "deploy", "--prod", "--prefer-offline", join(home, name)], repo);
  // The schemas ship inside @poetics/store, so the deployed CLI validates without the checkout (ADR 0033).
  await cp(join(repo, ".agents/skills"), join(home, "skills"), { recursive: true });
  const cli = [process.execPath, join(home, "cli", "dist", "bin.js")];
  const bin = join(home, "bin");
  await writeShims(bin, { poetics: cli, "poetics-mcp": [process.execPath, join(home, "mcp", "dist", "bin.js")] });
  return { bin, cli, skills: join(home, "skills"), root: home };
}

/**
 * A fixture ready to copy into workspaces, under `stage`. One with dependencies
 * is deployed from the repository's lockfile with its own node_modules, so a
 * workspace never links into the checkout and an agent that installs or edits a
 * package changes only its own copy, and its lockfile is already as pnpm will
 * rewrite it. One with none is copied as it is.
 */
export async function stageFixture(repo: string, fixtures: string, name: string, stage: string): Promise<string> {
  const source = join(fixtures, name);
  const target = join(stage, name);
  if (existsSync(target)) return target;
  if (!existsSync(source)) throw new Error(`fixture ${name} not found`);
  const pkg = JSON.parse(await readFile(join(source, "package.json"), "utf8")) as { name: string; dependencies?: object; devDependencies?: object };
  const hasDependencies = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length > 0;
  if (hasDependencies) {
    pnpm(["--filter", pkg.name, "deploy", "--prefer-offline", target], repo);
    // pnpm adds its own version to a deployed lockfile the first time any command runs there. Run one now, so an
    // agent's first `pnpm check` does not leave a lockfile change it then spends turns on.
    pnpm(["--version"], target);
  }
  else await cp(source, target, { recursive: true, filter: (src) => !/[/\\](node_modules|dist|\.poetics)([/\\]|$)/.test(src.slice(source.length)) });
  return target;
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

/** The `AGENTS.md` both arms get, so the arms differ only by Poetics (ADR 0031). */
export const BASE_AGENTS_MD = `# AGENTS.md

A small sample app. Make the change you are asked for, with tests for it, and
run \`pnpm check\` and \`pnpm test\` before you finish: they type-check the app
and run its tests.
`;

/** What the arm with Poetics adds to \`AGENTS.md\`: the skills and the command that checks the record. */
export const POETICS_AGENTS_MD = `
## Poetics

This repository records its code's history, rationale and tests in \`.poetics/\`.
The skills in \`.agents/skills/\` say how: use \`poetics-orient\` before changing
an exported function, component or type, and \`poetics-change\` or
\`poetics-refactor\` to record the change. When something that used to work
is broken, use \`poetics-debug\` to find the recorded change that broke it
before you fix it. \`poetics verify\` checks that the change is recorded.
`;

/** A prepared run: the workspace, the commit the agent starts from, and the store at that commit. */
export interface Workspace {
  /** The folder holding the workspace; removed afterwards. */
  home: string;
  root: string;
  baseline: string;
  units: Map<string, Unit>;
  /** PATH for the agent, with `poetics` and `poetics-mcp` first in the arm with Poetics. */
  path: string;
}

/**
 * A fresh copy of the staged fixture, with its own `node_modules`, in a
 * throwaway git repository, and an `AGENTS.md` in both arms. The arm with
 * Poetics adds a store from `poetics init`, the skills, and a Poetics section in
 * `AGENTS.md`. The setup patch is applied
 * last, recorded by `poetics index` in that arm.
 */
export async function prepareWorkspace(task: EvalTask, arm: Arm, options: { fixture: string; tools: PoeticsTools }): Promise<Workspace> {
  const home = await mkdtemp(join(tmpdir(), "poetics-eval-"));
  const root = join(home, "work");
  // Links inside node_modules are relative to it, so they stay valid when copied as links. Cloned where the disk can.
  await cp(options.fixture, root, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  await writeFile(join(root, ".gitignore"), "node_modules\n.poetics/cache/\n");
  await writeFile(join(root, "AGENTS.md"), BASE_AGENTS_MD);
  git(root, "init", "-q", "-b", "main");
  // Agents read history with git log -p and git show, and the lockfile alone was about 40K characters of it,
  // in every call after. Committed as usual, but shown as "Binary files differ"; local, so no file says so.
  const attributes = ["pnpm-lock.yaml -diff"];
  await mkdir(join(root, ".git/info"), { recursive: true });
  await writeFile(join(root, ".git/info/attributes"), `${attributes.join("\n")}\n`);
  commitAll(root, `Fixture ${task.fixture}`);

  let path = process.env.PATH ?? "";
  if (arm === "with") {
    path = `${options.tools.bin}:${path}`;
    // Skills say to run it through the package manager; with it only on PATH, npx went to the registry and failed,
    // and agents spent turns finding it. Linked where an install would put it; node_modules is not committed.
    await mkdir(join(root, "node_modules/.bin"), { recursive: true });
    await symlink(join(options.tools.bin, "poetics"), join(root, "node_modules/.bin/poetics"));
    const init = runTool([...options.tools.cli, "init", "--write"], root);
    if (init.code !== 0) throw new Error(`${task.id}: poetics init failed\n${init.output}`);
    await cp(options.tools.skills, join(root, ".agents/skills"), { recursive: true });
    // The skills reach the agent through its skill tool; their text in history is the same again, about 40K.
    attributes.push(".agents/skills/** -diff");
    await writeFile(join(root, ".git/info/attributes"), `${attributes.join("\n")}\n`);
    await writeFile(join(root, "AGENTS.md"), BASE_AGENTS_MD + POETICS_AGENTS_MD);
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

/** The sandbox the agent runs in on this platform, or undefined where there is none or the config turns it off (ADR 0034). */
export function sandboxFor(config: AgentConfig, platform: NodeJS.Platform = process.platform): "sandbox-exec" | undefined {
  return config.sandbox !== false && platform === "darwin" ? "sandbox-exec" : undefined;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const sbplString = (path: string) => `"${path.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/**
 * A macOS sandbox profile that hides the folders in `hide`, and every path
 * starting with one of `hidePrefixes`, apart from the folders in `allow`, from
 * reading and writing. Everything else stays as the user's account has it, so
 * the agent's runtime keeps its own configuration and temporary files
 * (ADR 0034). The last matching rule wins. The folders above an allowed one
 * may be stat-ed but not listed or read, since resolving a real path, as Node
 * does for every script it runs, stats each of them.
 */
export function sandboxProfile(paths: { hide: readonly string[]; hidePrefixes?: readonly string[]; allow: readonly string[] }): string {
  const parents = new Set<string>();
  for (const path of paths.allow) {
    for (let at = dirname(path); at !== dirname(at); at = dirname(at)) parents.add(at);
    parents.add("/");
  }
  const rule = (kind: string, paths: Iterable<string>) => [...paths].map((p) => `(${kind} ${sbplString(p)})`).join(" ");
  return [
    "(version 1)",
    "(allow default)",
    `(deny file-read* file-write* ${[rule("subpath", paths.hide), ...(paths.hidePrefixes ?? []).map((p) => `(regex ${sbplString(`^${escapeRegExp(p)}`)})`)].join(" ")})`,
    `(allow file-read* file-write* ${rule("subpath", paths.allow)})`,
    `(allow file-read-metadata ${rule("literal", parents)})`,
  ].join("\n");
}

/** What every agent gets from the harness's environment, whatever its runtime: who and where the user is, and how to print. */
export const BASE_AGENT_ENV: readonly string[] = ["HOME", "USER", "LOGNAME", "SHELL", "LANG", "TERM", "TZ"];

/**
 * The agent's environment: only the basic variables, the locale, and the ones
 * the agent config names, never anything that names the checkout. The
 * harness's environment can hold credentials of whatever started it, and an
 * agent that prints its environment sends them to its model. pnpm also points
 * `INIT_CWD` and `npm_*` at the checkout and puts its `node_modules/.bin` on
 * PATH, which would lead the agent straight to the tasks' checks (ADR 0034).
 */
export function agentEnv(env: NodeJS.ProcessEnv, options: { checkouts: readonly string[]; path: string; tmp?: string; pass?: readonly string[] }): NodeJS.ProcessEnv {
  // A value names the checkout when its path appears whole, not as the start of a longer name.
  const names = (value: string) =>
    options.checkouts.some((c) => {
      for (let at = value.indexOf(c); at !== -1; at = value.indexOf(c, at + 1)) if (!/[\w.-]/.test(value[at + c.length] ?? "")) return true;
      return false;
    });
  const inside = (dir: string) => options.checkouts.some((c) => dir === c || dir.startsWith(c + sep));
  const pass = new Set([...BASE_AGENT_ENV, ...(options.pass ?? [])]);
  const result: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || name === "PATH" || !(pass.has(name) || /^LC_/.test(name)) || names(value)) continue;
    result[name] = value;
  }
  result.PATH = options.path.split(":").filter((dir) => dir !== "" && !inside(dir)).join(":");
  if (options.tmp !== undefined) result.TMPDIR = options.tmp;
  return result;
}

/** What the agent may not see, and the folders it works in, for the sandbox (ADR 0034). */
export interface Isolation {
  /** The checkout, which holds every task's checks. */
  checkout: string;
  /** The run's own folder, holding the workspace; the agent's TMPDIR goes in it. */
  home: string;
  /** The deployed tools. */
  tools: string;
}

/** Runs the agent command once, with the request on stdin, in the workspace. */
export function runAgent(
  config: AgentConfig,
  request: AgentRequest,
  options: { path: string; echo?: boolean; isolate?: Isolation },
): Promise<{ ok: boolean; error?: string; ms: number; report: AgentReport }> {
  if (config.command.length === 0) return Promise.resolve({ ok: false, error: "the agent command is empty", ms: 0, report: {} });
  let command = config.command;
  let env = agentEnv(process.env, { checkouts: [], path: options.path, pass: config.env ?? [] });
  if (options.isolate) {
    const real = (path: string) => realpathSync(path);
    const { checkout, home, tools } = options.isolate;
    const tmp = join(real(home), "tmp");
    mkdirSync(tmp, { recursive: true });
    env = agentEnv(process.env, { checkouts: [...new Set([checkout, real(checkout)])], path: options.path, tmp, pass: config.env ?? [] });
    if (sandboxFor(config) === "sandbox-exec") {
      // Every eval folder in the temporary directory, which holds other runs' workspaces and the staged fixtures.
      // Not the whole directory: macOS tools such as mktemp write there whatever TMPDIR says.
      const profile = sandboxProfile({ hide: [real(checkout)], hidePrefixes: [join(real(tmpdir()), "poetics-eval-")], allow: [real(home), real(tools)] });
      command = ["/usr/bin/sandbox-exec", "-p", profile, ...config.command];
    }
  }
  const [program, ...args] = command as [string, ...string[]];
  const timeoutMs = (config.timeoutSeconds ?? 900) * 1000;
  const started = performance.now();
  return new Promise((done) => {
    // Its own process group, so a timeout ends whatever the command started too, not only the command:
    // a wrapper's agent would otherwise run on, holding the output open, long after the limit.
    const child = spawn(program, args, { cwd: request.workdir, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
    const killGroup = () => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        // The group has already gone.
      }
    };
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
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
    // Once the command is done, anything it left running, such as an MCP server, goes too.
    child.on("exit", killGroup);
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
  options: { fixture: string; tools: PoeticsTools; checkout: string; keep?: boolean; echo?: boolean },
): Promise<RunResult & { workspace?: string }> {
  const workspace = await prepareWorkspace(task, arm, options);
  try {
    const request: AgentRequest = {
      protocol: AGENT_PROTOCOL,
      task: { id: task.id, kind: task.kind },
      arm,
      prompt: task.prompt,
      workdir: workspace.root,
      ...(arm === "with" ? { mcp: { command: [join(options.tools.bin, "poetics-mcp")] } } : {}),
    };
    const isolate = { checkout: options.checkout, home: workspace.home, tools: options.tools.root };
    const result = await runAgent(agent, request, { path: workspace.path, isolate, ...(options.echo ? { echo: true } : {}) });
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
export function formatResults(
  summaries: readonly Summary[],
  tasks: readonly EvalTask[],
  meta: { date: string; commit: string; agent: string; runs: number; sandbox: string },
): string {
  const sandbox =
    meta.sandbox === "none"
      ? " **The agent ran without a sandbox, so it could read the tasks' checks** (ADR 0034)."
      : ` The agent ran in a sandbox (${meta.sandbox}) that hid the checkout.`;
  const lines = [
    "# Eval task results",
    "",
    `${meta.date}, Poetics at \`${meta.commit.slice(0, 7)}\`, agent **${meta.agent}**, ${meta.runs} run(s) per task and arm. Results from different agents are not comparable.${sandbox}`,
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
