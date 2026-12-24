import { execFileSync, spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PoeticsConfig } from "@poetics/store";
import { applyHook, formatHookPlan, leaveHookEnvironment, planHook, planPush, rememberPass, testsForPush, uncommittedEvidence } from "./prepush.ts";
import { run } from "./run.ts";
import { FN_A, SCOPE, makeGitRepo, runGit, write } from "./test-helpers.ts";
import { treeHash } from "./tree.ts";

const UID = "01JB8K0000000000000000000A";
const NONE = "0".repeat(40);
const A_TEST = "src/a.test.ts";
/** Counts its runs, notes git's variables, and exits as exit.txt says. */
const RUNNER = `
const fs = require("node:fs");
fs.appendFileSync("runs.log", JSON.stringify({ files: process.argv.slice(2), dir: process.env.GIT_DIR ?? null }) + "\\n");
process.exit(fs.existsSync("exit.txt") ? Number(fs.readFileSync("exit.txt", "utf8")) : 0);
`;
const CONFIG: PoeticsConfig = { ...SCOPE, adapters: ["typescript"], test: { command: [process.execPath, "runner.cjs"], ignore: ["**/*.md", "runs.log", "exit.txt"] } };

/** A repository pushed to `origin`, with a commit since that changes only `a`'s test. */
async function repo(config: PoeticsConfig = CONFIG): Promise<string> {
  const root = await makeGitRepo(UID);
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
  await write(root, ".gitignore", ".poetics/cache/\nruns.log\nexit.txt\n");
  await write(root, "runner.cjs", RUNNER);
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", "repo");
  const remote = await mkdtemp(join(tmpdir(), "poetics-remote-"));
  runGit(remote, "init", "-q", "--bare", "-b", "main");
  runGit(root, "remote", "add", "origin", remote);
  runGit(root, "push", "-q", "origin", "main");
  await write(root, A_TEST, "// changed\n");
  runGit(root, "commit", "-q", "-am", "change the test");
  return root;
}
const head = (root: string) => runGit(root, "rev-parse", "HEAD").trim();
const line = (from: string, sha: string, to = from) => `${from} ${sha} ${to} ${NONE}\n`;
const runs = async (root: string) => (await readFile(join(root, "runs.log"), "utf8").catch(() => "")).split("\n").filter(Boolean).map((text) => JSON.parse(text) as { files: string[]; dir: string | null });

