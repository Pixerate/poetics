import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTypeScriptIndexer } from "./indexer.ts";
import { makeProject, writeFiles } from "./test-helpers.ts";
import { sourceOf, workspaceImport, workspacePackages } from "./workspace.ts";

const manifest = (name: string, rest: object = {}) => JSON.stringify({ name, type: "module", ...rest });
const DIST = { exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } } };
const CORE = `export function price(n: number): string { return n.toFixed(2); }`;
const BUILT = { "packages/core/dist/index.d.ts": "export declare function price(n: number): string;", "packages/core/dist/index.js": "export function price(n) { return n.toFixed(2); }" };
const UI = `import { price } from "@shop/core";\nexport function label(n: number) { return price(n); }`;

/** Two packages, linked in node_modules as a package manager does. */
function shop(files: Record<string, string> = {}, core: object = DIST) {
  const root = makeProject({
    "packages/core/package.json": manifest("@shop/core", core),
    "packages/core/src/index.ts": CORE,
    "packages/ui/package.json": manifest("@shop/ui"),
    "packages/ui/src/label.ts": UI,
    ...files,
  });
  mkdirSync(join(root, "node_modules/@shop"), { recursive: true });
  symlinkSync("../../packages/core", join(root, "node_modules/@shop/core"));
  return root;
}

const FILES = ["packages/core/src/index.ts", "packages/ui/src/label.ts"];
const label = (root: string, files = FILES) => createTypeScriptIndexer({ root, files }).index().units.find((unit) => unit.name === "label")!;

describe("imports between packages of the repository", () => {
  it("are edges to the source, the same whether the package is built or not", () => {
    const built = label(shop(BUILT));
    expect(built.edges).toEqual([{ to: "packages/core/src/index.ts#price", kind: "calls" }]);
    expect(built.unresolved).toEqual([]);
    expect(label(shop())).toEqual(built);
  });

  it("need no install", () => {
    const root = shop();
    rmSync(join(root, "node_modules"), { recursive: true });
    expect(label(root).edges).toHaveLength(1);
  });

  it("re-index the importer when the package's source changes, and count as its imports", () => {
    const root = shop(BUILT);
    const indexer = createTypeScriptIndexer({ root, files: FILES });
    expect(indexer.index().imports.get("packages/ui/src/label.ts")).toEqual(["packages/core/src/index.ts"]);
    writeFiles(root, { "packages/core/src/index.ts": CORE.replace("string {", "string | undefined {") });
    const result = indexer.index();
    expect(result.stats).toEqual({ cached: 0, indexed: 2 });
    expect(JSON.stringify(result.units.find((unit) => unit.name === "label")!.signature)).toContain("undefined");
  });

  it("follow a re-export in the entry to the file that declares the unit", () => {
    const root = shop({ "packages/core/src/index.ts": `export * from "./price.ts";`, "packages/core/src/price.ts": CORE });
    expect(label(root, [...FILES, "packages/core/src/price.ts"]).edges).toEqual([{ to: "packages/core/src/price.ts#price", kind: "calls" }]);
  });

  it("keep an installed copy of another version, which is not the code here", () => {
    const root = shop({ "packages/ui/node_modules/@shop/core/package.json": manifest("@shop/core", DIST), "packages/ui/node_modules/@shop/core/dist/index.d.ts": BUILT["packages/core/dist/index.d.ts"] });
    expect(label(root)).toMatchObject({ edges: [], unresolved: [] });
  });

  it("say which use has no edge when only the built types are found", () => {
    const root = shop({ "packages/core/dist/main.d.ts": BUILT["packages/core/dist/index.d.ts"], "packages/core/code/entry.ts": CORE }, { types: "./dist/main.d.ts" });
    rmSync(join(root, "packages/core/src"), { recursive: true });
    const unit = label(root, ["packages/core/code/entry.ts", "packages/ui/src/label.ts"]);
    expect(unit.edges).toEqual([]);
    expect(unit.unresolved).toEqual([expect.objectContaining({ kind: "calls", reason: "price comes from the built files of @shop/core, whose source was not found" })]);
    expect(UI.slice(unit.unresolved[0]!.span.start, unit.unresolved[0]!.span.end)).toBe("price");
  });
});

