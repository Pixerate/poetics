import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILLS_MIRRORS, SKILLS_SOURCE, SKILL_VERSIONS, recordSkillVersions, skillsDrift, syncSkills } from "./skills.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function put(root: string, file: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), text);
}

async function repo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-skills-"));
  await put(root, ".agents/skills/a/SKILL.md", "---\nname: a\n---\n");
  await put(root, ".agents/skills/b/SKILL.md", "---\nname: b\n---\n");
  return root;
}

describe("recordSkillVersions", () => {
  it("adds the hash of a new text after the ones it has, and only reports when checking", async () => {
    const root = await repo();
    await put(root, SKILL_VERSIONS, `{ "a/SKILL.md": ["git:old"] }`);
    const versions = async () => JSON.parse(await readFile(join(root, SKILL_VERSIONS), "utf8")) as Record<string, string[]>;
    expect(await recordSkillVersions(root, true)).toEqual(["a/SKILL.md", "b/SKILL.md"]);
    expect(await versions()).toEqual({ "a/SKILL.md": ["git:old"] });
    await recordSkillVersions(root, false);
    expect(await versions()).toEqual({ "a/SKILL.md": ["git:old", expect.stringMatching(/^git:[0-9a-f]{40}$/)], "b/SKILL.md": [expect.stringMatching(/^git:/)] });
    expect(await recordSkillVersions(root, true)).toEqual([]);
  });
});

describe("syncSkills", () => {
  it("writes a missing mirror, after which the check passes", async () => {
    const root = await repo();
    expect(await syncSkills(root, true)).toEqual({ ".claude/skills": ["a/SKILL.md", "b/SKILL.md"] });
    await syncSkills(root, false);
    expect(await readFile(join(root, ".claude/skills/b/SKILL.md"), "utf8")).toBe("---\nname: b\n---\n");
    expect(await syncSkills(root, true)).toEqual({ ".claude/skills": [] });
  });

  it("reports edited and extra mirror files, and removes the extras when it writes", async () => {
    const root = await repo();
    await syncSkills(root, false);
    await put(root, ".claude/skills/a/SKILL.md", "edited in the mirror\n");
    await put(root, ".claude/skills/stray/SKILL.md", "only in the mirror\n");
    expect(await skillsDrift(root, ".claude/skills")).toEqual(["a/SKILL.md", "stray/SKILL.md"]);
    await syncSkills(root, false);
    expect(await skillsDrift(root, ".claude/skills")).toEqual([]);
    await expect(readFile(join(root, ".claude/skills/stray/SKILL.md"))).rejects.toThrow();
  });

  it("does not write when checking", async () => {
    const root = await repo();
    await syncSkills(root, true);
    await expect(readFile(join(root, ".claude/skills/a/SKILL.md"))).rejects.toThrow();
  });

  it("refuses a repository with no skills, rather than emptying the mirror", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-skills-"));
    await expect(syncSkills(root, false)).rejects.toThrow("No skills in .agents/skills/.");
  });

  it("ships the reference a skill points to in its own folder", async () => {
    const skills = await readdir(join(REPO_ROOT, SKILLS_SOURCE));
    const pointing: string[] = [];
    for (const skill of skills) {
      // Line wrapping does not matter to the phrase.
      const text = (await readFile(join(REPO_ROOT, SKILLS_SOURCE, skill, "SKILL.md"), "utf8")).replace(/\s+/g, " ");
      if (!text.includes("`reference.md` in this skill's folder")) continue;
      pointing.push(skill);
      expect(existsSync(join(REPO_ROOT, SKILLS_SOURCE, skill, "reference.md")), skill).toBe(true);
    }
    expect(pointing.sort()).toEqual(["poetics-change", "poetics-orient", "poetics-refactor"]);
  });

  it("asks a regression fix's rationale to name the symptom and its cause", async () => {
    // An eval run fixed the bug but wrote a rationale no later search for the symptom would find.
    const text = (await readFile(join(REPO_ROOT, SKILLS_SOURCE, "poetics-debug", "SKILL.md"), "utf8")).replace(/\s+/g, " ");
    expect(text).toContain("Make the fix's rationale say it fixes a regression");
    expect(text).toContain("the version or commit that caused it");
  });

  it("checks a change with one verify, not the MCP tool and then the CLI", async () => {
    // Evals: agents ran both, then each again after every fix, about five calls a task.
    for (const skill of ["poetics-change", "poetics-refactor"]) {
      const text = (await readFile(join(REPO_ROOT, SKILLS_SOURCE, skill, "SKILL.md"), "utf8")).replace(/\s+/g, " ");
      expect(text, skill).not.toMatch(/`poetics_(verify|status)`[^.]*then `poetics verify`/);
      expect(text, skill).toContain("`poetics verify` once");
    }
  });

  it("does not send poetics-change to another skill before it starts", async () => {
    // Each skill an agent activates stays in its context for every later turn.
    const text = (await readFile(join(REPO_ROOT, SKILLS_SOURCE, "poetics-change", "SKILL.md"), "utf8")).replace(/\s+/g, " ");
    expect(text).not.toContain("Use `poetics-orient` first");
  });

  it("says when verify calls docs stale, so agents need not read its code", async () => {
    // Evals: two of three runs grepped the CLI's built code for staleDocs, about eight turns each.
    const text = (await readFile(join(REPO_ROOT, SKILLS_SOURCE, "poetics-change", "SKILL.md"), "utf8")).replace(/\s+/g, " ");
    expect(text).toContain("`stale-docs`");
    expect(text).toContain("only after an `interface` change");
    expect(text).toContain("copies an edited doc comment");
  });

  it("keeps this repository's mirrors identical to .agents/skills", async () => {
    for (const mirror of SKILLS_MIRRORS) expect(await skillsDrift(REPO_ROOT, mirror)).toEqual([]);
  });
});
