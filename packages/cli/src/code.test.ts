import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Unit } from "@poetics/core";
import { closureHashesOf, codeView } from "./code.ts";
import { write } from "./test-helpers.ts";

// Indexing builds a TypeScript program, which passes 5s when the whole suite runs.
const TIMEOUT = { timeout: 30_000 };

const unitAt = (uid: string, name: string, file: string): Unit => ({
  uid,
  kind: "function",
  framework: "none",
  name,
  location: { file },
  versions: [{ contentHash: `b3:${"0".repeat(64)}`, parent: null, change: "created", actor: { kind: "human" }, rationale: name }],
});

describe("codeView and closureHashesOf", TIMEOUT, () => {
  const ROUND = "01JB8K0000000000000000000A";
  const PRICE = "01JB8K0000000000000000000B";
  const OTHER = "01JB8K0000000000000000000C";
  const GONE = "01JB8K0000000000000000000D";
  const units = [unitAt(ROUND, "round", "src/round.ts"), unitAt(PRICE, "price", "src/price.ts"), unitAt(OTHER, "other", "src/other.ts"), unitAt(GONE, "gone", "src/round.ts")];
  const project = async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-code-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
    await write(root, "src/round.ts", "export function round(n: number): number {\n  return Math.round(n);\n}\n");
    await write(root, "src/price.ts", 'import { round } from "./round.ts";\nexport function price(n: number): string {\n  return `${round(n)} EUR`;\n}\n');
    await write(root, "src/other.ts", "export function other(): number {\n  return 1;\n}\nexport function untracked(): void {}\n");
    return root;
  };

  it("joins code to the units at their places", async () => {
    const view = await codeView(await project(), units);
    expect([...view.byUid.keys()].sort()).toEqual([ROUND, PRICE, OTHER]);
    expect(view.missing).toEqual([GONE]);
    expect(view.untracked.map((unit) => unit.name)).toEqual(["untracked"]);
    expect(view.graph.dependenciesOf(PRICE)).toEqual([ROUND]);
  });

  it("changes the closure hash of whatever depends on edited code, and of nothing else", async () => {
    const root = await project();
    const view = await codeView(root, units);
    const before = closureHashesOf(view);
    await write(root, "src/round.ts", "export function round(n: number): number {\n  return Math.floor(n);\n}\n");
    const edited = await codeView(root, units);
    const after = closureHashesOf(edited);

    expect(edited.byUid.get(PRICE)!.contentHash).toBe(view.byUid.get(PRICE)!.contentHash);
    expect(after.get(PRICE)).not.toBe(before.get(PRICE));
    expect(after.get(ROUND)).not.toBe(before.get(ROUND));
    expect(after.get(OTHER)).toBe(before.get(OTHER));
  });
});

