import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTypeScriptIndexer } from "./indexer.ts";
import type { FrameworkPlugin } from "./units.ts";
import { makeProject, writeFiles } from "./test-helpers.ts";

const FILES = {
  "src/price.ts": `export function formatPrice(n: number) { return n.toFixed(2); }`,
  "src/cart.ts": `import { formatPrice } from "./price.ts";\nexport function total(ns: number[]) { return formatPrice(ns.length); }`,
  "src/other.ts": `export function other() { return 1; }`,
};

function setup() {
  const root = makeProject(FILES);
  const cacheFile = join(root, ".poetics/cache/typescript.json");
  const options = { root, files: Object.keys(FILES), cacheFile };
  return { root, cacheFile, options };
}

const byName = <T extends { name: string }>(units: T[]) => new Map(units.map((u) => [u.name, u]));

describe("createTypeScriptIndexer", () => {
  it("indexes every file in scope, in order, with hashes, lines and edges", () => {
    const { options } = setup();
    const result = createTypeScriptIndexer(options).index();
    expect(result.stats).toEqual({ cached: 0, indexed: 3 });
    expect(result.units.map((u) => u.key)).toEqual(["src/price.ts#formatPrice", "src/cart.ts#total", "src/other.ts#other"]);
    const total = result.units[1]!;
    expect(total).toMatchObject({ kind: "function", framework: "none", startLine: 2, endLine: 2, edges: [{ to: "src/price.ts#formatPrice", kind: "calls" }] });
    expect(total.contentHash).toMatch(/^b3:/);
    expect(total.runtimeHash).toMatch(/^b3:/);
    expect(total.interfaceHash).toMatch(/^b3:/);
  });

  it("answers unchanged files from the cache, across indexers, with identical units", () => {
    const { options } = setup();
    const first = createTypeScriptIndexer(options).index();
    const second = createTypeScriptIndexer(options).index();
    expect(second.stats).toEqual({ cached: 3, indexed: 0 });
    expect(second.units).toEqual(first.units);
  });

  it("gives what each file imports, cached or not, out of scope included and packages left out", () => {
    const { root, options } = setup();
    writeFiles(root, { "src/index.ts": `import "node:fs";\nexport * from "./cart.ts";\nexport { x } from "../lib/x.ts";`, "lib/x.ts": "export const x = 1;" });
    const scope = { ...options, files: [...options.files, "src/index.ts"] };
    const imports = createTypeScriptIndexer(scope).index().imports;
    expect(Object.fromEntries(imports)).toEqual({ "src/price.ts": [], "src/cart.ts": ["src/price.ts"], "src/other.ts": [], "src/index.ts": ["src/cart.ts", "lib/x.ts"], "lib/x.ts": [] });
    expect(createTypeScriptIndexer(scope).index().imports).toEqual(imports);
  });

  it("resolves a relative import with no extension in an ES module, as bundlers do", () => {
    const root = makeProject({ ...FILES, "src/cart.ts": FILES["src/cart.ts"].replace("./price.ts", "./price") });
    const result = createTypeScriptIndexer({ root, files: Object.keys(FILES) }).index();
    expect(byName(result.units).get("total")!.edges).toEqual([{ to: "src/price.ts#formatPrice", kind: "calls" }]);
    expect(result.imports.get("src/cart.ts")).toEqual(["src/price.ts"]);
  });

  it("names the packages the code needs that are not installed, and reads their types once they are", () => {
    const root = makeProject({
      "package.json": JSON.stringify({ type: "module", dependencies: { money: "1", "@scope/ui": "1", unused: "1" } }),
      "src/a.ts": `import { Money } from "money";\nimport "@scope/ui/style";\nimport "@/alias";\nimport "virtual:x";\nimport "./gone";\nexport const make = () => Money();\nexport function pay() { return Money(); }`,
      "src/b.ts": `export function b() { return 1; }`,
    });
    const options = { root, files: ["src/a.ts", "src/b.ts"], cacheFile: join(root, ".poetics/cache/typescript.json") };
    const before = createTypeScriptIndexer(options).index();
    expect(before.notInstalled).toEqual(["@scope/ui", "money"]);
    expect(createTypeScriptIndexer(options).index()).toMatchObject({ notInstalled: ["@scope/ui", "money"], stats: { cached: 2, indexed: 0 } });

    // Installed, with no change to the code or a lockfile: what was cached without the types must not answer.
    writeFiles(root, {
      "node_modules/money/package.json": `{ "name": "money", "types": "index.d.ts" }`,
      "node_modules/money/index.d.ts": "export declare function Money(): bigint;",
      "node_modules/@scope/ui/package.json": `{ "name": "@scope/ui" }`,
    });
    const after = createTypeScriptIndexer(options).index();
    expect(after).toMatchObject({ notInstalled: [], stats: { cached: 1, indexed: 1 } });
    expect(byName(after.units).get("pay")!.interfaceHash).not.toBe(byName(before.units).get("pay")!.interfaceHash);
    expect(JSON.stringify(byName(after.units).get("pay")!.signature)).toContain("bigint");
  });

  it("gives the units a test uses directly, and none it only imports", () => {
    const { root, options } = setup();
    writeFiles(root, { "test/a.test.ts": `import { total } from "../src/cart.ts";\nimport { other } from "../src/other.ts";\ntotal([]);`, "test/b.test.ts": "export {};" });
    expect(createTypeScriptIndexer(options).usedBy(["test/a.test.ts", "test/b.test.ts", "test/gone.test.ts"])).toEqual(
      new Map([["test/a.test.ts", new Set(["src/cart.ts#total"])], ["test/b.test.ts", new Set()], ["test/gone.test.ts", new Set()]]),
    );
  });

  it("re-indexes a changed file and every file that imports it, and nothing else", () => {
    const { root, options } = setup();
    const indexer = createTypeScriptIndexer(options);
    const before = byName(indexer.index().units);
    writeFiles(root, { "src/price.ts": `export function formatPrice(n: number) { return String(n); }` });
    const result = indexer.index();
    expect(result.stats).toEqual({ cached: 1, indexed: 2 });
    const after = byName(result.units);
    expect(after.get("formatPrice")!.contentHash).not.toBe(before.get("formatPrice")!.contentHash);
    // total's code did not change, so neither did its own hash.
    expect(after.get("total")!.contentHash).toBe(before.get("total")!.contentHash);
  });

  it("keeps the hashes when a file is only reformatted", () => {
    const { root, options } = setup();
    const indexer = createTypeScriptIndexer(options);
    const before = indexer.index().units[0]!;
    writeFiles(root, { "src/price.ts": `// Formats.\nexport function formatPrice(\n  n: number,\n) {\n  return n.toFixed(2)\n}\n` });
    const after = indexer.index().units[0]!;
    expect([after.contentHash, after.interfaceHash]).toEqual([before.contentHash, before.interfaceHash]);
    expect([after.startLine, after.endLine]).toEqual([2, 6]);
  });

  it("re-indexes a dependent when an inferred type it relies on changes", () => {
    const { root, options } = setup();
    const indexer = createTypeScriptIndexer(options);
    const before = byName(indexer.index().units).get("total")!;
    writeFiles(root, { "src/price.ts": `export function formatPrice(n: number) { return n; }` });
    const after = byName(indexer.index().units).get("total")!;
    expect(after.signature).toMatchObject({ overloads: [{ returns: { inferred: "number" } }] });
    expect(after.interfaceHash).not.toBe(before.interfaceHash);
  });

  it("indexes a narrower scope when given files, and drops the rest from the cache", () => {
    const { cacheFile, options } = setup();
    const result = createTypeScriptIndexer(options).index(["src/other.ts"]);
    expect(result.units.map((u) => u.name)).toEqual(["other"]);
    expect(Object.keys((JSON.parse(readFileSync(cacheFile, "utf8")) as { files: object }).files)).toEqual(["src/other.ts"]);
  });

  it("starts over when the cache is unreadable or the environment changed", () => {
    const { root, cacheFile, options } = setup();
    createTypeScriptIndexer(options).index();
    writeFileSync(cacheFile, "{ torn");
    expect(createTypeScriptIndexer(options).index().stats.indexed).toBe(3);
    writeFiles(root, { "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
    expect(createTypeScriptIndexer(options).index().stats.indexed).toBe(3);
    expect(createTypeScriptIndexer({ ...options, compilerOptions: { strict: false } }).index().stats.indexed).toBe(3);
  });

  it("starts over when a plugin's rules change version, and reuses the cache while they do not", () => {
    const { options } = setup();
    const plugin = (version?: number) => ({ framework: "react" as const, ...(version === undefined ? {} : { version }) });
    createTypeScriptIndexer({ ...options, plugins: [plugin()] }).index();
    expect(createTypeScriptIndexer({ ...options, plugins: [plugin()] }).index().stats.cached).toBe(3);
    expect(createTypeScriptIndexer({ ...options, plugins: [plugin(2)] }).index().stats.indexed).toBe(3);
    expect(createTypeScriptIndexer({ ...options, plugins: [plugin(2)] }).index().stats.cached).toBe(3);
  });

  it("reads compiler options from a tsconfig and reports one it cannot read", () => {
    const root = makeProject({ ...FILES, "tsconfig.json": `{ "compilerOptions": { "strict": true, "module": "nodenext", "allowImportingTsExtensions": true, "noEmit": true } }` });
    expect(createTypeScriptIndexer({ root, files: Object.keys(FILES), tsconfig: "tsconfig.json" }).index().units).toHaveLength(3);
    expect(() => createTypeScriptIndexer({ root, files: [], tsconfig: "missing.json" })).toThrow(/Cannot read missing\.json/);
  });

  it("still sees globals declared in unchanged files when it re-indexes only a changed one", () => {
    const files = {
      "src/globals.d.ts": `declare function now(): number;`,
      "src/augment.ts": `export {};\ndeclare global { function later(): string }`,
      "src/clock.ts": `export function tick() { return now(); }\nexport function tock() { return later(); }`,
      "src/other.ts": `export function other() { return 1; }`,
    };
    const root = makeProject(files);
    const options = { root, files: Object.keys(files), cacheFile: join(root, ".poetics/cache/typescript.json") };
    createTypeScriptIndexer(options).index();
    writeFiles(root, { "src/clock.ts": `// Edited.\n${files["src/clock.ts"]}` });
    const result = createTypeScriptIndexer(options).index();
    expect(result.stats).toEqual({ cached: 3, indexed: 1 });
    const named = byName(result.units);
    expect(named.get("tick")!.signature).toMatchObject({ overloads: [{ returns: { inferred: "number" } }] });
    expect(named.get("tock")!.signature).toMatchObject({ overloads: [{ returns: { inferred: "string" } }] });
  });

  it("gives no units for a file in scope that does not exist", () => {
    const { options } = setup();
    expect(createTypeScriptIndexer(options).index(["src/gone.ts"]).units).toEqual([]);
  });
});

describe("transformed files", () => {
  // A toy framework: `.box` files hold TypeScript after a `---` header line, which the transform drops.
  const boxPlugin = (): FrameworkPlugin => ({
    framework: "svelte",
    version: "box-1",
    extensions: [".box"],
    transform(_file, text) {
      const header = text.indexOf("---\n") + 4;
      return { code: text.slice(header), toOriginal: (offset) => offset + header };
    },
  });
  const BOX = {
    "src/price.box": `price box\n---\nexport function formatPrice(n: number) { return n.toFixed(2); }\nexport function broken() { return missing(); }\n`,
    "src/cart.ts": `import { formatPrice } from "./price.box";\nexport function total(ns: number[]) { return formatPrice(ns.length); }`,
  };

  it("reads a file through its plugin's transform, resolves imports of it, and maps uses back", () => {
    const root = makeProject(BOX);
    const units = createTypeScriptIndexer({ root, files: Object.keys(BOX), plugins: [boxPlugin()] }).index().units;
    const named = byName(units);
    expect(named.get("total")!.edges).toEqual([{ to: "src/price.box#formatPrice", kind: "calls" }]);
    const broken = named.get("broken")!;
    const text = BOX["src/price.box"];
    expect(broken.unresolved).toMatchObject([{ reason: "missing does not resolve to a declaration" }]);
    expect(text.slice(broken.unresolved[0]!.span.start, broken.unresolved[0]!.span.end)).toBe("missing()");
  });

  it("transforms nothing again when nothing changed, across indexers, with identical units", () => {
    const root = makeProject(BOX);
    const cacheFile = join(root, ".poetics/cache/typescript.json");
    const transformed: string[] = [];
    const counting = (): FrameworkPlugin => {
      const plugin = boxPlugin();
      return { ...plugin, transform: (file, text) => (transformed.push(file.slice(root.length + 1)), plugin.transform!(file, text)) };
    };
    const first = createTypeScriptIndexer({ root, files: Object.keys(BOX), cacheFile, plugins: [counting()] }).index();
    expect(transformed).toEqual(["src/price.box"]);
    transformed.length = 0;
    const second = createTypeScriptIndexer({ root, files: Object.keys(BOX), cacheFile, plugins: [counting()] }).index();
    expect(transformed).toEqual([]);
    expect(second.units).toEqual(first.units);
  });

  it("transforms only the files a re-index reads: the changed ones and what they import", () => {
    const files = { ...BOX, "src/other.box": `other box\n---\nexport function other() { return 1; }\n` };
    const root = makeProject(files);
    const cacheFile = join(root, ".poetics/cache/typescript.json");
    const transformed: string[] = [];
    const plugin = boxPlugin();
    const counting: FrameworkPlugin = { ...plugin, transform: (file, text) => (transformed.push(file.slice(root.length + 1)), plugin.transform!(file, text)) };
    const options = { root, files: Object.keys(files), cacheFile, plugins: [counting] };
    createTypeScriptIndexer(options).index();
    transformed.length = 0;
    writeFiles(root, { "src/cart.ts": BOX["src/cart.ts"].replace("ns.length", "ns.length + 1") });
    const result = createTypeScriptIndexer(options).index();
    expect(result.stats).toEqual({ cached: 2, indexed: 1 });
    // cart.ts's types need price.box; other.box is neither changed nor imported.
    expect(transformed).toEqual(["src/price.box"]);
    // Exactly what indexing everything afresh gives.
    expect(result.units).toEqual(createTypeScriptIndexer({ root, files: Object.keys(files), plugins: [boxPlugin()] }).index().units);
  });

  it("re-indexes a file's importers when the transformed file changes", () => {
    const root = makeProject(BOX);
    const cacheFile = join(root, ".poetics/cache/typescript.json");
    const options = { root, files: Object.keys(BOX), cacheFile, plugins: [boxPlugin()] };
    createTypeScriptIndexer(options).index();
    expect(createTypeScriptIndexer(options).index().stats).toEqual({ cached: 2, indexed: 0 });
    writeFiles(root, { "src/price.box": BOX["src/price.box"].replace("toFixed(2)", "toFixed(3)") });
    expect(createTypeScriptIndexer(options).index().stats).toEqual({ cached: 0, indexed: 2 });
  });
});
