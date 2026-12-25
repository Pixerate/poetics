import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gitBlobHash, isUid } from "@poetics/core";
import { COMMANDS } from "./commands.ts";
import { VERSION, run } from "./run.ts";
import { FN_A, makeGitRepo, unitFor, write, writeUnitFile } from "./test-helpers.ts";

async function exec(...argv: string[]) {
  return execIn(process.cwd(), ...argv);
}

async function execIn(root: string, ...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, { out: (t) => out.push(t), err: (t) => err.push(t) }, root);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("poetics CLI", () => {
  it("prints short help: every command with its brief, and how to get a command's own", async () => {
    const { code, out } = await exec();
    expect(code).toBe(0);
    for (const command of COMMANDS) expect(out).toMatch(new RegExp(`^  ${command.name} +${command.brief.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
    expect(out).toContain("Run poetics <command> --help");
    // Short enough to read in one go: one line per command, none wrapped by long usages or summaries.
    expect(out.split("\n").length).toBeLessThanOrEqual(COMMANDS.length + 8);
    expect(Math.max(...out.split("\n").map((line) => line.length))).toBeLessThanOrEqual(80);
    expect((await exec("--help")).out).toBe(out);
  });

  it("gives every command a brief of one short line", () => {
    for (const command of COMMANDS) {
      expect(command.brief.length, command.name).toBeGreaterThan(0);
      expect(command.brief.length, command.name).toBeLessThanOrEqual(60);
    }
  });

  it("prints a command's usage and summary for poetics <command> --help, -h and poetics help <command>, and exits 0", async () => {
    const index = COMMANDS.find((command) => command.name === "index")!;
    const help = await exec("index", "--help");
    expect(help).toEqual({ code: 0, out: `Usage: ${index.usage}\n\n${index.summary}`, err: "" });
    expect(await exec("index", "-h")).toEqual(help);
    expect(await exec("help", "index")).toEqual(help);
    // Wherever the flag is, the command does not run.
    expect(await exec("index", "--write", "--help")).toEqual(help);
    expect(JSON.parse((await exec("log", "--help", "--json")).out)).toEqual(COMMANDS.find((command) => command.name === "log"));
  });

  it("exits 2 for help on an unknown command", async () => {
    const { code, err } = await exec("help", "frobnicate");
    expect(code).toBe(2);
    expect(err).toBe("Unknown command: frobnicate. Run poetics help.");
  });

  it("prints help as JSON for agents", async () => {
    const { out } = await exec("help", "--json");
    expect(JSON.parse(out)).toEqual({ version: VERSION, commands: COMMANDS });
  });

  it("prints the version matching package.json", async () => {
    const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect((await exec("--version")).out).toBe(pkg.version);
  });

  it("exits 2 for unknown commands", async () => {
    const { code, err } = await exec("frobnicate", "--json");
    expect(code).toBe(2);
    expect(JSON.parse(err)).toMatchObject({ error: "unknown-command" });
  });

  describe("changes", () => {
    // Signing off and a fixed identity, so tests never prompt the user's signer.
    const git = (root: string, ...args: string[]) =>
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], {
        cwd: root,
        encoding: "utf8",
      });
    const unit = (rationales: string[]) => ({
      uid: "01JB8K0000000000000000000A",
      kind: "function",
      framework: "none",
      name: "formatPrice",
      location: { file: "src/price.ts" },
      versions: rationales.map((rationale, i) => ({
        contentHash: `git:${String(i + 1).repeat(40)}`,
        provisional: true,
        parent: i === 0 ? null : `git:${String(i).repeat(40)}`,
        change: i === 0 ? "created" : "behaviour",
        actor: { kind: "human" },
        rationale,
      })),
    });

    async function repo(): Promise<string> {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-"));
      await mkdir(join(root, ".poetics", "units"), { recursive: true });
      const file = join(root, ".poetics", "units", "01JB8K0000000000000000000A.json");
      await writeFile(file, JSON.stringify(unit(["Seed"])));
      git(root, "init", "-q", "-b", "main");
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", "Seed");
      await writeFile(file, JSON.stringify(unit(["Seed", "Round half up"])));
      git(root, "commit", "-q", "-am", "Fix rounding");
      return root;
    }

    it("prints the changes between two refs", async () => {
      const root = await repo();
      const { code, out } = await execIn(root, "changes", "HEAD~1", "HEAD");
      expect(code).toBe(0);
      expect(out).toContain("Fix rounding\n  ~ formatPrice (function, src/price.ts) behaviour\n      Round half up");
    });

    it("prints the change set as JSON for agents", async () => {
      const root = await repo();
      const { out } = await execIn(root, "changes", "HEAD~1", "HEAD", "--json");
      expect(JSON.parse(out)).toMatchObject({ commits: [{ subject: "Fix rounding", units: [{ name: "formatPrice" }] }], unrecorded: [] });
    });

    it("exits 2 for unknown refs, extra arguments and the planned --impact", async () => {
      const root = await repo();
      expect(JSON.parse((await execIn(root, "changes", "nope", "--json")).err)).toMatchObject({
        error: "invalid-argument",
        message: "Unknown git ref: nope",
      });
      expect((await execIn(root, "changes", "a", "b", "c")).code).toBe(2);
      expect(JSON.parse((await execIn(root, "changes", "--impact", "--json")).err)).toMatchObject({ error: "not-implemented" });
    });
  });

  it("exits 2 with a structured error for planned commands", async () => {
    const { code, err } = await exec("impact", "--json");
    expect(code).toBe(2);
    expect(JSON.parse(err)).toMatchObject({ error: "not-implemented", command: "impact" });
  });

  describe("log and why", () => {
    it("answer for a unit of this repository by name, uid or file#name", async () => {
      const log = await exec("log", "packages/store/src/index-db.ts#searchUnits");
      expect(log.code).toBe(0);
      expect(log.out).toMatch(/^searchUnits \(function, packages\/store\/src\/index-db\.ts\)/);
      expect(log.out).toMatch(/#0 created/);

      const why = JSON.parse((await exec("why", "searchUnits", "--json")).out) as { name: string; chain: Array<{ seq: number; change: string }> };
      expect(why.name).toBe("searchUnits");
      expect(why.chain[0]).toMatchObject({ seq: 0, change: "created" });

      const json = JSON.parse((await exec("log", "searchUnits", "--json")).out) as { uid: string; versions: Array<{ seq: number }> };
      expect(json.versions[0]!.seq).toBe(json.versions.length - 1);
      expect((await exec("why", json.uid)).out).toContain("Why searchUnits");
    });

    it("exit 2 for a missing, unknown or ambiguous unit", async () => {
      expect(JSON.parse((await exec("log", "--json")).err)).toMatchObject({ error: "usage", command: "log" });
      expect(JSON.parse((await exec("why", "noSuchUnit", "--json")).err)).toMatchObject({ error: "invalid-argument", command: "why" });
      // Io is exported by more than one module here.
      const ambiguous = await exec("log", "Io");
      expect(ambiguous.code).toBe(2);
      expect(ambiguous.err).toMatch(/Io is ambiguous/);
    });
  });

  describe("test", () => {
    const UID = "01JB8K0000000000000000000A";
    const repo = async (test?: object) => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"], ...(test ? { test } : {}) }));
      execFileSync("git", ["add", "-A"], { cwd: root });
      execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "config"], { cwd: root });
      return root;
    };
    const exits = (code: number) => ({ command: [process.execPath, "-e", `process.exit(${code})`, "--"] });
    const edit = (root: string) => write(root, "src/a.ts", FN_A.replace("1", "2"));

    it("exits 0 when the affected tests pass or there are none, and 1 when they fail", async () => {
      const [passing, failing] = [await repo(exits(0)), await repo(exits(7))];
      expect(await execIn(failing, "test")).toMatchObject({ code: 0, out: expect.stringMatching(/No tests to run\.$/) });
      await edit(passing);
      await edit(failing);
      expect(await execIn(passing, "test")).toMatchObject({ code: 0, out: expect.stringContaining("1 test file(s):\n  src/a.test.ts") });
      expect((await execIn(failing, "test")).code).toBe(1);
      expect(JSON.parse((await execIn(failing, "test", "--json")).out)).toMatchObject({ files: ["src/a.test.ts"], whole: [], exitCode: 7 });
    });

    it("lists without running with --list, and needs a command otherwise", async () => {
      const root = await repo();
      await edit(root);
      expect(await execIn(root, "test", "--list")).toMatchObject({ code: 0, out: expect.stringContaining("src/a.test.ts") });
      expect(JSON.parse((await execIn(root, "test", "--list", "--json")).out)).not.toHaveProperty("exitCode");
      const result = await execIn(root, "test");
      expect(result.code).toBe(2);
      expect(result.err).toMatch(/Set the command that runs your tests/);
    });

    it("exits 2 for bad arguments, unknown refs and a command that cannot start", async () => {
      const root = await repo({ command: ["no-such-program-here"] });
      expect((await execIn(root, "test", "main")).code).toBe(2);
      expect((await execIn(root, "test", "--since", "nope")).code).toBe(2);
      await edit(root);
      expect(await execIn(root, "test")).toMatchObject({ code: 2, err: expect.stringContaining("could not run no-such-program-here") });
    });
  });

  describe("verify", () => {
    const UID = "01JB8K0000000000000000000A";
    const config = JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] });
    const repo = async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      return root;
    };

    it("passes a clean tree and exits 1 on an unrecorded change", async () => {
      const root = await repo();
      expect((await execIn(root, "verify")).code).toBe(0);

      await write(root, "src/a.ts", FN_A.replace("1", "2"));
      const result = await execIn(root, "verify");
      expect(result.code).toBe(1);
      expect(result.err).toContain("error: stale: src/a.ts");
      expect(result.out).toMatch(/1 code file\(s\), 0 unit file\(s\) changed; 1 error\(s\), 0 warning\(s\)\.$/);
    });

    it("says that warnings do not fail it, only when there are some", async () => {
      const root = await repo();
      expect((await execIn(root, "verify")).out).not.toMatch(/Warnings do not fail verify/);
      // A TODO with no reference is a warning and nothing else.
      await write(root, "src/a.ts", `${FN_A}\n// TODO: tidy\n`);
      const result = await execIn(root, "verify");
      expect(result.code).toBe(0);
      expect(result.err).toMatch(/^warning: unreferenced-todo: src\/a\.ts: /);
      expect(result.out).toMatch(/0 error\(s\), 1 warning\(s\)\. Warnings do not fail verify; each says what would clear it, and some may be left as they are\.$/);
    });

    it("warns once about skills left from an earlier version, until init --agents updates them (ADR 0049)", async () => {
      const root = await repo();
      const old = await readFile(join(import.meta.dirname, "../test-data/poetics-change-reference-0.31.0.md"), "utf8");
      await write(root, ".agents/skills/poetics-change/reference.md", old);
      const result = await execIn(root, "verify");
      expect(result.code).toBe(0);
      expect(result.err).toBe("warning: outdated-skills: .agents/skills: 1 skill file(s) are from an earlier version of Poetics and unedited; run poetics init --agents --write to update them");
      expect((await execIn(root, "init", "--agents", "--write")).out).toContain("Updated to this version's: .agents/skills/poetics-change/reference.md");
      expect((await execIn(root, "verify")).err).not.toContain("outdated-skills");
    });

    it("emits the report as JSON and compares with --since", async () => {
      const root = await repo();
      expect(JSON.parse((await execIn(root, "verify", "--json", "--since", "HEAD")).out)).toMatchObject({ findings: [] });
    });

    it("validates the store against the schemas it ships, and exits 1 on an invalid file", async () => {
      const root = await repo();
      await write(root, ".poetics/config.json", JSON.stringify({ ...JSON.parse(config), bogus: true }));
      const result = await execIn(root, "verify");
      expect(result.code).toBe(1);
      expect(result.err).toMatch(/error: store: \.poetics\/config\.json: \/ must NOT have additional properties/);
      const report = JSON.parse((await execIn(root, "verify", "--json")).out) as { findings: Array<{ kind: string; severity: string }> };
      expect(report.findings[0]).toMatchObject({ kind: "store", severity: "error" });
    });

    it("fails a changed unit with no recorded run only when the config sets policy.requireEvidence (ADR 0040)", async () => {
      const root = await repo();
      const changed = FN_A.replace("1", "2");
      await write(root, "src/a.ts", `${changed}\n`);
      const unit = unitFor(UID, "a", FN_A);
      const created = unit.versions[0]!;
      unit.versions.push({ ...created, contentHash: gitBlobHash(changed), parent: created.contentHash, change: "behaviour", rationale: "Return 2" });
      await writeUnitFile(root, unit);
      const byDefault = await execIn(root, "verify");
      expect(byDefault.code).toBe(0);
      expect(byDefault.err).toMatch(/warning: unverified: /);
      await write(root, ".poetics/config.json", JSON.stringify({ ...JSON.parse(config), policy: { requireEvidence: true } }));
      const required = await execIn(root, "verify");
      expect(required.code).toBe(1);
      expect(required.err).toMatch(/error: unverified: .*policy\.requireEvidence is set/);
    });

    it("exits 2 for bad arguments and unknown refs", async () => {
      const root = await repo();
      expect(JSON.parse((await execIn(root, "verify", "--since", "--json")).err)).toMatchObject({ error: "usage" });
      expect((await execIn(root, "verify", "main")).code).toBe(2);
      const unknown = await execIn(root, "verify", "--since", "nope", "--json");
      expect(unknown.code).toBe(2);
      expect(JSON.parse(unknown.err)).toMatchObject({ error: "invalid-argument", command: "verify" });
    });
  });

  describe("uid", () => {
    it("prints one uid by default and as many as asked, distinct, as text or JSON", async () => {
      const one = await exec("uid");
      expect(one.code).toBe(0);
      expect(isUid(one.out)).toBe(true);
      const { uids } = JSON.parse((await exec("uid", "3", "--json")).out) as { uids: string[] };
      expect(uids).toHaveLength(3);
      expect(new Set(uids).size).toBe(3);
      expect(uids.every(isUid)).toBe(true);
    });

    it("exits 2 for a count that is not a positive integer, or extra arguments", async () => {
      for (const argv of [["0"], ["x"], ["1.5"], ["2", "3"]]) {
        expect(JSON.parse((await exec("uid", ...argv, "--json")).err)).toMatchObject({ error: "usage", command: "uid" });
      }
    });
  });

  describe("gotchas", () => {
    const UID = "01JB8K0000000000000000000A";
    const note = {
      id: "01JB8N0000000000000000000N",
      kind: "gotcha",
      area: "tooling",
      title: "Thing breaks",
      symptoms: ["boom"],
      cause: "Because.",
      fix: "Don't.",
      anchors: { units: [{ uid: UID }] },
      status: "active",
      actor: { kind: "human" },
    };
    const repo = async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/notes/01JB8N0000000000000000000N.json", JSON.stringify(note));
      return root;
    };

    it("--check fails before GOTCHAS.md is written, then passes, and fails again after a hand edit", async () => {
      const root = await repo();
      const before = await execIn(root, "gotchas", "--check");
      expect(before.code).toBe(1);
      expect(before.err).toMatch(/out of date/);

      expect((await execIn(root, "gotchas")).out).toBe("GOTCHAS.md written.");
      const written = await readFile(join(root, "GOTCHAS.md"), "utf8");
      expect(written).toContain("### Thing breaks");
      expect(written).toContain("- **Applies to:** `a`");
      expect(JSON.parse((await execIn(root, "gotchas", "--check", "--json")).out)).toEqual({ file: "GOTCHAS.md", status: "up-to-date" });

      await writeFile(join(root, "GOTCHAS.md"), `${written}edited by hand\n`);
      expect((await execIn(root, "gotchas", "--check")).err).toMatch(/out of date/);
    });

    it("leaves a hand-written GOTCHAS.md alone, says so and exits 1", async () => {
      const root = await repo();
      await writeFile(join(root, "GOTCHAS.md"), "# Our gotchas\n");
      for (const args of [["gotchas"], ["gotchas", "--check"]]) {
        const { code, err } = await execIn(root, ...args);
        expect([code, err]).toEqual([1, expect.stringContaining("was not generated by Poetics")]);
      }
      expect(JSON.parse((await execIn(root, "gotchas", "--json")).out)).toEqual({ file: "GOTCHAS.md", status: "not-generated" });
      expect(await readFile(join(root, "GOTCHAS.md"), "utf8")).toBe("# Our gotchas\n");
    });

    it("finds this repository's GOTCHAS.md up to date with its notes", async () => {
      expect((await exec("gotchas", "--check")).code).toBe(0);
    });

    it("exits 2 for unknown arguments", async () => {
      expect(JSON.parse((await exec("gotchas", "--write", "--json")).err)).toMatchObject({ error: "usage", command: "gotchas" });
    });
  });

  describe("coverage", () => {
    const UID = "01JB8K0000000000000000000A";
    const config = { version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] };

    it("reports coverage and exits 1 below a policy threshold", async () => {
      const root = await makeGitRepo(UID);
      await write(root, "src/b.ts", "// TODO: name this\nexport function b() {}\n");
      await write(root, ".poetics/config.json", JSON.stringify({ ...config, policy: { coverage: { tracked: 1 } } }));
      const result = await execIn(root, "coverage", "--json");
      expect(result.code).toBe(1);
      const report = JSON.parse(result.out) as { overall: { tracked: unknown; fresh: { ratio: number } }; failures: Array<{ metric: string }> };
      expect(report.overall.tracked).toEqual({ covered: 1, total: 2, ratio: 0.5 });
      expect(report.overall.fresh.ratio).toBe(1);
      expect(report.failures.map((f) => f.metric)).toEqual(["tracked"]);
      expect((JSON.parse(result.out) as { inCode: unknown }).inCode).toEqual({ stubs: 0, todos: 1, unreferencedTodos: 1 });
      expect((await execIn(root, "coverage")).out).toContain("tracked");
    });

    it("exits 0 when every threshold is met, and 2 for extra arguments", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", JSON.stringify({ ...config, policy: { coverage: { tracked: 1 } } }));
      expect((await execIn(root, "coverage")).code).toBe(0);
      expect((await execIn(root, "coverage", "extra")).code).toBe(2);
    });
  });

  describe("hash and rehash", () => {
    const UID = "01JB8K0000000000000000000A";
    const config = JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] });

    it("prints a file's unit hashes, as text or JSON, and refuses an unknown unit", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      const text = await execIn(root, "hash", "src/a.ts");
      expect(text.code).toBe(0);
      expect(text.out).toMatch(/^a \(function, lines 1-3\)\n {2}contentHash {3}b3:[0-9a-f]{64}\n {2}interfaceHash b3:/);
      expect(JSON.parse((await execIn(root, "hash", "src/a.ts#a", "--json")).out)).toMatchObject({ file: "src/a.ts", units: [{ name: "a" }] });
      expect(JSON.parse((await execIn(root, "hash", "src/a.ts#nope", "--json")).err)).toMatchObject({ error: "invalid-argument" });
      expect((await execIn(root, "hash")).code).toBe(2);
    });

    it("plans by default, writes with --write as the given actor, and checks its flags", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      const dry = await execIn(root, "rehash");
      expect([dry.code, dry.out]).toEqual([0, "Would rehash 1 unit(s); 0 skipped; 0 already on b3: hashes."]);
      const written = JSON.parse((await execIn(root, "rehash", "--write", "--agent", "claude-code", "--model", "m", "--json")).out) as { written: number };
      expect(written.written).toBe(1);
      const unit = JSON.parse(await readFile(join(root, ".poetics/units", `${UID}.json`), "utf8")) as { versions: Array<{ change: string; actor: unknown }> };
      expect(unit.versions.at(-1)).toMatchObject({ change: "rehash", actor: { kind: "agent", tool: "claude-code", model: "m", reviewed: false } });
      expect((await execIn(root, "rehash")).out).toBe("Would rehash 0 unit(s); 0 skipped; 1 already on b3: hashes.");
      expect((await execIn(root, "rehash", "--model", "m")).code).toBe(2);
      expect((await execIn(root, "rehash", "--agent")).code).toBe(2);
      expect((await execIn(root, "rehash", "--force")).code).toBe(2);
    });

    it("exits 1 when units are skipped", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      await write(root, "src/a.ts", "export function a() {\n  return 2;\n}\n");
      const result = await execIn(root, "rehash");
      expect(result.code).toBe(1);
      expect(result.out).toMatch(/^skipped: src\/a\.ts#a/);
    });
  });

  describe("evidence prune", () => {
    it("lists by default, deletes with --write, and checks its arguments", async () => {
      const root = await makeGitRepo("01JB8K0000000000000000000A");
      await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] }));
      const id = "01JB8K0000000000000000001A";
      const hash = `b3:${"0".repeat(64)}`;
      const tool = { name: "x", version: "1" };
      const run = { id, actor: { kind: "human" }, runner: tool, runtime: tool, lockfile: { file: "gone.lock", hash }, testFiles: [{ file: "src/a.test.ts", hash, tests: [{ name: "t", outcome: "passed" }] }], units: { "01JB8K0000000000000000000A": { contentHash: hash, closureHash: hash } } };
      await write(root, `.poetics/evidence/${id}.json`, JSON.stringify(run));
      expect(await execIn(root, "evidence", "prune")).toMatchObject({ code: 0, out: `would delete: .poetics/evidence/${id}.json\nWould delete 1 stale evidence file(s); 0 still current.` });
      expect(await readdir(join(root, ".poetics/evidence"))).toHaveLength(1);
      await rm(join(root, "src/a.ts"));
      expect(await execIn(root, "evidence", "prune", "--write")).toMatchObject({ code: 1, err: expect.stringContaining("Run poetics index --write first") });
      await write(root, "src/a.ts", FN_A);
      expect(JSON.parse((await execIn(root, "evidence", "prune", "--write", "--json")).out)).toMatchObject({ deleted: 1, kept: 0 });
      expect(await readdir(join(root, ".poetics/evidence"))).toEqual([]);
      for (const args of [["evidence"], ["evidence", "list"], ["evidence", "prune", "--force"]]) expect((await execIn(root, ...args)).code).toBe(2);
    });
  });

  describe("docs sync", () => {
    const UID = "01JB8K0000000000000000000A";
    const config = JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] });
    const withDocs = async (root: string, docs: string) => {
      const path = join(root, ".poetics/units", `${UID}.json`);
      await writeFile(path, JSON.stringify({ ...JSON.parse(await readFile(path, "utf8")), docs }, null, 2));
    };

    it("plans by default, writes with --write, and checks its arguments", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      await withDocs(root, "Returns one.");
      const dry = await execIn(root, "docs", "sync");
      expect([dry.code, dry.out]).toEqual([0, `would write: src/a.ts#a (${UID})\nWould write 1 doc comment(s); 0 differ; 0 skipped; 0 in sync.`]);
      const written = JSON.parse((await execIn(root, "docs", "sync", "--write", "--json")).out) as { written: number };
      expect(written.written).toBe(1);
      expect(await readFile(join(root, "src/a.ts"), "utf8")).toBe(`/** Returns one. */\n${FN_A}\n`);
      expect((await execIn(root, "docs", "sync")).out).toBe("Would write 0 doc comment(s); 0 differ; 0 skipped; 1 in sync.");
      for (const args of [["docs"], ["docs", "pull"], ["docs", "sync", "--force"]]) {
        expect(JSON.parse((await execIn(root, ...args, "--json")).err)).toMatchObject({ error: "usage", command: "docs" });
      }
    });

    it("exits 1 when a doc comment differs from the stored docs, and leaves it", async () => {
      const root = await makeGitRepo(UID);
      await write(root, ".poetics/config.json", config);
      await write(root, "src/a.ts", `/** Code docs. */\n${FN_A}\n`);
      await withDocs(root, "Stored docs.");
      const result = await execIn(root, "docs", "sync", "--write");
      expect(result.code).toBe(1);
      expect(result.out).toMatch(/^differs: src\/a\.ts#a/);
      expect(await readFile(join(root, "src/a.ts"), "utf8")).toBe(`/** Code docs. */\n${FN_A}\n`);
    });
  });

  describe("index", () => {
    const config = JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] });
    const fresh = async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-index-"));
      execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
      await write(root, ".poetics/config.json", config);
      await write(root, "src/a.ts", "export function a() {\n  return 1;\n}\n");
      return root;
    };

    it("plans by default and records with --write, as the given actor", async () => {
      const root = await fresh();
      const dry = await execIn(root, "index");
      expect(dry.code).toBe(0);
      expect(dry.out).toMatch(/^\+ src\/a\.ts#a \(function, new uid [0-9A-Z]{26}\)\nNo rationale yet/);
      expect(dry.out).toContain("Would record: 0 moved, 0 changed, 1 new, 0 removed, 0 relinked, 0 linked, 0 reclassified, 0 redocumented, 0 queued, 0 up to date.");
      // The dry run ends with the whole command that records it, so an agent need not guess the flags.
      expect(dry.out.split("\n").at(-1)).toMatch(/To record it, run: poetics index --write --rationale "<why>"$/);
      const named = await execIn(root, "index", "--agent", "claude-code", "--rationale", "Adds a");
      expect(named.out).toMatch(/To record it, run: poetics index --agent claude-code --rationale 'Adds a' --write$/);

      const written = await execIn(root, "index", "--write", "--rationale", "Seed", "--agent", "claude-code", "--json");
      expect(JSON.parse(written.out)).toMatchObject({ written: 1, created: [{ name: "a" }] });
      const units = await readdir(join(root, ".poetics/units"));
      const unit = JSON.parse(await readFile(join(root, ".poetics/units", units[0]!), "utf8")) as { versions: Array<{ actor: unknown }> };
      expect(unit.versions[0]!.actor).toEqual({ kind: "agent", tool: "claude-code", reviewed: false });
      expect((await execIn(root, "index")).out).toBe("Nothing to record: 0 moved, 0 changed, 0 new, 0 removed, 0 relinked, 0 linked, 0 reclassified, 0 redocumented, 0 queued, 1 up to date.");
    });

    it("exits 2 for bad flags, an unknown ref or a write with no rationale, and 1 when matches are queued", async () => {
      const root = await fresh();
      expect((await execIn(root, "index", "--rationale")).code).toBe(2);
      expect((await execIn(root, "index", "--model", "m")).code).toBe(2);
      expect((await execIn(root, "index", "extra")).code).toBe(2);
      expect(JSON.parse((await execIn(root, "index", "--write", "--json")).err)).toMatchObject({ error: "usage", message: expect.stringContaining("No rationale") });

      const twin = "export function x(n: number) {\n  let s = 0;\n  for (let i = 0; i < n; i++) s += i * 2;\n  return s;\n}\n";
      await write(root, "src/a.ts", twin + twin.replace("function x(", "function y("));
      await execIn(root, "index", "--write", "--rationale", "Seed");
      execFileSync("git", ["add", "-A"], { cwd: root });
      execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "Seed"], { cwd: root });
      expect(JSON.parse((await execIn(root, "index", "--since", "nope", "--json")).err)).toMatchObject({ error: "invalid-argument" });

      await rm(join(root, "src/a.ts"));
      await write(root, "src/b.ts", (twin + twin.replace("function x(", "function y(")).replace("function x(", "function p(").replace("function y(", "function q("));
      const queued = await execIn(root, "index");
      expect(queued.code).toBe(1);
      expect(queued.out).toMatch(/^\? 4 units share the same content: /);
    });
  });

  describe("backfill", () => {
    it("drafts with the command the config names, and caches its answers", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-draft-"));
      execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
      await write(root, "drafter.mjs", `let input = ""; process.stdin.on("data", (c) => (input += c)); process.stdin.on("end", () => { const r = JSON.parse(input); countCall(); process.stdout.write(JSON.stringify({ rationale: "Increments " + r.unit.name + "; the reason is not recorded.", cites: [], diffOnly: true })); });\nfunction countCall() { const fs = process.getBuiltinModule("node:fs"); fs.appendFileSync("calls.log", "x"); }\n`);
      const config = { version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], backfill: { draft: { command: [process.execPath, "drafter.mjs"], timeoutSeconds: 30 } } };
      await write(root, ".poetics/config.json", JSON.stringify(config));
      await write(root, "src/a.ts", "export function a(n: number) {\n  return n + 1;\n}\n");
      const { createValidator, loadSchemaSet } = await import("@poetics/store");
      const schemas = await loadSchemaSet(join(import.meta.dirname, "../../../schemas"));
      expect(createValidator(schemas).config(config)).toEqual({ valid: true, errors: [] });
      const dry = await execIn(root, "backfill", "--snapshot", "--offline", "--draft");
      expect(dry.out).toContain("+ src/a.ts#a [low] Increments a; the reason is not recorded.");
      expect(dry.out).toContain("Drafted 1 rationale(s); 0 rejected and 0 failed kept their extracted rationale.");
      const written = await execIn(root, "backfill", "--snapshot", "--offline", "--draft", "--write");
      expect(written.out).toContain("Drafted 1 rationale(s) (1 from the cache)");
      expect(await readFile(join(root, "calls.log"), "utf8")).toBe("x");
    });

    it("needs exactly one of --snapshot and --history, and plans by default", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-backfill-"));
      execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
      await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
      await write(root, "src/a.ts", "/** Adds one. */\nexport function a(n: number) {\n  return n + 1;\n}\n");
      expect(JSON.parse((await execIn(root, "backfill", "--json")).err)).toMatchObject({ error: "usage", command: "backfill" });
      expect(JSON.parse((await execIn(root, "backfill", "--snapshot", "--history", "--json")).err)).toMatchObject({ error: "usage" });
      expect(JSON.parse((await execIn(root, "backfill", "--snapshot", "HEAD", "--json")).err)).toMatchObject({ error: "usage" });
      expect(JSON.parse((await execIn(root, "backfill", "--snapshot", "--include-removed", "--json")).err)).toMatchObject({ error: "usage" });
      expect(JSON.parse((await execIn(root, "backfill", "--history", "--draft-private", "--json")).err)).toMatchObject({ error: "usage" });
      expect(JSON.parse((await execIn(root, "backfill", "--history", "--draft", "--json")).err)).toMatchObject({ error: "config", message: expect.stringContaining("backfill.draft.command") });
      expect(await execIn(root, "backfill", "--history", "--include-removed")).toMatchObject({ code: 0 });
      expect(JSON.parse((await execIn(root, "backfill", "--history", "a", "b", "c", "--json")).err)).toMatchObject({ error: "usage" });
      expect(await execIn(root, "backfill", "--history", "no-such-ref")).toMatchObject({ code: 2, err: "The repository has no commits to walk a range of" });
      // No commits yet, so there is no history to reconstruct.
      expect(await execIn(root, "backfill", "--history")).toMatchObject({ code: 0, out: "GitHub: skipped: the origin remote is not on github.com.\nWould record 0 version(s) of prehistory for 0 unit(s), from 0 commit(s). Run with --write to record it." });
      expect((await execIn(root, "backfill", "--history", "--offline")).out).toMatch(/^GitHub: skipped \(--offline\)/);
      const dry = await execIn(root, "backfill", "--snapshot");
      expect([dry.code, dry.out]).toEqual([0, "+ src/a.ts#a [low] Adds one.\nGitHub: skipped: the origin remote is not on github.com.\nWould create 1 new unit(s) (0 high, 0 medium, 1 low confidence). Run with --write to write them."]);
      expect(JSON.parse((await execIn(root, "backfill", "--snapshot", "--write", "--json")).out)).toMatchObject({ written: 1 });
      expect((await readdir(join(root, ".poetics/units"))).length).toBe(1);
    });
  });

  describe("init", () => {
    it("plans by default, writes with --write, then refuses a second run", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-init-"));
      execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
      await write(root, "src/a.ts", "export function a(n: number) {\n  return n + 1;\n}\n");
      const dry = await execIn(root, "init");
      expect(dry.code).toBe(0);
      expect(dry.out).toContain("Include: src/**/*.ts");
      expect(dry.out).toContain("Would write .poetics/config.json and 1 unit(s)");
      expect((await execIn(root, "init", "--write")).code).toBe(0);
      expect((await readdir(join(root, ".poetics/units"))).length).toBe(1);
      expect((await execIn(root, "init", "--write")).code).toBe(1);
    });

    it("installs the agent files with --agents, with the config or in a repository that has one", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-init-"));
      execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
      await write(root, "src/App.tsx", "export function App() {\n  return null;\n}\n");
      const dry = await execIn(root, "init", "--agents");
      expect([dry.code, dry.out]).toEqual([0, expect.stringMatching(/Would write \.poetics\/config\.json[^]*Would add to \.agents\/skills\/: [^\n]*poetics-react-component/)]);
      // Only the index cache, which any run that reads code leaves.
      expect((await readdir(root)).sort()).toEqual([".git", ".poetics", "src"]);
      expect(await readdir(join(root, ".poetics"))).toEqual(["cache"]);
      const done = JSON.parse((await execIn(root, "init", "--agents", "--write", "--json")).out);
      expect(done).toMatchObject({ written: 1, agents: { pointer: "create", mcp: "create" } });
      expect(done.agents.written).toBe(done.agents.skills.length + 2);

      const again = await execIn(root, "init", "--agents", "--mirror", ".claude/skills", "--write");
      expect(again.code).toBe(0);
      expect(again.out).toContain("Added to .claude/skills/: ");
      expect(again.out).not.toContain("init changes nothing");
      // The config's adapters decide, not a fresh detection.
      expect(await readdir(join(root, ".claude/skills"))).toContain("poetics-react-component");
    });

    it("refuses a mirror without --agents or outside the repository", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-cli-init-"));
      expect((await execIn(root, "init", "--mirror", ".claude/skills")).code).toBe(2);
      expect((await execIn(root, "init", "--agents", "--mirror", "../elsewhere", "--write")).code).toBe(2);
      expect(await readdir(root)).toEqual([]);
    });
  });
});