describe("closureHashesOf on code in no unit (ADR 0045)", TIMEOUT, () => {
  const PRICE = "01JB8K0000000000000000000A";
  const TOTAL = "01JB8K0000000000000000000B";
  const OTHER = "01JB8K0000000000000000000C";
  const units = [unitAt(PRICE, "price", "src/price.ts"), unitAt(TOTAL, "total", "src/total.ts"), unitAt(OTHER, "other", "src/other.ts")];
  const PRIVATE = "const SCALE = 100;\nfunction cents(n: number): number {\n  return n * SCALE;\n}\n";
  const FILES: Record<string, string> = {
    "src/price.ts": `import { EU } from "./eu.ts";\n${PRIVATE}export function price(n: number): number {\n  return cents(n) * EU;\n}\n`,
    "src/total.ts": 'import { price } from "./price.ts";\nexport function total(n: number): number {\n  return price(n);\n}\n',
    "src/other.ts": "export function other(): number {\n  return 1;\n}\n",
    "src/eu.ts": "export const EU = 2;\n",
    "src/us.ts": "export const EU = 3;\n",
    "src/index.ts": 'export { price } from "./price.ts";\n',
  };
  /** The names of the units whose closure hash changes when `edits` are made. */
  const stale = async (edits: Record<string, string>, recorded: Unit[] = units, after: Unit[] = recorded) => {
    const root = await mkdtemp(join(tmpdir(), "poetics-outside-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
    for (const [file, text] of Object.entries(FILES)) await write(root, file, text);
    const before = closureHashesOf(await codeView(root, recorded));
    for (const [file, text] of Object.entries(edits)) await write(root, file, text);
    const now = closureHashesOf(await codeView(root, after));
    return recorded.filter((unit) => before.get(unit.uid) !== now.get(unit.uid)).map((unit) => unit.name);
  };
  const edit = (file: string, from: string, to: string) => ({ [file]: FILES[file]!.replace(from, to) });

  it("changes for the units of a file whose private code changed, and what depends on them", async () => {
    expect(await stale(edit("src/price.ts", "SCALE = 100", "SCALE = 10"))).toEqual(["price", "total"]);
    expect(await stale(edit("src/price.ts", "n * SCALE", "n / SCALE"))).toEqual(["price", "total"]);
  });

  it("changes for them when an import points at another file", async () => {
    expect(await stale(edit("src/price.ts", "./eu.ts", "./us.ts"))).toEqual(["price", "total"]);
  });

  it("changes for the units that can import an exported constant, and no others", async () => {
    expect(await stale(edit("src/eu.ts", "2", "4"))).toEqual(["price", "total"]);
    expect(await stale(edit("src/us.ts", "3", "4"))).toEqual([]);
  });

  it("follows a constant through a barrel, and through another file's constant", async () => {
    const through = { "src/rates.ts": 'import { BASE } from "./base.ts";\nexport const EU = BASE * 2;\n', "src/barrel.ts": 'export * from "./rates.ts";\n', "src/base.ts": "export const BASE = 1;\n" };
    const files = { ...through, ...edit("src/price.ts", "./eu.ts", "./barrel.ts") };
    const root = await mkdtemp(join(tmpdir(), "poetics-barrel-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
    for (const [file, text] of Object.entries({ ...FILES, ...files })) await write(root, file, text);
    const before = closureHashesOf(await codeView(root, units));
    await write(root, "src/base.ts", "export const BASE = 5;\n");
    const after = closureHashesOf(await codeView(root, units));
    expect(units.filter((unit) => before.get(unit.uid) !== after.get(unit.uid)).map((unit) => unit.name)).toEqual(["price", "total"]);
  });

  it("does not change for comments, formatting, a re-export or a new function in a file of its own", async () => {
    expect(await stale(edit("src/price.ts", "const SCALE = 100;", "// In cents.\nconst SCALE   = 100;"))).toEqual([]);
    expect(await stale({ "src/new.ts": "export function added(): void {}\n", "src/index.ts": `${FILES["src/index.ts"]}export { added } from "./new.ts";\n` })).toEqual([]);
  });

  it("does not change when code that was there is recorded as a unit", async () => {
    expect(await stale({}, [units[1]!, units[2]!], units)).toEqual([]);
  });

  it("follows a dependency with no unit recorded", async () => {
    expect(await stale(edit("src/price.ts", "cents(n) * EU", "cents(n) + EU"), [units[1]!, units[2]!])).toEqual(["total"]);
  });
});

describe("codeView with React", () => {
  it("sees components and renders edges when the config lists react", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-code-react-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript", "react"], include: ["src/**/*.tsx"] }));
    await write(root, "src/Tag.tsx", "export function Tag() {\n  return <b />;\n}\n");
    await write(root, "src/Page.tsx", 'import { Tag } from "./Tag.tsx";\nexport function Page() {\n  return <Tag />;\n}\n');
    const units = ["Tag", "Page"].map((name, i): Unit => ({
      uid: `01JB8K000000000000000000R${i}`,
      kind: "component",
      framework: "react",
      name,
      location: { file: `src/${name}.tsx` },
      versions: [{ contentHash: `b3:${String(i).repeat(64)}`, parent: null, change: "created", actor: { kind: "human" }, rationale: name }],
    }));
    const view = await codeView(root, units);
    expect(view.byUid.get(units[0]!.uid)).toMatchObject({ kind: "component", framework: "react" });
    expect(view.graph.edges).toEqual([{ from: units[1]!.uid, to: units[0]!.uid, kind: "renders" }]);
  });
});

describe("codeView with Svelte", () => {
  it("joins functions in a component's script to the units it owns (#72)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-code-svelte-"));
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript", "svelte"], include: ["src/**/*.svelte"] }));
    await write(root, "src/Counter.svelte", `<script lang="ts">\n  let count = $state(0);\n  function bump() {\n    count += 1;\n  }\n</script>\n\n<button onclick={bump}>{count}</button>\n`);
    const component: Unit = {
      uid: "01JB8K000000000000000000S0",
      kind: "component",
      framework: "svelte",
      name: "Counter",
      location: { file: "src/Counter.svelte", export: "default" },
      versions: [{ contentHash: `b3:${"0".repeat(64)}`, parent: null, change: "created", actor: { kind: "human" }, rationale: "Counter" }],
    };
    const bump: Unit = { ...component, uid: "01JB8K000000000000000000S1", kind: "function", framework: "none", name: "bump", owner: component.uid, location: { file: "src/Counter.svelte" } };
    const view = await codeView(root, [component, bump]);
    expect(view.untracked).toEqual([]);
    expect(view.missing).toEqual([]);
    expect(view.linesOf(view.byUid.get(bump.uid)!)).toEqual({ startLine: 3, endLine: 5 });
    expect(view.graph.edges).toEqual([{ from: component.uid, to: bump.uid, kind: "calls" }]);
    // What the script declares beside the function is in the component's hash, not the function's.
    const before = closureHashesOf(view).get(bump.uid);
    const file = join(root, "src/Counter.svelte");
    await write(root, "src/Counter.svelte", (await readFile(file, "utf8")).replace("$state(0)", "$state(1)"));
    expect(closureHashesOf(await codeView(root, [component, bump])).get(bump.uid)).not.toBe(before);
  });
});
