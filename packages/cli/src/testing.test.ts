import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PoeticsConfig } from "@poetics/store";
import { FN_A, SCOPE, makeGitRepo, runGit, unitFor, write, writeUnitFile } from "./test-helpers.ts";
import { formatTestPlan, hasTests, outsideUnits, planTests, runTests } from "./testing.ts";
import type { TestPlan } from "./testing.ts";

const UID_A = "01JB8K0000000000000000000A";
const UID_B = "01JB8K0000000000000000000B";
const UID_C = "01JB8K0000000000000000000C";
const CONFIG: PoeticsConfig = { ...SCOPE, adapters: ["typescript"] };
const plan = (root: string, config = CONFIG) => planTests(root, "HEAD", config);

/** `b` calls `a`, and `c` calls neither. Each has a test beside it, linked. */
async function repo(): Promise<string> {
  const root = await makeGitRepo(UID_A);
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...CONFIG }));
  await write(root, "src/b.ts", 'import { a } from "./a.ts";\nexport function b() {\n  return a();\n}\n');
  await write(root, "src/c.ts", "const step = 1;\nexport const LIMIT = 3;\nexport function c() {\n  return step;\n}\n");
  for (const [uid, name] of [[UID_B, "b"], [UID_C, "c"]] as const) {
    const unit = unitFor(uid, name, "", { location: { file: `src/${name}.ts` }, tests: [{ file: `src/${name}.test.ts`, via: "static" }] });
    if (name === "b") unit.versions[0]!.deps = { [UID_A]: unit.versions[0]!.contentHash };
    await writeUnitFile(root, unit);
    await write(root, `src/${name}.test.ts`, "// test\n");
  }
  await write(root, "README.md", "x\n");
  await write(root, "fixtures/data.json", "{}\n");
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", "repo");
  return root;
}

describe("planTests", () => {
  it("runs nothing when nothing changed", async () => {
    const result = await plan(await repo());
    expect(result).toMatchObject({ changedCode: [], files: [], whole: [], reached: 0 });
    expect(hasTests(result)).toBe(false);
  });

  it("takes the tests of the units in a changed file and of all that depend on them", async () => {
    const root = await repo();
    await write(root, "src/a.ts", FN_A.replace("1", "2"));
    expect(await plan(root)).toMatchObject({ changedCode: ["src/a.ts"], reached: 2, files: ["src/a.test.ts", "src/b.test.ts"], via: { "src/b.test.ts": ["src/a.ts"] }, whole: [] });
    await write(root, "src/a.ts", `${FN_A}\n`);
    await write(root, "src/b.ts", 'import { a } from "./a.ts";\nexport function b() {\n  return a() + 1;\n}\n');
    expect((await plan(root)).files).toEqual(["src/b.test.ts"]);
  });

  it("runs a test file that changed or is new, and not one that was deleted", async () => {
    const root = await repo();
    await write(root, "src/c.test.ts", "// changed\n");
    await write(root, "src/new.test.ts", "// new\n");
    await rm(join(root, "src/b.test.ts"));
    expect(await plan(root)).toMatchObject({ files: ["src/c.test.ts", "src/new.test.ts"], whole: [] });
  });

  it("follows recorded callers of code that was deleted or moved", async () => {
    const root = await repo();
    await rm(join(root, "src/a.ts"));
    expect((await plan(root)).files).toEqual(["src/a.test.ts", "src/b.test.ts"]);
    await write(root, "src/moved.ts", `${FN_A}\n`);
    expect((await plan(root)).files).toEqual(["src/a.test.ts", "src/b.test.ts"]);
  });

  it("needs the whole suite when a file nothing maps to tests changed", async () => {
    const root = await repo();
    await write(root, "fixtures/data.json", "[]\n");
    expect(await plan(root)).toMatchObject({ files: [], whole: ["fixtures/data.json changed, and nothing says which tests use it"] });
  });

  it("ignores Markdown by default, the store's own records, and what test.ignore names", async () => {
    const root = await repo();
    await write(root, "README.md", "y\n");
    await write(root, ".poetics/notes/x.json", "{}\n");
    expect(hasTests(await plan(root))).toBe(false);
    await write(root, "fixtures/data.json", "[]\n");
    expect((await plan(root, { ...CONFIG, test: { ignore: ["fixtures/**"] } })).whole).toEqual(["README.md changed, and nothing says which tests use it"]);
    await write(root, ".poetics/config.json", "{}\n");
    await expect(plan(root)).resolves.toMatchObject({ whole: [expect.stringContaining(".poetics/config.json"), expect.stringContaining("fixtures/data.json")] });
  });

  it("needs the whole suite when an exported constant may have changed, but not when only a unit did", async () => {
    const root = await repo();
    const text = await readFile(join(root, "src/c.ts"), "utf8");
    await write(root, "src/c.ts", text.replace("return step", "return step + 1"));
    expect(await plan(root)).toMatchObject({ files: ["src/c.test.ts"], whole: [] });
    // LIMIT could be made from it.
    await write(root, "src/c.ts", text.replace("step = 1", "step = 2"));
    expect((await plan(root)).whole).toEqual(["src/c.ts: it exports LIMIT, which is not a unit, and code outside its units changed"]);
  });

  it("does not take a new or renamed function not yet indexed for a constant", async () => {
    const root = await repo();
    await write(root, "src/a.ts", `${FN_A}\nexport function extra() {}\n`);
    expect((await plan(root)).whole).toEqual([]);
    await write(root, "src/a.ts", `${FN_A}\nexport default function other() {}\n`);
    expect((await plan(root)).whole).toEqual([]);
    await write(root, "src/a.ts", FN_A.replace("function a", "function renamed"));
    expect(await plan(root)).toMatchObject({ files: ["src/a.test.ts", "src/b.test.ts"], whole: [] });
  });

  it("needs the whole suite when no linked test reaches the change, rather than passing with nothing run", async () => {
    const root = await repo();
    await writeUnitFile(root, unitFor(UID_C, "c", "", { location: { file: "src/c.ts" }, tests: [] }));
    await write(root, "src/c.ts", (await readFile(join(root, "src/c.ts"), "utf8")).replace("return step", "return 2"));
    expect((await plan(root)).whole).toEqual(["src/c.ts: no linked test reaches it"]);
  });

  it("needs the whole suite when a reached unit has unresolved uses, and counts those elsewhere", async () => {
    const root = await repo();
    await write(root, "src/c.ts", "export function c() {\n  return missing();\n}\n");
    runGit(root, "commit", "-q", "-am", "c");
    await write(root, "src/a.ts", FN_A.replace("1", "2"));
    const elsewhere = await plan(root);
    expect(elsewhere).toMatchObject({ files: ["src/a.test.ts", "src/b.test.ts"], whole: [], unresolvedElsewhere: 1 });
    expect(formatTestPlan(elsewhere, "HEAD")).toMatch(/1 other unit\(s\) have uses the indexer could not resolve/);
    await write(root, "src/c.ts", "export function c() {\n  return missing() + 1;\n}\n");
    expect((await plan(root)).whole).toEqual(["c may depend on code the indexer could not resolve"]);
  });
});

