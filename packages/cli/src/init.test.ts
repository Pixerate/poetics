import { chmod, mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyInit, formatInitPlan, planInit } from "./init.ts";
import { run } from "./run.ts";
import { runGit, write } from "./test-helpers.ts";

async function repo(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-init-"));
  runGit(root, "init", "-q", "-b", "main");
  for (const [file, text] of Object.entries(files)) await write(root, file, text);
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", "Start");
  return root;
}

const FN = "export function a(n: number) {\n  return n + 1;\n}\n";

// Each test builds a workspace and indexes it, which can pass Vitest's 5s default when the whole suite runs at once.
const SLOW_TIMEOUT_MS = 30_000;

describe("planInit", { timeout: SLOW_TIMEOUT_MS }, () => {
  it("detects React from dependencies and scopes the config to src/", async () => {
    const root = await repo({
      "package.json": JSON.stringify({ name: "app", dependencies: { react: "^19.0.0" } }),
      // A comment, a trailing comma, and `/*` inside strings, as real tsconfig files have.
      "tsconfig.json": '{\n  // Comments are allowed here.\n  "compilerOptions": { "strict": true, "paths": { "@/*": ["./*"] }, },\n}\n',
      "src/a.ts": FN,
      "src/App.tsx": "export function App() {\n  return null;\n}\n",
      "src/App.test.tsx": "export function t() {}\n",
    });
    const plan = await planInit(root);
    expect(plan.config).toEqual({
      version: 1,
      adapters: ["typescript", "react"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: expect.arrayContaining(["**/*.test.*", "**/node_modules/**", "**/*.d.ts"]),
      typescript: { tsconfig: "tsconfig.json" },
      policy: { requireRationale: true, agentRationaleNeedsReview: true, allowProvisionalHashes: false },
    });
    expect(plan.detected).toEqual({ react: ["package.json"], svelte: [] });
    expect(plan.ignoreCache).toBe(true);
    expect(plan.backfill!.created.map(({ unit }) => unit.name).sort()).toEqual(["App", "a"]);
  });

  it("warns when dependencies are not installed, as the units it writes would have the wrong types", async () => {
    const root = await repo({ "package.json": JSON.stringify({ name: "app", type: "module", dependencies: { money: "1" } }), "src/a.ts": `import { Money } from "money";\nexport function pay() {\n  return Money();\n}\n` });
    expect(formatInitPlan(await planInit(root))).toMatch(/\n! Not installed: money\. .* before recording$/);
  });

  it("covers every workspace package of a monorepo, and Svelte by its dependency", async () => {
    const root = await repo({
      "package.json": JSON.stringify({ name: "mono", private: true }),
      "pnpm-workspace.yaml": "packages:\n  - packages/*\n  - '!packages/ignored'\nonlyBuiltDependencies: []\n",
      "packages/core/package.json": JSON.stringify({ name: "core" }),
      "packages/core/src/a.ts": FN,
      "packages/ui/package.json": JSON.stringify({ name: "ui", devDependencies: { svelte: "^5.0.0" } }),
      "packages/ui/src/b.ts": FN.replace("function a", "function b"),
      "packages/ui/src/View.svelte": "<p></p>\n",
    });
    const plan = await planInit(root);
    expect(plan.config.adapters).toEqual(["typescript", "svelte"]);
    expect(plan.config.include).toEqual(["packages/*/src/**/*.{ts,svelte}"]);
    expect(plan.detected.svelte).toEqual(["packages/ui/package.json"]);
    expect(plan.config.typescript).toBeUndefined();
    // With Svelte detected, its components are units too (ADR 0020).
    expect(plan.backfill!.created.map(({ unit }) => unit.location.file).sort()).toEqual(["packages/core/src/a.ts", "packages/ui/src/View.svelte", "packages/ui/src/b.ts"]);
    expect(plan.backfill!.created.find(({ unit }) => unit.name === "View")!.unit).toMatchObject({ kind: "component", framework: "svelte" });
  });

  it("falls back to the whole repository, and to file extensions when no dependency says", async () => {
    const root = await repo({ "lib/App.tsx": "export function App() {\n  return null;\n}\n", ".gitignore": "node_modules\n.poetics/cache/\n" });
    const plan = await planInit(root);
    expect(plan.config.include).toEqual(["**/*.{ts,tsx}"]);
    expect(plan.detected.react).toEqual(["*.tsx files"]);
    expect(plan.ignoreCache).toBe(false);
  });

  it("changes nothing in a repository that already has a config", async () => {
    const root = await repo({ ".poetics/config.json": "{}", "src/a.ts": FN });
    const plan = await planInit(root);
    expect(plan.existing).toBe(".poetics/config.json");
    expect(plan.backfill).toBeUndefined();
    await expect(applyInit(root, plan)).rejects.toThrow("already exists");
    expect(formatInitPlan(plan)).toMatch(/already exists, so init changes nothing/);
  });
});

describe("applyInit", () => {
  it("writes the config, ignores the cache and creates the units", async () => {
    const root = await repo({ "package.json": "{}", ".gitignore": "node_modules", "src/a.ts": FN });
    const plan = await planInit(root);
    expect(await applyInit(root, plan)).toBe(1);
    const config = JSON.parse(await readFile(join(root, ".poetics/config.json"), "utf8")) as Record<string, unknown>;
    expect(config).toMatchObject({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] });
    expect(await readFile(join(root, ".gitignore"), "utf8")).toBe("node_modules\n.poetics/cache/\n");
    expect(await readdir(join(root, ".poetics/units"))).toHaveLength(1);
    expect(formatInitPlan(plan, 1)).toMatch(/Wrote \.poetics\/config\.json and 1 unit\(s\) from a snapshot backfill/);
  });
});

