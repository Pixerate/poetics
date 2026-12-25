import { mkdir, mkdtemp, readFile, readdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyAgents, bundledSkillsDir, formatAgentsPlan, mirrorDir, outdatedSkills, planAgents, skillHash } from "./agents.ts";
import { write } from "./test-helpers.ts";

const SERVER = { command: "npx", args: ["--no-install", "poetics-mcp"] };

async function repo(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-agents-"));
  for (const [file, text] of Object.entries(files)) await write(root, file, text);
  return root;
}

const read = (root: string, file: string) => readFile(join(root, file), "utf8");

describe("planAgents and applyAgents", () => {
  it("adds the skills, the AGENTS.md pointer and the MCP server to an empty repository, and nothing on a second run", async () => {
    const root = await repo();
    const plan = await planAgents(root);
    expect(plan).toMatchObject({ pointer: "create", mcp: "create", notInstalled: ["@poetics/cli", "@poetics/mcp"] });
    expect(await readdir(root)).toEqual([]);
    expect(await applyAgents(root, plan)).toBe(plan.skills.length + 2);
    expect(await read(root, ".agents/skills/poetics-orient/reference.md")).toBe(await readFile(join(bundledSkillsDir(), "poetics-orient/reference.md"), "utf8"));
    expect(await read(root, "AGENTS.md")).toMatch(/^# AGENTS\.md\n\n## Poetics\n/);
    expect(JSON.parse(await read(root, ".mcp.json"))).toEqual({ mcpServers: { poetics: SERVER } });

    const again = await planAgents(root);
    expect(again).toMatchObject({ pointer: "present", mcp: "present" });
    expect(again.skills.every(({ action }) => action === "same")).toBe(true);
    expect(await applyAgents(root, again)).toBe(0);
    expect(formatAgentsPlan(again)).not.toContain("--write");
  });

  it("installs a framework's skill only where its adapter reads the code", async () => {
    const root = await repo();
    const skills = async (adapters: string[]) => (await planAgents(root, { adapters: adapters as never })).skills.map(({ path }) => path).filter((path) => path.includes("component"));
    expect(await skills(["typescript"])).toEqual([]);
    expect(await skills(["typescript", "react"])).toEqual([".agents/skills/poetics-react-component/SKILL.md"]);
    expect(await skills(["typescript", "svelte"])).toEqual([".agents/skills/poetics-svelte-component/SKILL.md"]);
  });

  it("keeps a skill someone edited and says how to replace it, but ignores line endings", async () => {
    const root = await repo({
      ".agents/skills/poetics-debug/SKILL.md": "ours\n",
      ".agents/skills/poetics-review/SKILL.md": (await readFile(join(bundledSkillsDir(), "poetics-review/SKILL.md"), "utf8")).replaceAll("\n", "\r\n"),
      ".agents/skills/house-style/SKILL.md": "theirs\n",
    });
    const plan = await planAgents(root);
    const action = (path: string) => plan.skills.find((file) => file.path === `.agents/skills/${path}/SKILL.md`)?.action;
    expect([action("poetics-debug"), action("poetics-review"), action("house-style")]).toEqual(["kept", "same", undefined]);
    await applyAgents(root, plan);
    expect(await read(root, ".agents/skills/poetics-debug/SKILL.md")).toBe("ours\n");
    expect(await read(root, ".agents/skills/house-style/SKILL.md")).toBe("theirs\n");
    expect(formatAgentsPlan(plan)).toContain("Kept, as they were edited here: .agents/skills/poetics-debug/SKILL.md. To take this version's, delete them");
  });

  describe("with skills from an earlier version (ADR 0049)", () => {
    // As CLI 0.31.0 shipped it: its hash is in skill-versions.json.
    const OLD = async () => (await read(import.meta.dirname, "../test-data/poetics-change-reference-0.31.0.md")).replaceAll("\r\n", "\n");
    const FILE = "poetics-change/reference.md";
    const current = () => readFile(join(bundledSkillsDir(), FILE), "utf8");

    it("updates one nobody edited, whatever its line endings, and keeps one with any edit", async () => {
      for (const text of [await OLD(), (await OLD()).replaceAll("\n", "\r\n")]) {
        const root = await repo({ [`.agents/skills/${FILE}`]: text });
        const plan = await planAgents(root);
        expect(plan.skills.find(({ source }) => source === FILE)?.action).toBe("update");
        expect(formatAgentsPlan(plan)).toContain(`Would update to this version's: .agents/skills/${FILE}`);
        expect(await outdatedSkills(root)).toEqual([`.agents/skills/${FILE}`]);
        expect(await applyAgents(root, plan)).toBe(plan.skills.length + 2);
        expect(await read(root, `.agents/skills/${FILE}`)).toBe(await current());
        expect(await outdatedSkills(root)).toEqual([]);
      }
      const edited = await repo({ [`.agents/skills/${FILE}`]: `${await OLD()}Ours.\n` });
      const plan = await planAgents(edited);
      expect(plan.skills.find(({ source }) => source === FILE)?.action).toBe("kept");
      expect(await outdatedSkills(edited)).toEqual([]);
      await applyAgents(edited, plan);
      expect(await read(edited, `.agents/skills/${FILE}`)).toBe(`${await OLD()}Ours.\n`);
    });

    it("leaves one edited after the plan was made", async () => {
      const root = await repo({ [`.agents/skills/${FILE}`]: await OLD() });
      const plan = await planAgents(root);
      await write(root, `.agents/skills/${FILE}`, "ours\n");
      await applyAgents(root, plan);
      expect(await read(root, `.agents/skills/${FILE}`)).toBe("ours\n");
    });

    it("updates a copy in .claude/skills without being asked, but adds nothing there", async () => {
      const root = await repo({ [`.claude/skills/${FILE}`]: await OLD() });
      expect(await outdatedSkills(root)).toEqual([`.claude/skills/${FILE}`]);
      await applyAgents(root, await planAgents(root));
      expect(await read(root, `.claude/skills/${FILE}`)).toBe(await current());
      expect(await readdir(join(root, ".claude/skills"))).toEqual(["poetics-change"]);
    });

    it("counts a file once when .claude/skills links to the skills", async () => {
      const root = await repo({ [`.agents/skills/${FILE}`]: await OLD() });
      await mkdir(join(root, ".claude"));
      await symlink("../.agents/skills", join(root, ".claude/skills"));
      expect(await outdatedSkills(root)).toEqual([`.agents/skills/${FILE}`]);
    });

    it("knows every skill it ships as a version of its own", async () => {
      const versions = JSON.parse(await read(import.meta.dirname, "../skill-versions.json")) as Record<string, string[]>;
      for (const { source } of (await planAgents(await repo(), { adapters: ["react", "svelte"] })).skills) {
        expect(versions[source], source).toContain(skillHash(await readFile(join(bundledSkillsDir(), source), "utf8")));
      }
    });
  });

  it("appends to AGENTS.md without changing what it says, and not when it already names the skills", async () => {
    const root = await repo({ "AGENTS.md": "# Rules\n\nBe kind." });
    const plan = await planAgents(root);
    expect(plan.pointer).toBe("append");
    await applyAgents(root, plan);
    expect(await read(root, "AGENTS.md")).toMatch(/^# Rules\n\nBe kind\.\n\n## Poetics\n/);
    expect((await planAgents(await repo({ "AGENTS.md": "Start with poetics-orient.\n" }))).pointer).toBe("present");
  });

  it("adds its server beside the others in .mcp.json, keeping the indentation", async () => {
    const root = await repo({ ".mcp.json": '{\n\t"other": 1,\n\t"mcpServers": {\n\t\t"docs": { "url": "https://example.com" }\n\t}\n}\n' });
    const plan = await planAgents(root);
    expect(plan.mcp).toBe("add");
    await applyAgents(root, plan);
    const text = await read(root, ".mcp.json");
    expect(JSON.parse(text)).toEqual({ other: 1, mcpServers: { docs: { url: "https://example.com" }, poetics: SERVER } });
    expect(text).toContain('\n\t"other": 1');
  });

  it("leaves a poetics server someone configured, and a file it cannot read, alone", async () => {
    const own = '{ "mcpServers": { "poetics": { "command": "mine" } } }';
    const root = await repo({ ".mcp.json": own });
    const plan = await planAgents(root);
    expect(plan.mcp).toBe("present");
    await applyAgents(root, plan);
    expect(await read(root, ".mcp.json")).toBe(own);
    for (const text of ['{ // comment\n "mcpServers": {} }', "[]", '{ "mcpServers": [] }']) {
      const odd = await repo({ ".mcp.json": text });
      const oddPlan = await planAgents(odd);
      expect(oddPlan.mcp).toBe("unreadable");
      await applyAgents(odd, oddPlan);
      expect(await read(odd, ".mcp.json")).toBe(text);
      expect(formatAgentsPlan(oddPlan)).toContain('Add this server to it: {"poetics":{"command":"npx"');
    }
  });

  it("copies the skills to a mirror when asked, also when the mirror links to the skills", async () => {
    const root = await repo();
    await applyAgents(root, await planAgents(root, { mirror: ".claude/skills" }));
    expect(await read(root, ".claude/skills/poetics-orient/SKILL.md")).toBe(await read(root, ".agents/skills/poetics-orient/SKILL.md"));

    const linked = await repo();
    await mkdir(join(linked, ".agents/skills"), { recursive: true });
    await mkdir(join(linked, ".claude"));
    await symlink("../.agents/skills", join(linked, ".claude/skills"));
    const plan = await planAgents(linked, { mirror: ".claude/skills" });
    expect(await applyAgents(linked, plan)).toBe(plan.skills.length / 2 + 2);
  });

  it("asks only for the packages package.json does not list", async () => {
    const root = await repo({ "package.json": JSON.stringify({ devDependencies: { "@poetics/cli": "^0.31.0" } }) });
    const plan = await planAgents(root);
    expect(plan.notInstalled).toEqual(["@poetics/mcp"]);
    expect(formatAgentsPlan(plan)).toContain("Install @poetics/mcp as a development dependency");
  });
});

describe("mirrorDir", () => {
  it("accepts a directory in the repository and refuses the rest", () => {
    expect(mirrorDir("./.claude/skills/")).toBe(".claude/skills");
    for (const dir of [".", "", "..", "../elsewhere", "a/../../b", "/etc"]) expect(mirrorDir(dir), dir).toBeUndefined();
  });
});

describe("the bundled skills", () => {
  it("name nothing that exists only in this repository", async () => {
    // Installed elsewhere, a link to docs/ is broken and "ADR 0014" is somebody else's decision.
    const files = (await readdir(bundledSkillsDir(), { recursive: true })).filter((file) => file.endsWith(".md"));
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const text = await readFile(join(bundledSkillsDir(), file), "utf8");
      expect(text, file).not.toMatch(/ADR \d|\.\.\/|docs\/|schemas\//);
      // A bare npx would fetch whatever holds the name on npm when the CLI is not installed.
      expect(text, file).not.toMatch(/npx (?!--no-install )/);
    }
  });
});
