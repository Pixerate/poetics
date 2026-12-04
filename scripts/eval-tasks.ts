// The eval harness (#25, ADR 0031):
// `pnpm eval:tasks [--agent <config.json>] [--only id] [--arms with,without] [--runs N] [--keep] [--echo]`.
// Runs each task in evals/tasks/ against its fixture through the configured agent command,
// with and without Poetics, and writes evals/tasks/results.md and results.json.
// The agent config (default evals/tasks/agent.json, gitignored) is {"label", "command", "timeoutSeconds"?, "sandbox"?, "env"?}.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARMS, deployTools, formatResults, loadTasks, runTask, sandboxFor, stageFixture, summarise } from "./lib/agent-eval.ts";
import type { AgentConfig, Arm, RunResult } from "./lib/agent-eval.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TASKS = join(REPO_ROOT, "evals", "tasks");

export interface EvalArgs {
  agent: string;
  only?: string;
  arms: Arm[];
  runs: number;
  keep: boolean;
  echo: boolean;
}

/** The command line, or a usage error. */
export function parseArgs(argv: readonly string[]): EvalArgs {
  const value = (flag: string): string | undefined => {
    const at = argv.indexOf(flag);
    if (at === -1) return undefined;
    const next = argv[at + 1];
    if (next === undefined || next.startsWith("--")) throw new Error(`${flag} needs a value`);
    return next;
  };
  const arms = (value("--arms") ?? ARMS.join(",")).split(",");
  const unknown = arms.filter((arm) => !(ARMS as readonly string[]).includes(arm));
  if (unknown.length > 0) throw new Error(`unknown arm ${unknown.join(", ")}; use with and/or without`);
  const runs = Number(value("--runs") ?? "1");
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer");
  const only = value("--only");
  return {
    agent: resolve(value("--agent") ?? join(TASKS, "agent.json")),
    ...(only ? { only } : {}),
    arms: arms as Arm[],
    runs,
    keep: argv.includes("--keep"),
    echo: argv.includes("--echo"),
  };
}

/** The agent config, checked: a label and a non-empty argv of strings. */
export function parseAgentConfig(raw: unknown): AgentConfig {
  const config = raw as Partial<AgentConfig> | null;
  if (!config || typeof config !== "object") throw new Error("the agent config is not a JSON object");
  if (typeof config.label !== "string" || config.label.trim() === "") throw new Error("the agent config needs a label");
  if (!Array.isArray(config.command) || config.command.length === 0 || config.command.some((arg) => typeof arg !== "string")) {
    throw new Error("the agent config needs a command: a non-empty array of strings");
  }
  if (config.timeoutSeconds !== undefined && (typeof config.timeoutSeconds !== "number" || config.timeoutSeconds <= 0)) {
    throw new Error("timeoutSeconds must be a positive number");
  }
  if (config.sandbox !== undefined && typeof config.sandbox !== "boolean") throw new Error("sandbox must be true or false");
  if (config.env !== undefined && (!Array.isArray(config.env) || config.env.some((name) => typeof name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)))) {
    throw new Error("env must be an array of environment variable names");
  }
  return {
    label: config.label,
    command: config.command,
    ...(config.timeoutSeconds !== undefined ? { timeoutSeconds: config.timeoutSeconds } : {}),
    ...(config.sandbox !== undefined ? { sandbox: config.sandbox } : {}),
    ...(config.env !== undefined ? { env: config.env } : {}),
  };
}

if (import.meta.main) {
  let args: EvalArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`pnpm eval:tasks: ${(error as Error).message}`);
    process.exit(2);
  }
  if (!existsSync(args.agent)) {
    console.error(`No agent config at ${args.agent}. Copy evals/tasks/agent.example.json to evals/tasks/agent.json and set its command (see evals/tasks/README.md).`);
    process.exit(2);
  }
  const agent = parseAgentConfig(JSON.parse(await readFile(args.agent, "utf8")));
  const tasks = (await loadTasks(TASKS, join(REPO_ROOT, "schemas", "eval-task.schema.json"))).filter((t) => args.only === undefined || t.id === args.only);
  if (tasks.length === 0) {
    console.error(args.only ? `No task ${args.only}` : "No tasks");
    process.exit(2);
  }
  // Poetics and the fixtures are deployed outside the checkout, so no workspace can reach the tasks (ADR 0031),
  // and the agent runs in a sandbox that hides the checkout where the platform has one (ADR 0034).
  const sandbox = sandboxFor(agent);
  if (!sandbox) console.error("The agent will run without a sandbox, so it can read the tasks' checks; results.md will say so (ADR 0034).");
  const session = await mkdtemp(join(tmpdir(), "poetics-eval-session-"));
  const results: Array<RunResult & { workspace?: string }> = [];
  try {
    console.error("Building and deploying Poetics…");
    const tools = await deployTools(REPO_ROOT, join(session, "tools"));
    for (const task of tasks) {
      const fixture = await stageFixture(REPO_ROOT, join(REPO_ROOT, "evals", "fixtures"), task.fixture, join(session, "fixtures"));
      for (const arm of args.arms) {
        for (let run = 1; run <= args.runs; run++) {
          console.error(`${task.id} (${arm}, run ${run}/${args.runs})…`);
          const result = await runTask(task, arm, run, agent, { fixture, tools, checkout: REPO_ROOT, keep: args.keep, echo: args.echo });
          const failed = [...result.checks, ...result.poetics].filter((c) => !c.passed);
          console.error(`  ${result.passed ? "passed" : "failed"}${result.agent.error ? `: agent ${result.agent.error}` : ""}${failed.map((c) => `\n  ✗ ${c.name}${c.detail ? `: ${c.detail}` : ""}`).join("")}`);
          if (result.workspace) console.error(`  kept ${result.workspace}`);
          results.push(result);
        }
      }
    }
  } finally {
    // Kept workspaces run the deployed tools, so those stay too.
    if (!args.keep) await rm(session, { recursive: true, force: true });
  }
  const date = new Date().toISOString().slice(0, 10);
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  const summaries = summarise(results);
  const meta = { date, commit, agent: agent.label, runs: args.runs, sandbox: sandbox ?? "none" };
  await writeFile(join(TASKS, "results.json"), `${JSON.stringify({ ...meta, command: agent.command, summaries, results }, null, 2)}\n`);
  await writeFile(join(TASKS, "results.md"), formatResults(summaries, tasks, meta));
  console.log(formatResults(summaries, tasks, meta));
}