describe("poetics init with Swift code", { timeout: SLOW_TIMEOUT_MS }, () => {
  afterEach(() => vi.unstubAllEnvs());
  const SWIFT = "func draw() {\n}\n";
  // A real poetics-swift on this machine must not decide these tests.
  const hideInstalled = () => vi.stubEnv("PATH", "/usr/bin:/bin");
  const install = async (root: string) => {
    const program = join(root, "node_modules/.bin/poetics-swift");
    await write(root, "node_modules/.bin/poetics-swift", `#!/bin/sh\n[ "$1" = "--version" ] || exec "${process.execPath}" "${join(import.meta.dirname, "fake-adapter.mjs")}" echo\n`);
    await chmod(program, 0o755);
  };

  it("adds the adapter, and scopes it to the folders with Swift code but not tests or manifests", async () => {
    hideInstalled();
    const root = await repo({
      "package.json": "{}",
      "src/a.ts": FN,
      "Package.swift": SWIFT,
      "Packages/Net/Sources/Net/A.swift": SWIFT,
      "Packages/Net/Package.swift": SWIFT,
      "Packages/UI/Sources/UI/B.swift": SWIFT.replace("draw", "paint"),
      "Packages/UI/Tests/UITests/T.swift": SWIFT,
      "App/Main/C.swift": SWIFT.replace("draw", "start"),
      "AppTests/D.swift": SWIFT,
    });
    await install(root);
    const plan = await planInit(root);
    expect(plan.config.adapters).toEqual(["typescript", { name: "swift", command: ["poetics-swift"], include: ["**/*.swift"] }]);
    expect(plan.config.include).toEqual(["src/**/*.ts", "App/**/*.swift", "Packages/*/Sources/**/*.swift"]);
    expect(plan.config.exclude).toEqual(expect.arrayContaining(["**/node_modules/**", "**/*Tests/**", "**/Package.swift"]));
    expect(plan.languages).toMatchObject([{ name: "Swift", files: 3, installed: true }]);
    expect(plan.backfill!.created.map(({ unit }) => unit.name).sort()).toEqual(["a", "draw()", "paint()", "start()"]);
    expect(formatInitPlan(plan)).toMatch(/^Adapters: typescript, swift \(Swift from 3 file\(s\)\)\n/);
    expect(await applyInit(root, plan)).toBe(4);
  });

  it("leaves Swift out when the adapter is missing, and says how to add it", async () => {
    hideInstalled();
    const root = await repo({ "package.json": "{}", "src/a.ts": FN, "ios/Sources/App/A.swift": SWIFT });
    const plan = await planInit(root);
    expect(plan.config).toMatchObject({ adapters: ["typescript"], include: ["src/**/*.ts"] });
    expect(plan.config.exclude).not.toContain("**/Package.swift");
    expect(formatInitPlan(plan)).toMatch(/\n! 1 Swift file\(s\) would be left out.*npm install --save-optional @poetics\/adapter-swift, then poetics init again before you add --write\.$/);
    const after = formatInitPlan(plan, await applyInit(root, plan));
    expect(after).toContain('{"name":"swift","command":["poetics-swift"],"include":["**/*.swift"]}');
    expect(after).toContain('"ios/Sources/**/*.swift" to "include"');
  });

  it("writes nothing for a repository that is all Swift until its adapter is installed", async () => {
    hideInstalled();
    const root = await repo({ "A.swift": SWIFT, "Sources/Kit/B.swift": SWIFT.replace("draw", "paint") });
    const out: string[] = [];
    const io = { out: (text: string) => void out.push(text), err: (text: string) => void out.push(text) };
    expect(await run(["init", "--write"], io, root)).toBe(1);
    expect(out.join("\n")).toContain("so init changes nothing. Run npm install --save-optional @poetics/adapter-swift");
    expect(await readdir(root)).not.toContain(".poetics");
    await expect(applyInit(root, await planInit(root))).rejects.toThrow("adapter is not installed");

    await install(root);
    expect(await run(["init", "--write"], io, root)).toBe(0);
    const config = JSON.parse(await readFile(join(root, ".poetics/config.json"), "utf8")) as { adapters: unknown[]; include: string[] };
    expect(config.adapters).toEqual([{ name: "swift", command: ["poetics-swift"], include: ["**/*.swift"] }]);
    expect(config.include).toEqual(["*.swift", "Sources/**/*.swift"]);
    expect(await readdir(join(root, ".poetics/units"))).toHaveLength(2);
  });

  it("does not look for the adapter when there is no Swift code", async () => {
    const root = await repo({ "package.json": "{}", "src/a.ts": FN, "Package.swift": SWIFT });
    expect((await planInit(root)).languages).toEqual([]);
  });
});