describe("outsideUnits", () => {
  const units = new Set(["f"]);
  const F = "export function f() {}\n";

  it("ignores imports, re-exports, comments and units", () => {
    const before = `import { x } from "./x.ts";\n${F}export const N = 1;\n`;
    const after = `import { x, y } from "./x.ts";\nexport { z } from "./z.ts";\n// why\nexport function f() { return x + y; }\nexport const N = 1;\n`;
    expect(outsideUnits("a.ts", before, after, units)).toBeUndefined();
  });

  it("ignores private code when every export is a unit, since each unit of the file is tested", () => {
    expect(outsideUnits("a.ts", `const n = 1;\n${F}`, `const n = 2;\n${F}`, units)).toBeUndefined();
  });

  it("names constants, classes, default exports and named export lists that are not units", () => {
    const names = (code: string) => outsideUnits("a.ts", F, F + code, units);
    expect(names("export const A = 1, B = 2;")).toMatch(/^it exports A, B, which are not units/);
    expect(names("export class K {}")).toMatch(/^it exports K, which is not a unit/);
    expect(names("export default 1;")).toMatch(/^it exports default/);
    expect(names("const q = 1;\nexport { q as r };")).toMatch(/^it exports q/);
    expect(names("const q = 1;\nexport { f };")).toBeUndefined();
  });

  it("names a constant that was removed", () => {
    expect(outsideUnits("a.ts", `${F}export const N = 1;`, F, units)).toMatch(/exports N/);
  });

  it("covers a script with no units, but not a file of re-exports", () => {
    expect(outsideUnits("bin.ts", "run(1);", "run(2);", new Set())).toBe("it has no units");
    expect(outsideUnits("index.ts", 'export { a } from "./a.ts";', 'export * from "./a.ts";', new Set())).toBeUndefined();
  });

  it("covers a Svelte module script, but not a plain component", () => {
    expect(outsideUnits("A.svelte", "<p>1</p>", "<p>2</p>", new Set(["A"]))).toBeUndefined();
    expect(outsideUnits("A.svelte", "", '<script module lang="ts">\nexport const n = 1;\n</script>', new Set(["A"]))).toBeDefined();
  });
});

describe("runTests", () => {
  const base: TestPlan = { base: "abc", changedCode: [], reached: 0, files: ["src/a b.test.ts"], whole: [], adapters: [], via: {}, unresolvedElsewhere: 0 };
  const node = (script: string) => [process.execPath, "-e", script, "--"];

  it("adds the files as arguments, without a shell, from the root, and gives the exit code", async () => {
    const root = await makeGitRepo(UID_A);
    const save = node('require("fs").writeFileSync("args.json", JSON.stringify(process.argv.slice(1))); process.exit(3)');
    expect(await runTests(root, save, base)).toBe(3);
    expect(JSON.parse(await readFile(join(root, "args.json"), "utf8"))).toEqual(["src/a b.test.ts"]);
    expect(await runTests(root, save, { files: [] })).toBe(3);
    expect(JSON.parse(await readFile(join(root, "args.json"), "utf8"))).toEqual([]);
  });

  it("fails when the command is killed or cannot start", async () => {
    expect(await runTests(process.cwd(), node("process.kill(process.pid, 'SIGKILL')"), base)).toBe(1);
    await expect(runTests(process.cwd(), ["no-such-program-here"], base)).rejects.toThrow(/could not run no-such-program-here/);
  });
});
