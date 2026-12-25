// Copies the skills into packages/cli/skills/, which the package publishes, so `poetics init --agents`
// installs the ones written for that version of the CLI (ADR 0046). Run by the CLI's build.
import { cp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SKILLS_SOURCE } from "./skills.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Replaces `target` with a copy of the skills in `source`. */
export async function bundleSkills(source: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  await cp(source, target, { recursive: true });
}

if (import.meta.main) {
  await bundleSkills(join(REPO_ROOT, SKILLS_SOURCE), join(REPO_ROOT, "packages", "cli", "skills"));
}