describe("poetics init with Rust code", { timeout: SLOW_TIMEOUT_MS }, () => {
  afterEach(() => vi.unstubAllEnvs());
  const rust = (name: string) => `func ${name}() {\n}\n`; // The fake adapter reads only this, whatever the file is called.
  const install = async (root: string, program: string) => {
    await write(root, `node_modules/.bin/${program}`, `#!/bin/sh\n[ "$1" = "--version" ] || exec "${process.execPath}" "${join(import.meta.dirname, "fake-adapter.mjs")}" echo ${program.replace("poetics-", "")}\n`);
    await chmod(join(root, "node_modules/.bin", program), 0o755);
  };
  const RUST = { name: "rust", command: ["poetics-rust"], include: ["**/*.rs"] };

  it("adds the adapter for a workspace's crates, but not their tests, benches, examples or build scripts", async () => {
    vi.stubEnv("PATH", "/usr/bin:/bin");
    const root = await repo({
      "build.rs": rust("generate"),
      "crates/net/src/lib.rs": rust("connect"),
      "crates/net/src/build/mod.rs": rust("assemble"),
      "crates/net/src/tests.rs": rust("helper"),
      "crates/net/tests/it.rs": rust("checks"),
      "crates/net/benches/speed.rs": rust("bench"),
      "crates/ui/src/lib.rs": rust("draw"),
      "crates/ui/examples/demo.rs": rust("demo"),
      "target/debug/build/out.rs": rust("generated"),
    });
    await install(root, "poetics-rust");
    const plan = await planInit(root);
    expect(plan.config.adapters).toEqual([RUST]);
    expect(plan.config.include).toEqual(["crates/*/src/**/*.rs"]);
    // `build` is an ordinary module here, though JavaScript projects keep generated code in it.
    expect(plan.config.exclude).not.toContain("**/build/**");
    expect(plan.backfill!.created.map(({ unit }) => unit.name).sort()).toEqual(["assemble()", "connect()", "draw()"]);
    expect(formatInitPlan(plan)).toMatch(/^Adapters: rust \(Rust from 3 file\(s\)\)\n/);
  });

  it("lists a folder once when some crates in it have no src", async () => {
    vi.stubEnv("PATH", "/usr/bin:/bin");
    const root = await repo({ "package.json": "{}", "src/a.ts": FN, "crates/core/main.rs": rust("main"), "crates/net/src/lib.rs": rust("connect") });
    await install(root, "poetics-rust");
    const plan = await planInit(root);
    expect(plan.config.adapters).toEqual(["typescript", RUST]);
    expect(plan.config.include).toEqual(["src/**/*.ts", "crates/**/*.rs"]);
    expect(plan.config.exclude).toEqual(expect.arrayContaining(["**/build/**", "**/target/**"]));
  });

  it("names every adapter that is missing when no code can be read without one", async () => {
    vi.stubEnv("PATH", "/usr/bin:/bin");
    const root = await repo({ "src/lib.rs": rust("a"), "Sources/Kit/B.swift": rust("b") });
    const text = formatInitPlan(await planInit(root));
    expect(text).toContain("The code here is Swift (1 file(s)) and Rust (1 file(s)), and their adapters are not installed");
    expect(text).toContain("@poetics/adapter-swift and npm install --save-optional @poetics/adapter-rust, then poetics init again");

    await install(root, "poetics-rust");
    const plan = await planInit(root);
    expect(plan.config).toMatchObject({ adapters: [RUST], include: ["src/**/*.rs"] });
    expect(formatInitPlan(plan)).toMatch(/\n! 1 Swift file\(s\) would be left out/);
  });
});
