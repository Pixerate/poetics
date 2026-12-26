// The pre-push hook (ADR 0044): checks that what is about to be pushed is recorded and passes its tests.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Hash } from "@poetics/core";
import { storePaths } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";
import { planRecheck } from "./recheck.ts";
import type { TestPlan } from "./testing.ts";
import { treeHash } from "./tree.ts";

/** What the pushed refs mean for the checks. With no `base`, there is nothing to check, and `notes` says why. */
export interface PushPlan {
  /** What to compare with: the remote's default branch, or what the caller named. */
  base?: string;
  notes: string[];
}

/** The tests a push still needs. */
export interface PushTests {
  plan: TestPlan;
  /** Test files to run; empty with `plan.whole`, which needs them all. */
  files: string[];
  /** Whether nothing needs to run, since everything the change needs passed on exactly these files. */
  passed: boolean;
}

/** The hook file to install, or why it cannot be. */
export interface HookPlan {
  path: string;
  state: "new" | "current" | "outdated" | "blocked";
  /** For `blocked`: what is in the way. */
  reason?: string;
}

const MARK = "# Poetics pre-push hook";
/** What another hook or hook manager runs to include the check. */
export const HOOK_COMMAND = 'npx --no -- poetics hook pre-push "$@"';
const SCRIPT = `#!/bin/sh
${MARK}: checks that the change is recorded and passes its tests.
# Skip it once with: git push --no-verify
exec ${HOOK_COMMAND}
`;

/** Variables that tie git to one repository. GIT_CONFIG_* is left out: it holds the person's settings. */
const REPOSITORY_ENV = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_PREFIX", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_SHALLOW_FILE", "GIT_IMPLICIT_WORK_TREE"];

/**
 * Drops what git tells a hook about its repository. Left in place, a test that runs git in a repository of
 * its own would write to this one instead: git sets GIT_DIR when pushing from a worktree.
 */
export function leaveHookEnvironment(env: NodeJS.ProcessEnv): void {
  for (const name of REPOSITORY_ENV) delete env[name];
}

/**
 * Decides what to check from the lines git gives a pre-push hook, or for the current commit when there are
 * none to read (`undefined`). Only the checked-out commit can be checked, since the tests run on the files here.
 */
export function planPush(root: string, remote: string, lines: string | undefined, since?: string): PushPlan {
  const notes: string[] = [];
  if (lines !== undefined) {
    const head = tryGit(root, ["rev-parse", "HEAD"]);
    const branches = lines
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter(([, sha, to]) => to?.startsWith("refs/heads/") && sha !== undefined && !/^0+$/.test(sha));
    if (branches.length === 0) return { notes: ["No commits are being pushed to a branch, so there is nothing to check."] };
    const others = branches.filter(([, sha]) => sha !== head).map(([from]) => from!.replace("refs/heads/", ""));
    if (others.length > 0) notes.push(`Not checked: ${others.join(", ")}. Only the checked-out commit can be.`);
    if (others.length === branches.length) return { notes };
  }
  const base = since ?? defaultBranch(root, remote);
  if (base === undefined) {
    return { notes: [...notes, `Not checked: the default branch of ${remote} is not known here. Run git remote set-head ${remote} --auto, or pass --since <ref>.`] };
  }
  const dirty = uncommitted(root).filter((path) => !path.startsWith(".poetics/evidence/"));
  if (dirty.length > 0) notes.push(`${dirty.length} uncommitted file(s), such as ${dirty[0]}, are not in the push, but the checks see them.`);
  return { base, notes };
}

function defaultBranch(root: string, remote: string): string | undefined {
  const named = tryGit(root, ["symbolic-ref", "--short", `refs/remotes/${remote}/HEAD`]);
  if (named !== undefined) return named;
  return [`${remote}/main`, `${remote}/master`].find((ref) => tryGit(root, ["rev-parse", "--verify", `refs/remotes/${ref}`]) !== undefined);
}

/** Files that differ from the last commit, new ones included. */
function uncommitted(root: string, ...paths: string[]): string[] {
  const out = tryGit(root, ["status", "--porcelain", "--no-renames", "--untracked-files=all", "-z", "--", ...paths]) ?? "";
  return out.split("\0").filter(Boolean).map((entry) => entry.slice(3));
}

/** Recorded runs that are not committed, so not in the push. */
export function uncommittedEvidence(root: string): string[] {
  return uncommitted(root, ".poetics/evidence");
}

/** Leaves out tests that a recorded run, or the last push from here, shows passing on exactly these files. */
export async function testsForPush(root: string, since: string, config: PoeticsConfig): Promise<PushTests> {
  const { tests: plan, unrecorded } = await planRecheck(root, since, config);
  const needed = plan.whole.length + unrecorded.length + plan.adapters.length > 0;
  if (!needed) return { plan, files: [], passed: true };
  const last = await readFile(passFile(root), "utf8").then((text) => JSON.parse(text) as { tree?: Hash; base?: string }, () => undefined).catch(() => undefined);
  const passed = last?.tree !== undefined && last.base === plan.base && last.tree === (await treeHash(root, config));
  return { plan, files: passed ? [] : unrecorded, passed };
}

/** Remembers, on this machine only, that the tests a change since `base` needs passed on these files. */
export async function rememberPass(root: string, base: string, tree: Hash): Promise<void> {
  await mkdir(storePaths(root).cache, { recursive: true });
  await writeFile(passFile(root), `${JSON.stringify({ tree, base })}\n`);
}

function passFile(root: string): string {
  return join(storePaths(root).cache, "pre-push.json");
}

/** Where the hook goes, and whether anything is in its place. Never plans to replace a hook Poetics did not write. */
export function planHook(root: string): HookPlan {
  const found = tryGit(root, ["rev-parse", "--git-path", "hooks/pre-push"]);
  if (found === undefined) return { path: "", state: "blocked", reason: "this is not a git repository" };
  const path = resolve(root, found);
  // A hook manager owns that folder, and may be shared by every repository on the machine.
  if (tryGit(root, ["config", "core.hooksPath"])) return { path, state: "blocked", reason: "core.hooksPath is set, so something else manages the hooks" };
  if (!existsSync(path)) return { path, state: "new" };
  const text = readFileSync(path, "utf8");
  if (text === SCRIPT) return { path, state: "current" };
  return text.includes(MARK) ? { path, state: "outdated" } : { path, state: "blocked", reason: "there is a pre-push hook already" };
}

/** Writes the hook. Refuses a blocked plan. */
export async function applyHook(plan: HookPlan): Promise<void> {
  if (plan.state === "blocked") throw new Error(formatHookPlan(plan));
  await mkdir(dirname(plan.path), { recursive: true });
  await writeFile(plan.path, SCRIPT);
  await chmod(plan.path, 0o755);
}

export function formatHookPlan(plan: HookPlan, written = false): string {
  if (plan.state === "blocked") return `Hook not installed: ${plan.reason}. Add this line to your own pre-push hook instead:\n  ${HOOK_COMMAND}`;
  if (written) return `Wrote ${plan.path}. Skip it once with git push --no-verify; delete the file to remove it.`;
  return plan.state === "current" ? `${plan.path} is up to date.` : `Would write ${plan.path}. Run with --write to write it.`;
}

function tryGit(root: string, args: readonly string[]): string | undefined {
  try {
    const out = execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    return args.includes("-z") ? out : out.trim();
  } catch {
    return undefined;
  }
}
