// Mirrors .agents/skills/ (the source, in the Agent Skills format) to
// .claude/skills/ for runtimes that read only that directory (ADR 0023). With
// --check, exits 1 instead of writing when the mirror has drifted (CI runs this).
// Also adds each skill's hash to the versions the CLI ships, which is how it
// tells an old skill from an edited one (ADR 0049).
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { skillHash } from "../packages/cli/src/agents.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The skills source, relative to the repository root. */
export const SKILLS_SOURCE = ".agents/skills";
/** Directories kept identical to the source, for runtimes that read only their own. */
export const SKILLS_MIRRORS = [".claude/skills"] as const;
/** The hash of every version of every skill file, oldest first. Hashes are only ever added: removing one makes the CLI take an old skill for an edited one. */
export const SKILL_VERSIONS = "packages/cli/skill-versions.json";

/** Every file under `dir`, as sorted paths relative to it; empty when `dir` is missing. */
async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
}

/** The paths that differ between source and mirror: changed, missing from the mirror, or extra in it. */
export async function skillsDrift(root: string, mirror: string): Promise<string[]> {
  const source = join(root, SKILLS_SOURCE);
  const target = join(root, mirror);
  const [want, have] = await Promise.all([filesIn(source), filesIn(target)]);
  const drift = new Set(have.filter((file) => !want.includes(file)));
  for (const file of want) {
    const [a, b] = await Promise.all([readFile(join(source, file)), readFile(join(target, file)).catch(() => null)]);
    if (!b || !a.equals(b)) drift.add(file);
  }
  return [...drift].sort();
}

/** Returns the drifted paths per mirror. Without `check`, rewrites each drifted mirror from the source first. */
export async function syncSkills(root: string, check: boolean): Promise<Record<string, string[]>> {
  const result: Record<string, string[]> = {};
  if ((await filesIn(join(root, SKILLS_SOURCE))).length === 0) throw new Error(`No skills in ${SKILLS_SOURCE}/.`);
  for (const mirror of SKILLS_MIRRORS) {
    const drift = await skillsDrift(root, mirror);
    result[mirror] = drift;
    if (check || drift.length === 0) continue;
    const target = join(root, mirror);
    await rm(target, { recursive: true, force: true });
    for (const file of await filesIn(join(root, SKILLS_SOURCE))) {
      await mkdir(dirname(join(target, file)), { recursive: true });
      await writeFile(join(target, file), await readFile(join(root, SKILLS_SOURCE, file)));
    }
  }
  return result;
}

/** Returns the skill files whose text is not in the list of versions. Without `check`, adds them first. */
export async function recordSkillVersions(root: string, check: boolean): Promise<string[]> {
  const path = join(root, SKILL_VERSIONS);
  const versions = JSON.parse(await readFile(path, "utf8")) as Record<string, string[]>;
  const added: string[] = [];
  for (const file of await filesIn(join(root, SKILLS_SOURCE))) {
    const hash = skillHash(await readFile(join(root, SKILLS_SOURCE, file), "utf8"));
    if (versions[file]?.includes(hash)) continue;
    versions[file] = [...(versions[file] ?? []), hash];
    added.push(file);
  }
  if (!check && added.length > 0) await writeFile(path, `${JSON.stringify(Object.fromEntries(Object.entries(versions).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
  return added;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const rootFlag = argv.indexOf("--root");
  const root = rootFlag === -1 ? REPO_ROOT : resolve(argv[rootFlag + 1] ?? ".");
  const check = argv.includes("--check");
  const result = await syncSkills(root, check);
  const unrecorded = await recordSkillVersions(root, check);
  if (unrecorded.length > 0) {
    if (check) {
      console.error(`${SKILL_VERSIONS} lacks the current ${unrecorded.join(", ")}. Run \`pnpm skills\` and commit the result.`);
      process.exitCode = 1;
    } else console.log(`Added to ${SKILL_VERSIONS}: ${unrecorded.join(", ")}.`);
  }
  const drifted = Object.entries(result).filter(([, files]) => files.length > 0);
  if (!check) console.log(drifted.length === 0 ? "Skill mirrors are up to date." : `Mirrored ${SKILLS_SOURCE}/ to ${drifted.map(([m]) => `${m}/`).join(", ")}.`);
  else if (drifted.length === 0) console.log("Skill mirrors are up to date.");
  else {
    for (const [mirror, files] of drifted) console.error(`${mirror}/ differs from ${SKILLS_SOURCE}/: ${files.join(", ")}`);
    console.error(`Edit skills in ${SKILLS_SOURCE}/ only, then run \`pnpm skills\` and commit the result.`);
    process.exitCode = 1;
  }
}
