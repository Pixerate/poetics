// An adapter's own test command (ADR 0054), through every command that runs tests, in a repository with two languages.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PoeticsConfig } from "@poetics/store";
import { applyIndex, planIndex } from "./indexing.ts";
import { run } from "./run.ts";
import { runGit, write } from "./test-helpers.ts";

/** Notes which command ran and the files it was given, and fails when a file named after it exists. */
const RUNNER = `
const fs = require("node:fs");
const [name, ...files] = process.argv.slice(2);
fs.appendFileSync("runs.log", [name, ...files].join(" ") + "\\n");
process.exit(fs.existsSync(name + ".fails") ? 3 : 0);
`;
const command = (name: string) => [process.execPath, "runner.cjs", name];
const SWIFT = { name: "swift", command: [process.execPath, join(import.meta.dirname, "fake-adapter.mjs"), "echo"], include: ["**/*.swift"], test: { command: command("swift") } };
const CONFIG: PoeticsConfig = { include: ["Sources/**", "src/**"], exclude: ["**/*.test.ts"], adapters: ["typescript", SWIFT], test: { command: command("main") } };
const DRAW = "func draw() {\n  return\n}\n";
const FILES = {
  ".gitignore": "runs.log\n*.fails\n.poetics/cache/\n",
  "runner.cjs": RUNNER,
  "package.json": "{}\n",
  "Package.swift": "\n",
  "src/a.ts": "export function a() {\n  return 1;\n}\n",
  "src/a.test.ts": 'import { a } from "./a.ts";\na();\n',
  "src/b.ts": "export const LIMIT = 1;\nexport function b() {\n  return LIMIT;\n}\n",
  "Sources/Draw.swift": DRAW,
  "Sources/Alone.swift": "func alone() {\n  return\n}\n",
  "Tests/DrawTests.swift": "func testDraw() {\n  draw()\n}\n",
};

async function repo(config: PoeticsConfig = CONFIG, files: Record<string, string> = FILES): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-adapter-tests-"));
  for (const [path, text] of Object.entries({ ...files, ".poetics/config.json": JSON.stringify({ version: 1, ...config }) })) await write(root, path, text);
  runGit(root, "init", "-q", "-b", "main");
  await applyIndex(root, await planIndex(root, config, { rationale: "New code." }), { kind: "human" });
  runGit(root, "add", "-A");
  runGit(root, "-c", "user.name=a", "-c", "user.email=a@b.c", "commit", "-qm", "one");
  return root;
}

/** Runs the CLI, and gives what it printed and the test commands it ran, in order. */
async function poetics(root: string, ...args: string[]) {
  await rm(join(root, "runs.log"), { force: true });
  const [out, err]: [string[], string[]] = [[], []];
  const code = await run(args, { out: (text) => out.push(text), err: (text) => err.push(text), in: async () => undefined }, root);
  const ran = (await readFile(join(root, "runs.log"), "utf8").catch(() => "")).split("\n").filter(Boolean);
  return { code, out: out.join("\n"), err: err.join("\n"), ran };
}