async function prePush(root: string, stdin?: string, ...args: string[]) {
  const [out, err]: [string[], string[]] = [[], []];
  const code = await run(["hook", "pre-push", ...args], { out: (t) => out.push(t), err: (t) => err.push(t), in: async () => stdin }, root);
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("leaveHookEnvironment", () => {
  it("drops what ties git to a repository, and keeps the person's own settings", () => {
    const env = { GIT_DIR: "x", GIT_INDEX_FILE: "y", GIT_CONFIG_COUNT: "1", GIT_ASKPASS: "z", PATH: "p" };
    leaveHookEnvironment(env);
    expect(env).toEqual({ GIT_CONFIG_COUNT: "1", GIT_ASKPASS: "z", PATH: "p" });
  });
});

describe("planPush", () => {
  it("compares the checked-out commit with the remote's default branch", async () => {
    const root = await repo();
    expect(planPush(root, "origin", line("refs/heads/main", head(root)))).toEqual({ base: "origin/main", notes: [] });
    expect(planPush(root, "origin", undefined)).toEqual({ base: "origin/main", notes: [] });
    expect(planPush(root, "origin", undefined, "HEAD~1").base).toBe("HEAD~1");
    runGit(root, "push", "-q", "origin", "HEAD:refs/heads/trunk");
    runGit(root, "remote", "set-head", "origin", "trunk");
    expect(planPush(root, "origin", undefined).base).toBe("origin/trunk");
  });

  it("checks nothing for a tag, a deletion, another commit or an unknown remote, and says so", async () => {
    const root = await repo();
    for (const stdin of ["", line("refs/tags/v1", head(root)), line("(delete)", NONE, "refs/heads/old")]) {
      expect(planPush(root, "origin", stdin)).toEqual({ notes: ["No commits are being pushed to a branch, so there is nothing to check."] });
    }
    const other = line("refs/heads/other", runGit(root, "rev-parse", "HEAD~1").trim());
    expect(planPush(root, "origin", other)).toEqual({ notes: ["Not checked: other. Only the checked-out commit can be."] });
    expect(planPush(root, "origin", other + line("refs/heads/main", head(root)))).toMatchObject({ base: "origin/main", notes: [expect.stringContaining("Not checked: other.")] });
    expect(planPush(root, "elsewhere", undefined)).toEqual({ notes: [expect.stringContaining("git remote set-head elsewhere --auto")] });
  });

  it("warns about files the checks see but the push does not have", async () => {
    const root = await repo();
    await write(root, "src/new file.ts", "export {};\n");
    await write(root, ".poetics/evidence/x.json", "{}\n");
    expect(planPush(root, "origin", undefined).notes).toEqual(["1 uncommitted file(s), such as src/new file.ts, are not in the push, but the checks see them."]);
    expect(uncommittedEvidence(root)).toEqual([".poetics/evidence/x.json"]);
  });
});

describe("testsForPush", () => {
  it("leaves out tests that passed here on exactly these files, against the same base", async () => {
    const root = await repo();
    const first = await testsForPush(root, "origin/main", CONFIG);
    expect(first).toMatchObject({ files: [A_TEST], passed: false });
    await rememberPass(root, first.plan.base, (await treeHash(root, CONFIG))!);
    expect(await testsForPush(root, "origin/main", CONFIG)).toMatchObject({ files: [], passed: true });
    expect((await testsForPush(root, "HEAD~2", CONFIG)).passed).toBe(false);
    await write(root, "fixtures/x.json", "{}\n");
    expect(await testsForPush(root, "origin/main", CONFIG)).toMatchObject({ passed: false, plan: { whole: [expect.stringContaining("fixtures/x.json")] } });
    await write(root, ".poetics/cache/pre-push.json", "{");
    expect((await testsForPush(root, "origin/main", CONFIG)).passed).toBe(false);
  });
});

describe("poetics hook pre-push", () => {
  it("runs the tests a push needs once, and stops it when they fail", async () => {
    const root = await repo();
    await write(root, "exit.txt", "3");
    const failed = await prePush(root, line("refs/heads/main", head(root)), "origin", "url");
    expect(failed.code).toBe(1);
    expect(failed.err).toBe("Poetics stopped this push:\n  the tests failed (exit code 3)\nTo push anyway: git push --no-verify");
    await rm(join(root, "exit.txt"));
    expect(await prePush(root)).toMatchObject({ code: 0, out: expect.stringContaining("running 1 test file(s).") });
    expect(await prePush(root)).toMatchObject({ code: 0, out: expect.stringContaining("every test the change needs has passed on exactly these files.") });
    expect((await runs(root)).map((entry) => entry.files)).toEqual([[A_TEST], [A_TEST]]);
  });

  it("stops a change that is not recorded before it runs any test", async () => {
    const root = await repo();
    await write(root, "src/a.ts", `${FN_A.replace("1", "2")}\n`);
    runGit(root, "commit", "-q", "-am", "unrecorded");
    const { code, err } = await prePush(root);
    expect(code).toBe(1);
    expect(err).toContain("stale: src/a.ts");
    expect(await runs(root)).toEqual([]);
  });

  it("says when no command runs the tests, and lets the push go", async () => {
    const { test: _test, ...config } = CONFIG;
    expect(await prePush(await repo(config))).toMatchObject({ code: 0, out: expect.stringContaining("tests not run. Set the command that runs your tests") });
  });

  it("under requireEvidence, stops a push whose recorded runs are not committed, on every try", async () => {
    const root = await repo({ ...CONFIG, policy: { requireEvidence: true } });
    await write(root, "src/a.ts", `// a comment\n${FN_A}\n`);
    runGit(root, "commit", "-q", "-am", "comment");
    await write(root, ".poetics/evidence/x.json", "{}\n");
    for (let i = 0; i < 2; i++) expect(await prePush(root)).toMatchObject({ code: 1, err: expect.stringContaining("commit them and push again") });
    expect(await runs(root)).toHaveLength(1);
  });

  it("reports as JSON, and exits 2 on bad arguments or a base that does not exist", async () => {
    const root = await repo();
    const checked = await prePush(root, undefined, "--json");
    expect(JSON.parse(checked.out)).toEqual({ checked: true, base: "origin/main", notes: [], tests: "passed", problems: [] });
    expect(JSON.parse((await prePush(root, "", "--json")).out)).toMatchObject({ checked: false });
    expect((await prePush(root, undefined, "--since", "nowhere")).code).toBe(2);
    for (const args of [["--since"], ["a", "b", "c"], ["--force"]]) expect((await prePush(root, undefined, ...args)).code).toBe(2);
    expect(await run(["hook"], { out: () => {}, err: () => {} }, root)).toBe(2);
  });

  it("works under git push itself, from a worktree, without passing on its GIT_DIR", { timeout: 30_000 }, async () => {
    const root = await repo();
    const tree = join(await mkdtemp(join(tmpdir(), "poetics-worktree-")), "w");
    runGit(root, "worktree", "add", "-q", "-b", "topic", tree);
    const bin = join(dirname(fileURLToPath(import.meta.url)), "bin.ts");
    const { path } = planHook(tree);
    await write(dirname(path), "pre-push", `#!/bin/sh\nexec "${process.execPath}" --conditions=poetics-source "${bin}" hook pre-push "$@"\n`);
    await chmod(path, 0o755);
    await write(tree, "exit.txt", "1");
    const push = () => spawnSync("git", ["push", "origin", "topic"], { cwd: tree, encoding: "utf8" });
    const stopped = push();
    expect(stopped.status).not.toBe(0);
    expect(stopped.stderr).toContain("Poetics stopped this push:");
    await rm(join(tree, "exit.txt"));
    expect(push().status).toBe(0);
    expect(await runs(tree)).toEqual([{ files: [A_TEST], dir: null }, { files: [A_TEST], dir: null }]);
    expect(execFileSync("git", ["ls-remote", "origin", "topic"], { cwd: tree, encoding: "utf8" })).toContain(head(tree));
  });
});

describe("poetics hook install", () => {
  const install = async (root: string, ...args: string[]) => {
    const out: string[] = [];
    const code = await run(["hook", "install", ...args], { out: (t) => out.push(t), err: (t) => out.push(t) }, root);
    return { code, out: out.join("\n") };
  };

  it("writes an executable hook with --write, and updates only its own", async () => {
    const root = await makeGitRepo(UID);
    const path = join(root, ".git/hooks/pre-push");
    expect(await install(root)).toEqual({ code: 0, out: `Would write ${path}. Run with --write to write it.` });
    await expect(stat(path)).rejects.toThrow();
    expect((await install(root, "--write")).out).toContain(`Wrote ${path}.`);
    expect((await stat(path)).mode & 0o111).toBe(0o111);
    const script = await readFile(path, "utf8");
    expect(script).toContain('npx --no -- poetics hook pre-push "$@"');
    expect((await install(root, "--write")).out).toBe(`${path} is up to date.`);
    await write(root, ".git/hooks/pre-push", `${script}# older\n`);
    expect(planHook(root).state).toBe("outdated");
    await install(root, "--write");
    expect(await readFile(path, "utf8")).toBe(script);
  });

  it("leaves another hook, a hook manager's folder and a folder outside git alone", async () => {
    const root = await makeGitRepo(UID);
    await write(root, ".git/hooks/pre-push", "#!/bin/sh\necho mine\n");
    const blocked = await install(root, "--write");
    expect(blocked.code).toBe(1);
    expect(blocked.out).toContain("there is a pre-push hook already. Add this line to your own pre-push hook instead:");
    expect(await readFile(join(root, ".git/hooks/pre-push"), "utf8")).toBe("#!/bin/sh\necho mine\n");
    await expect(applyHook(planHook(root))).rejects.toThrow("there is a pre-push hook already");
    runGit(root, "config", "core.hooksPath", ".husky");
    expect(formatHookPlan(planHook(root))).toContain("core.hooksPath is set");
    expect(planHook(await mkdtemp(join(tmpdir(), "poetics-nogit-"))).reason).toBe("this is not a git repository");
  });
});