describe("workspacePackages and workspaceImport", () => {
  it("find the packages that hold the files, and split an import into package and subpath", () => {
    const packages = workspacePackages(shop({ "packages/broken/package.json": "{", "packages/broken/src/a.ts": "" }), [...FILES, "packages/broken/src/a.ts"]);
    expect([...packages.values()].map(({ name, dir }) => [name, dir])).toEqual([["@shop/core", "packages/core"], ["@shop/ui", "packages/ui"]]);
    expect(workspaceImport("@shop/core", packages)).toMatchObject({ pkg: { dir: "packages/core" }, subpath: "." });
    expect(workspaceImport("@shop/core/money/format", packages)).toMatchObject({ subpath: "./money/format" });
    for (const other of ["@shop/core-extra", "@shop", "react", "node:fs"]) expect(workspaceImport(other, packages), other).toBeUndefined();
  });
});

describe("sourceOf", () => {
  const find = (manifest: Record<string, unknown>, files: string[], subpath = ".", built?: string) => {
    const root = makeProject(Object.fromEntries(files.map((file) => [`packages/p/${file}`, ""])));
    return sourceOf(root, { name: "p", dir: "packages/p", manifest }, subpath, built && `packages/p/${built}`)?.replace("packages/p/", "");
  };

  it("maps an output folder to the source folder, with or without a folder per format", () => {
    expect(find({ main: "dist/index.js" }, ["src/index.ts"])).toBe("src/index.ts");
    expect(find({ exports: { import: "./build/esm/index.mjs" } }, ["src/index.tsx"])).toBe("src/index.tsx");
    expect(find({ svelte: "./dist/index.js" }, ["src/lib/index.ts"])).toBe("src/lib/index.ts");
    expect(find({}, ["src/index.ts"], ".", "dist/types/index.d.mts")).toBe("src/index.ts");
  });

  it("tells a folder of types in the output from one in the source", () => {
    const files = ["src/index.ts", "src/types/index.ts"];
    expect(find({ types: "dist/types/index.d.ts" }, files)).toBe("src/index.ts");
    expect(find({ exports: { "./types": "./dist/types/index.d.ts" } }, files, "./types")).toBe("src/types/index.ts");
  });

  it("takes an export that names its source as it is", () => {
    expect(find({ exports: "./lib/index.ts" }, ["lib/index.ts", "src/index.ts"])).toBe("lib/index.ts");
  });

  it("maps subpaths, by name, by pattern, and with no exports at all", () => {
    expect(find({ exports: { ".": "./dist/index.js", "./money": "./dist/money/index.js" } }, ["src/index.ts", "src/money/index.ts"], "./money")).toBe("src/money/index.ts");
    expect(find({ exports: { "./*": { types: "./dist/*.d.ts" } } }, ["src/a/b.ts"], "./a/b")).toBe("src/a/b.ts");
    expect(find({}, ["src/a.ts"], "./dist/a")).toBe("src/a.ts");
  });

  it("finds a component copied to the output, and one named by its types", () => {
    expect(find({ exports: { "./Button.svelte": "./dist/Button.svelte" } }, ["src/lib/Button.svelte"], "./Button.svelte")).toBe("src/lib/Button.svelte");
    expect(find({}, ["src/Button.svelte"], "./x", "dist/Button.svelte.d.ts")).toBe("src/Button.svelte");
  });

  it("falls back to the index for a bundle with a name of its own, but only for the package itself", () => {
    expect(find({ main: "dist/p.umd.js" }, ["src/index.ts"])).toBe("src/index.ts");
    expect(find({ exports: { "./money": "./dist/money.js" } }, ["src/index.ts"], "./money")).toBeUndefined();
    // Another entry's folder is not a format: its index is not the package's.
    expect(find({ exports: { "./money": "./dist/money/index.js" } }, ["src/index.ts"], "./money")).toBeUndefined();
  });

  it("finds nothing for a style sheet, a subpath not exported, or a target outside the package", () => {
    expect(find({ exports: { "./style.css": "./dist/style.css" } }, ["src/style.css"], "./style.css")).toBeUndefined();
    expect(find({ exports: { ".": "./dist/index.js" } }, ["src/index.ts", "src/other.ts"], "./other")).toBeUndefined();
    expect(find({ exports: { "./x": "../q/dist/index.js" } }, ["src/index.ts"], "./x")).toBeUndefined();
  });
});