describe("an adapter's own test command", { timeout: 30_000 }, () => {
  it("runs, with no file names, when a test it reads is needed, and test.command does not", async () => {
    const root = await repo();
    await write(root, "Sources/Draw.swift", DRAW.replace("return", "return 2"));
    const result = await poetics(root, "test");
    expect(result).toMatchObject({ code: 0, ran: ["swift"] });
    expect(result.out).toContain(`Every swift test is needed (${command("swift").join(" ")}), for:\n  Tests/DrawTests.swift`);
    expect(JSON.parse((await poetics(root, "test", "--list", "--json")).out)).toMatchObject({ files: [], whole: [], adapters: [{ adapter: "swift", files: ["Tests/DrawTests.swift"], whole: [] }] });
  });

  it("does not run for a change to another language, even one that needs its whole suite", async () => {
    const root = await repo();
    await write(root, "src/a.ts", "export function a() {\n  return 2;\n}\n");
    expect((await poetics(root, "test")).ran).toEqual(["main src/a.test.ts"]);
    await write(root, "src/b.ts", "export const LIMIT = 2;\nexport function b() {\n  return LIMIT;\n}\n");
    expect((await poetics(root, "test")).ran).toEqual(["main"]);
  });

  it("runs alone for code of its language no test reaches, and for its files outside the code", async () => {
    const root = await repo();
    await write(root, "Sources/Alone.swift", "func alone() {\n  return 2\n}\n");
    await write(root, "Package.swift", "// changed\n");
    const { out, ran } = await poetics(root, "test");
    expect(ran).toEqual(["swift"]);
    expect(out).toContain("Package.swift changed, and nothing says which tests use it\n  Sources/Alone.swift: no linked test reaches it");
  });

  it("runs with test.command for a file either may depend on, and both run when the first fails", async () => {
    const root = await repo();
    await write(root, "package.json", '{ "a": 1 }\n');
    expect(await poetics(root, "test")).toMatchObject({ code: 0, ran: ["main", "swift"] });
    await write(root, "main.fails", "");
    expect(await poetics(root, "test")).toMatchObject({ code: 1, ran: ["main", "swift"] });
    await rm(join(root, "main.fails"));
    await write(root, "swift.fails", "");
    expect(await poetics(root, "test")).toMatchObject({ code: 1, ran: ["main", "swift"] });
  });

  it("needs no test.command where all the code in scope is its own", async () => {
    const { test: _test, ...config } = CONFIG;
    const root = await repo(config, Object.fromEntries(Object.entries(FILES).filter(([path]) => !path.startsWith("src/"))));
    await write(root, "package.json", '{ "a": 1 }\n');
    await write(root, "scripts/x.ts", "export const x = 1;\n");
    expect(await poetics(root, "test")).toMatchObject({ code: 0, ran: ["swift"] });
  });

  it("does not stand in for a missing test.command that other code needs", async () => {
    const { test: _test, ...config } = CONFIG;
    const root = await repo(config);
    // The Swift tests alone would pass here, and say nothing of the TypeScript code.
    await write(root, "package.json", '{ "a": 1 }\n');
    const missing = await poetics(root, "test");
    expect(missing).toMatchObject({ code: 2, ran: [] });
    expect(missing.err).toContain("Set the command that runs your tests");
    // A change to Swift alone needs no other command.
    runGit(root, "checkout", "-q", "package.json");
    await write(root, "Sources/Draw.swift", DRAW.replace("return", "return 2"));
    expect(await poetics(root, "test")).toMatchObject({ code: 0, ran: ["swift"] });
  });

  it("runs in evidence recheck and before a push, which does not run it again on the same files", async () => {
    const root = await repo();
    await write(root, "Sources/Draw.swift", DRAW.replace("return", "return 2"));
    await applyIndex(root, await planIndex(root, CONFIG, { rationale: "Draw twice." }), { kind: "human" });
    const recheck = await poetics(root, "evidence", "recheck");
    expect(recheck).toMatchObject({ code: 0, ran: ["swift"] });
    expect(recheck.out).toContain("Every swift test is needed");
    const push = await poetics(root, "hook", "pre-push", "--since", "HEAD");
    expect(push).toMatchObject({ code: 0, err: "", ran: ["swift"] });
    expect(push.out).toContain("running every swift test");
    expect(await poetics(root, "hook", "pre-push", "--since", "HEAD")).toMatchObject({ code: 0, ran: [] });
    await write(root, "swift.fails", "");
    await write(root, "Sources/Draw.swift", DRAW.replace("return", "return  2"));
    expect(await poetics(root, "hook", "pre-push", "--since", "HEAD")).toMatchObject({ code: 1, ran: ["swift"] });
  });

  it("leaves an adapter without one to test.command, with the file names", async () => {
    const { test: _test, ...swift } = SWIFT;
    const root = await repo({ ...CONFIG, adapters: ["typescript", swift] });
    await write(root, "Sources/Draw.swift", DRAW.replace("return", "return 2"));
    expect((await poetics(root, "test")).ran).toEqual(["main Tests/DrawTests.swift"]);
  });
});
