import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Unit } from "@poetics/core";
import { applyIndex, declareLineage, formatIndexPlan, indexWriteCommand, planIndex } from "./indexing.ts";
import { runGit, write } from "./test-helpers.ts";

const CONFIG = { include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] };
const human = { kind: "human" } as const;

const TOTAL = `export function total(items: number[], taxRate: number): number {
  let sum = 0;
  for (const item of items) {
    if (item <= 0) continue;
    sum += item;
  }
  return sum + Math.round(sum * taxRate * 100) / 100;
}
`;
const PRICE = `export function formatPrice(cents: number): string {\n  return (cents / 100).toFixed(2);\n}\n`;

/** A committed repo whose store poetics index itself created from `files`. */
async function seeded(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-index-"));
  runGit(root, "init", "-q", "-b", "main");
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], ...CONFIG }));
  await write(root, ".gitignore", ".poetics/cache/\n");
  for (const [file, text] of Object.entries(files)) await write(root, file, text);
  await applyIndex(root, await planIndex(root, CONFIG, { rationale: "Seed" }), human);
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", "Seed");
  return root;
}

async function store(root: string): Promise<Map<string, Unit>> {
  const dir = join(root, ".poetics/units");
  const units = await Promise.all((await readdir(dir)).map(async (f) => JSON.parse(await readFile(join(dir, f), "utf8")) as Unit));
  return new Map(units.map((unit) => [unit.name, unit]));
}

// Each test builds a git workspace and indexes it, which can pass Vitest's 5s default when the whole suite runs at once.
const SLOW_TIMEOUT_MS = 30_000;

describe("planIndex and applyIndex", { timeout: SLOW_TIMEOUT_MS }, () => {
  it("records a Svelte component once and matches it on the next run (ADR 0020)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    await write(root, "src/Tag.svelte", `<script lang="ts">\n  let { label }: { label: string } = $props();\n</script>\n\n<b>{label}</b>\n`);
    const first = await planIndex(root, config, { rationale: "Seed" });
    expect(first.created.map((u) => [u.name, u.kind, u.framework, u.location])).toEqual([["Tag", "component", "svelte", { file: "src/Tag.svelte", export: "default" }]]);
    await applyIndex(root, first, human);
    const again = await planIndex(root, config);
    expect(again).toMatchObject({ fresh: 1, created: [], removed: [] });
  });

  it("records functions in a component's script as units it owns, and an edit to one as a version of it and of its component (#72)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    await write(root, ".gitignore", ".poetics/cache/\n");
    const counter = `<script lang="ts">\n  let count = $state(0);\n  function bump(by: number) {\n    count += by;\n  }\n  function reset() {\n    count = 0;\n  }\n</script>\n\n<button onclick={() => bump(1)}>{count}</button>\n`;
    await write(root, "src/Counter.svelte", counter);
    await applyIndex(root, await planIndex(root, config, { rationale: "Seed" }), human);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");
    const seededUnits = await store(root);
    const component = seededUnits.get("Counter")!;
    expect(seededUnits.get("bump")).toMatchObject({ kind: "function", owner: component.uid, location: { file: "src/Counter.svelte" } });
    expect(seededUnits.get("reset")!.owner).toBe(component.uid);
    // The component's version names its children's hashes, called from its markup or not.
    expect(Object.keys(component.versions[0]!.deps ?? {}).sort()).toEqual([seededUnits.get("bump")!.uid, seededUnits.get("reset")!.uid].sort());
    expect(await planIndex(root, config)).toMatchObject({ fresh: 3, created: [], versions: [] });

    await write(root, "src/Counter.svelte", counter.replace("count += by;", "count += by * 2;"));
    const plan = await planIndex(root, config, { rationale: "Bump twice as fast" });
    expect(plan.versions.map((v) => [v.key, v.version.change])).toEqual([
      ["src/Counter.svelte#Counter", "behaviour"],
      ["src/Counter.svelte#bump", "behaviour"],
    ]);
    const bump = plan.versions.find((v) => v.key.endsWith("#bump"))!;
    const own = plan.versions.find((v) => v.key.endsWith("#Counter"))!;
    expect(own.version.deps![bump.uid]).toBe(bump.version.contentHash);
  });

  it("keeps a script function's uid when its component is renamed and the function edited too (ADR 0027)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    await write(root, ".gitignore", ".poetics/cache/\n");
    const counter = `<script lang="ts">\n  let count = $state(0);\n  function bump(by: number) {\n    count += by;\n  }\n  function reset() {\n    count = 0;\n  }\n</script>\n\n<button onclick={() => bump(1)}>{count}</button>\n<button onclick={reset}>reset</button>\n`;
    await write(root, "src/Counter.svelte", counter);
    await applyIndex(root, await planIndex(root, config, { rationale: "Seed" }), human);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");
    const seededUnits = await store(root);
    runGit(root, "mv", "src/Counter.svelte", "src/Tally.svelte");
    // Too small to match by similarity once edited: only its owner says which unit it is.
    await write(root, "src/Tally.svelte", counter.replace("count += by;", "count += by * 2;"));
    const plan = await planIndex(root, config, { rationale: "Rename the counter, and bump twice as fast" });
    expect(plan.moves.map((m) => [m.uid, m.to.name, m.via]).sort()).toEqual(
      [
        [seededUnits.get("Counter")!.uid, "Tally", "similarity"],
        [seededUnits.get("bump")!.uid, "bump", "owner"],
        [seededUnits.get("reset")!.uid, "reset", "content"],
      ].sort(),
    );
    expect([plan.created, plan.removed, plan.queued]).toEqual([[], [], []]);
  });

  it("clears a script function's owner when it moves out of the component (#72)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    await write(root, ".gitignore", ".poetics/cache/\n");
    const body = "function double(n: number): number {\n    const twice = n * 2;\n    return twice;\n  }";
    await write(root, "src/Twice.svelte", `<script lang="ts">\n  ${body}\n</script>\n\n<p>{double(2)}</p>\n`);
    await applyIndex(root, await planIndex(root, config, { rationale: "Seed" }), human);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");
    const uid = (await store(root)).get("double")!.uid;
    await write(root, "src/double.ts", `export ${body}\n`);
    await write(root, "src/Twice.svelte", `<script lang="ts">\n  import { double } from "./double.ts";\n</script>\n\n<p>{double(2)}</p>\n`);
    const plan = await planIndex(root, config, { rationale: "Share double" });
    expect(plan.moves.map((m) => [m.uid, m.to])).toEqual([[uid, { file: "src/double.ts", name: "double" }]]);
    await applyIndex(root, plan, human);
    const moved = (await store(root)).get("double")!;
    expect(moved.owner).toBeUndefined();
    expect(moved.location).toEqual({ file: "src/double.ts" });
  });

  it("creates units for new code, with docs, hashes, deps and sibling tests", async () => {
    const root = await seeded({
      "src/price.ts": `/** Formats cents. */\n${PRICE}`,
      "src/cart.ts": `import { formatPrice } from "./price.ts";\nexport function label(c: number) { return formatPrice(c); }\n`,
      "src/cart.test.ts": `// tests label\n`,
    });
    const units = await store(root);
    const price = units.get("formatPrice")!;
    const label = units.get("label")!;
    expect(price).toMatchObject({ kind: "function", framework: "none", location: { file: "src/price.ts" }, docs: "Formats cents.", docsAgainst: price.versions[0]!.contentHash });
    expect(price.versions).toMatchObject([{ change: "created", parent: null, rationale: "Seed", actor: human, contentHash: expect.stringMatching(/^b3:/) }]);
    expect(label.versions[0]!.deps).toEqual({ [price.uid]: price.versions[0]!.contentHash });
    expect(label.tests).toEqual([{ file: "src/cart.test.ts", via: "static" }]);
    expect(price.tests).toBeUndefined();

    // Nothing changed, so a second run records nothing.
    const again = await planIndex(root, CONFIG);
    expect(again).toMatchObject({ fresh: 2, moves: [], versions: [], created: [], removed: [], queued: [] });
  });

  it("classifies edits in place as behaviour, cosmetic or interface, and ignores a reformat", async () => {
    const root = await seeded({ "src/a.ts": TOTAL, "src/b.ts": PRICE, "src/c.ts": PRICE.replace("formatPrice", "formatOther"), "src/d.ts": PRICE.replace("formatPrice", "formatSame") });
    await write(root, "src/a.ts", TOTAL.replace("sum += item;", "sum += item * 2;"));
    await write(root, "src/b.ts", PRICE.replace("(cents: number)", "(cents: number, digits = 2)").replace("toFixed(2)", "toFixed(digits)"));
    await write(root, "src/c.ts", PRICE.replace("formatPrice", "formatOther").replace("(cents / 100)", "((cents as number) / 100)"));
    await write(root, "src/d.ts", `// Reformatted.\nexport function formatSame(\n  cents: number,\n): string {\n  return (cents / 100).toFixed(2)\n}\n`);
    const plan = await planIndex(root, CONFIG, { rationale: "Fix totals (#7)" });
    expect(plan.versions.map(({ key, version }) => [key, version.change])).toEqual([
      ["src/a.ts#total", "behaviour"],
      ["src/b.ts#formatPrice", "interface"],
      ["src/c.ts#formatOther", "cosmetic"],
    ]);
    expect(plan.fresh).toBe(1);
    expect(plan.versions[0]!.version).toMatchObject({ rationale: "Fix totals (#7)", links: [{ kind: "github-issue", ref: "#7" }] });

    expect(await applyIndex(root, plan, human)).toBe(3);
    const total = (await store(root)).get("total")!;
    expect(total.versions.map((v) => v.change)).toEqual(["created", "behaviour"]);
    expect(total.versions[1]!.parent).toBe(total.versions[0]!.contentHash);
  });

  it("re-records an interface hash older adapter rules computed, so a later text edit is not an interface change (ADR 0024)", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    const overview = (word: string) => `<script lang="ts">\n  let { title }: { title: string } = $props();\n</script>\n\n<h2>{title}</h2>\n<p>${word} text.</p>\n`;
    await write(root, "src/Overview.svelte", overview("Some"));
    await applyIndex(root, await planIndex(root, config, { rationale: "Seed" }), human);
    // Recorded under older rules: the same content hash, a different interface hash.
    const file = join(root, ".poetics/units", (await readdir(join(root, ".poetics/units")))[0]!);
    const recorded = JSON.parse(await readFile(file, "utf8")) as Unit;
    const current = recorded.versions[0]!.interfaceHash!;
    recorded.versions[0]!.interfaceHash = `b3:${"0".repeat(64)}`;
    await write(root, `.poetics/units/${recorded.uid}.json`, `${JSON.stringify(recorded, null, 2)}\n`);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");

    const heal = await planIndex(root, config);
    expect(heal).toMatchObject({ fresh: 0, rationale: undefined });
    expect(heal.versions).toMatchObject([
      { uid: recorded.uid, key: "src/Overview.svelte#Overview", version: { change: "rehash", contentHash: recorded.versions[0]!.contentHash, parent: recorded.versions[0]!.contentHash, interfaceHash: current } },
    ]);
    expect(formatIndexPlan(heal)).toContain("~ src/Overview.svelte#Overview rehash");
    expect(await applyIndex(root, heal, human)).toBe(1);
    expect((await planIndex(root, config)).fresh).toBe(1);

    await write(root, "src/Overview.svelte", overview("Other"));
    expect((await planIndex(root, config, { rationale: "Reword" })).versions.map(({ version }) => version.change)).toEqual(["behaviour"]);
  });

  it("keeps the uid through a move, a rename with an edit, and records a deletion as removed", async () => {
    const root = await seeded({ "src/cart.ts": TOTAL, "src/price.ts": PRICE, "src/gone.ts": `export function gone() {\n  return 1;\n}\n` });
    const before = await store(root);
    await rm(join(root, "src/price.ts"));
    await rm(join(root, "src/gone.ts"));
    await write(root, "src/format/price.ts", PRICE);
    await write(root, "src/cart.ts", TOTAL.replace("function total(", "function cartTotal(").replace("return sum +", "return 0 + sum +"));
    const plan = await planIndex(root, CONFIG, { rationale: "Reorganise" });
    expect(plan.moves.map(({ uid, to, lineage, via }) => ({ uid, to, lineage, via }))).toEqual([
      { uid: before.get("total")!.uid, to: { file: "src/cart.ts", name: "cartTotal" }, lineage: [{ kind: "rename", from: "total", via: "similarity", score: 0.815 }], via: "similarity" },
      { uid: before.get("formatPrice")!.uid, to: { file: "src/format/price.ts", name: "formatPrice" }, lineage: [{ kind: "move", from: "src/price.ts" }], via: "content" },
    ]);
    expect(plan.versions.map((v) => v.uid)).toEqual([before.get("total")!.uid]);
    expect(plan.removed.map((r) => [r.uid, r.version.change])).toEqual([[before.get("gone")!.uid, "removed"]]);
    expect(plan.created).toEqual([]);

    await applyIndex(root, plan, human);
    const after = await store(root);
    expect(after.get("cartTotal")).toMatchObject({ uid: before.get("total")!.uid, location: { file: "src/cart.ts" }, lineage: [{ kind: "rename", from: "total", via: "similarity", score: 0.815 }] });
    expect(after.get("formatPrice")!.versions).toEqual(before.get("formatPrice")!.versions);
    expect(after.get("gone")!.versions.at(-1)).toMatchObject({ change: "removed", rationale: "Reorganise" });
    expect(await planIndex(root, CONFIG)).toMatchObject({ moves: [], versions: [], created: [], removed: [], queued: [] });
  });

  it("records a file's lone leftover pair as a rename found by lone, with its score (ADR 0028, ADR 0029)", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    const before = await store(root);
    await write(root, "src/price.ts", PRICE.replace("formatPrice(", "formatPriceGate(").replace("{\n", "{\n  void cents;\n"));
    const plan = await planIndex(root, CONFIG, { rationale: "Rename" });
    expect(plan.moves.map(({ uid, lineage, via }) => ({ uid, lineage, via }))).toEqual([
      { uid: before.get("formatPrice")!.uid, lineage: [{ kind: "rename", from: "formatPrice", via: "lone", score: expect.any(Number) }], via: "lone" },
    ]);
    await applyIndex(root, plan, human);
    expect((await store(root)).get("formatPriceGate")!.lineage).toEqual(plan.moves[0]!.lineage);
  });

  it("records content and declared matches without saying how they were found", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    await rm(join(root, "src/price.ts"));
    await write(root, "src/money.ts", PRICE);
    expect((await planIndex(root, CONFIG)).moves.map((m) => m.lineage)).toEqual([[{ kind: "move", from: "src/price.ts" }]]);
  });

  it("follows test files git saw renamed, for moved and unmoved units alike", async () => {
    const root = await seeded({
      "src/price.ts": PRICE,
      "src/price.test.ts": `// tests formatPrice\n`,
      "src/cart.ts": TOTAL,
      "src/cart.test.ts": `// tests total\n`,
    });
    const before = await store(root);
    expect(before.get("formatPrice")!.tests).toEqual([{ file: "src/price.test.ts", via: "static" }]);
    // formatPrice and its test move together; total stays put while its test moves away.
    await Promise.all(["src/format", "test"].map((dir) => mkdir(join(root, dir))));
    runGit(root, "mv", "src/price.ts", "src/format/price.ts");
    runGit(root, "mv", "src/price.test.ts", "src/format/price.test.ts");
    runGit(root, "mv", "src/cart.test.ts", "test/cart.test.ts");
    const plan = await planIndex(root, CONFIG, { rationale: "Reorganise" });
    expect(plan.moves.map((m) => m.uid)).toEqual([before.get("formatPrice")!.uid]);
    expect(plan.relinks).toEqual([
      { uid: before.get("total")!.uid, key: "src/cart.ts#total", tests: [{ from: "src/cart.test.ts", to: "test/cart.test.ts" }] },
      { uid: before.get("formatPrice")!.uid, key: "src/format/price.ts#formatPrice", tests: [{ from: "src/price.test.ts", to: "src/format/price.test.ts" }] },
    ]);
    expect(plan.fresh).toBe(1);
    expect(formatIndexPlan(plan)).toContain("= src/cart.ts#total tests: src/cart.test.ts -> test/cart.test.ts");
    expect(formatIndexPlan(plan)).toContain("1 moved, 0 changed, 0 new, 0 removed, 2 relinked");

    expect(await applyIndex(root, plan, human)).toBe(2);
    const after = await store(root);
    expect(after.get("formatPrice")).toMatchObject({ location: { file: "src/format/price.ts" }, tests: [{ file: "src/format/price.test.ts", via: "static" }] });
    expect(after.get("total")!.tests).toEqual([{ file: "test/cart.test.ts", via: "static" }]);
    expect(after.get("total")!.versions).toEqual(before.get("total")!.versions);
    // Recorded, so a second run against the same base relinks nothing.
    expect((await planIndex(root, CONFIG)).relinks).toEqual([]);
  });

  it("relinks a test deleted with its unit's old place to the one rewritten beside its new place, which names its new name", async () => {
    const root = await seeded({ "src/price.ts": PRICE, "src/price.test.ts": `// tests formatPrice\n` });
    const before = await store(root);
    expect(before.get("formatPrice")!.tests).toEqual([{ file: "src/price.test.ts", via: "static" }]);
    // Deleted and written anew, not moved with git: git sees no rename, as when an agent rewrites the files.
    await rm(join(root, "src/price.ts"));
    await rm(join(root, "src/price.test.ts"));
    await write(root, "src/lib/money.ts", PRICE.replace("formatPrice", "formatMoney"));
    await write(root, "src/lib/money.test.ts", `import { formatMoney } from "./money.ts";\n`);
    const plan = await planIndex(root, CONFIG, { rationale: "Move and rename" });
    const uid = before.get("formatPrice")!.uid;
    expect(plan.moves.map((m) => [m.uid, m.key])).toEqual([[uid, "src/lib/money.ts#formatMoney"]]);
    expect(plan.relinks).toEqual([{ uid, key: "src/lib/money.ts#formatMoney", tests: [{ from: "src/price.test.ts", to: "src/lib/money.test.ts" }] }]);
    expect(plan.linked).toEqual([]);
    expect(formatIndexPlan(plan)).toContain("= src/lib/money.ts#formatMoney tests: src/price.test.ts -> src/lib/money.test.ts");

    await applyIndex(root, plan, human);
    expect((await store(root)).get("formatMoney")!.tests).toEqual([{ file: "src/lib/money.test.ts", via: "static" }]);
  });

  it("links a new test beside a renamed unit by the unit's new name", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    const uid = (await store(root)).get("formatPrice")!.uid;
    await write(root, "src/price.ts", PRICE.replace("formatPrice", "formatMoney"));
    await write(root, "src/price.test.ts", `import { formatMoney } from "./price.ts";\n`);
    const plan = await planIndex(root, CONFIG, { rationale: "Rename" });
    expect(plan.moves.map((m) => [m.uid, m.key])).toEqual([[uid, "src/price.ts#formatMoney"]]);
    expect(plan.linked).toEqual([{ uid, key: "src/price.ts#formatMoney", test: "src/price.test.ts" }]);
  });

  it("links a test written beside a unit after the unit was recorded, and only that one", async () => {
    const root = await seeded({ "src/price.ts": PRICE, "src/cart.ts": TOTAL, "src/cart.test.ts": "// says nothing about it\n" });
    const before = await store(root);
    expect(before.get("formatPrice")!.tests).toBeUndefined();
    expect(before.get("total")!.tests).toBeUndefined();
    // A new sibling test that names formatPrice; an edit to cart.test.ts that still does not name total.
    await write(root, "src/price.test.ts", `import { formatPrice } from "./price.ts";\n`);
    await write(root, "src/cart.test.ts", "// still says nothing about it\n");
    const plan = await planIndex(root, CONFIG);
    expect(plan.linked).toEqual([{ uid: before.get("formatPrice")!.uid, key: "src/price.ts#formatPrice", test: "src/price.test.ts" }]);
    expect(formatIndexPlan(plan)).toContain("= src/price.ts#formatPrice tests: + src/price.test.ts");
    expect(formatIndexPlan(plan)).toContain("0 relinked, 1 linked, 0 reclassified");

    // A link changes no code, so the command it gives asks for no rationale.
    expect(formatIndexPlan(plan).split("\n").at(-1)).toMatch(/To record it, run: poetics index --write$/);
    expect(await applyIndex(root, plan, human)).toBe(1);
    const after = await store(root);
    expect(after.get("formatPrice")!.tests).toEqual([{ file: "src/price.test.ts", via: "static" }]);
    expect(after.get("formatPrice")!.versions).toEqual(before.get("formatPrice")!.versions);
    // Recorded, so a second run links nothing.
    expect((await planIndex(root, CONFIG)).linked).toEqual([]);
  });

  it("links tests in a test folder that use a unit, at creation and when one is written later", async () => {
    const root = await seeded({ "src/price.ts": PRICE, "src/cart.ts": TOTAL, "test/price.test.ts": `import { formatPrice } from "../src/price";\nformatPrice(1);\n` });
    const before = await store(root);
    expect(before.get("formatPrice")!.tests).toEqual([{ file: "test/price.test.ts", via: "static" }]);
    expect(before.get("total")!.tests).toBeUndefined();
    await write(root, "test/all.test.ts", `import { formatPrice } from "../src/price";\nimport { total } from "../src/cart";\nformatPrice(total([1], 0));\n`);
    await write(root, "test/more.test.ts", `import { total } from "../src/cart";\ntotal([], 0);\n`);
    const plan = await planIndex(root, CONFIG);
    expect(plan.linked.map((link) => [link.key, link.test])).toEqual([
      ["src/cart.ts#total", "test/more.test.ts"],
      ["src/cart.ts#total", "test/all.test.ts"],
      ["src/price.ts#formatPrice", "test/all.test.ts"],
    ]);
    await applyIndex(root, plan, human);
    expect((await store(root)).get("total")!.tests).toHaveLength(2);
    expect((await planIndex(root, CONFIG)).linked).toEqual([]);
  });

  it("warns when a package the code uses is not installed, before and after writing", async () => {
    const root = await seeded({ "package.json": `{ "type": "module", "dependencies": { "money": "1" } }`, "src/price.ts": PRICE });
    expect((await planIndex(root, CONFIG)).notInstalled).toBeUndefined();
    await write(root, "src/pay.ts", `import { Money } from "money";\nexport function pay() { return Money(); }\n`);
    const plan = await planIndex(root, CONFIG, { rationale: "Pay" });
    expect(plan.notInstalled).toEqual(["money"]);
    expect(formatIndexPlan(plan)).toContain("! Not installed: money. Types from it are unknown, so interface changes may be wrong or missed. Install the project's dependencies before recording\n");
    expect(formatIndexPlan(plan, 1)).toContain("Undo what this wrote, install the project's dependencies and run it again\n");
    expect(formatIndexPlan({ ...plan, notInstalled: ["a", "b", "c", "d", "e", "f", "g"] })).toContain("! Not installed: a, b, c, d, e and 2 more. Types from them");
  });

  it("links an existing store's tests with a base from before them", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    const base = runGit(root, "rev-parse", "HEAD").trim();
    await write(root, "test/price.test.ts", `import { formatPrice } from "../src/price";\nformatPrice(1);\n`);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Test");
    expect((await planIndex(root, CONFIG)).linked).toEqual([]);
    expect((await planIndex(root, CONFIG, { since: base })).linked).toHaveLength(1);
  });

  it("replaces a deleted test with the one in a test folder that took its place", async () => {
    const root = await seeded({ "src/price.ts": PRICE, "src/price.test.ts": `// formatPrice\n` });
    await rm(join(root, "src/price.test.ts"));
    await write(root, "test/price.test.ts", `import { formatPrice } from "../src/price";\nformatPrice(1);\n`);
    await applyIndex(root, await planIndex(root, CONFIG), human);
    expect((await store(root)).get("formatPrice")!.tests).toEqual([{ file: "test/price.test.ts", via: "static" }]);
  });

  it("does not link a sibling test the change did not touch", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    // Written and committed by hand, outside poetics index.
    await write(root, "src/price.test.ts", `import { formatPrice } from "./price.ts";\n`);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Test");
    expect((await planIndex(root, CONFIG)).linked).toEqual([]);
  });

  it("links a Svelte component's test beside it, at creation and when written later", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-index-svelte-"));
    runGit(root, "init", "-q", "-b", "main");
    const config = { adapters: ["typescript", "svelte"], include: ["src/**/*.{ts,svelte}"], exclude: ["**/*.test.ts"] };
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, ...config }));
    await write(root, ".gitignore", ".poetics/cache/\n");
    const tag = `<script lang="ts">\n  let { label }: { label: string } = $props();\n</script>\n\n<b>{label}</b>\n`;
    await write(root, "src/Tag.svelte", tag);
    await write(root, "src/Tag.test.ts", `import Tag from "./Tag.svelte";\n`);
    await write(root, "src/Badge.svelte", tag);
    const first = await planIndex(root, config, { rationale: "Seed" });
    expect(first.created.find((u) => u.name === "Tag")!.tests).toEqual([{ file: "src/Tag.test.ts", via: "static" }]);
    expect(first.created.find((u) => u.name === "Badge")!.tests).toBeUndefined();
    await applyIndex(root, first, human);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");

    await write(root, "src/Badge.test.ts", `import Badge from "./Badge.svelte";\n`);
    expect((await planIndex(root, config)).linked.map((l) => [l.key, l.test])).toEqual([["src/Badge.svelte#Badge", "src/Badge.test.ts"]]);
  });

  it("leaves units a person already recorded alone", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    const unit = (await store(root)).get("formatPrice")!;
    await rm(join(root, "src/price.ts"));
    await write(root, "src/money.ts", PRICE);
    // Declared by hand, the way the poetics-refactor skill says.
    await write(root, `.poetics/units/${unit.uid}.json`, JSON.stringify({ ...unit, location: { file: "src/money.ts" }, lineage: [{ kind: "move", from: "src/price.ts" }] }));
    expect(await planIndex(root, CONFIG)).toMatchObject({ fresh: 1, moves: [], versions: [], created: [], removed: [] });
  });

  it("queues look-alikes instead of guessing, and writes nothing for them", async () => {
    const pair = TOTAL + TOTAL.replace("function total(", "function totalWithTax(");
    const root = await seeded({ "src/cart.ts": pair });
    await rm(join(root, "src/cart.ts"));
    await write(root, "src/sums.ts", pair.replace("function total(", "function sum(").replace("totalWithTax", "sumWithTax"));
    const plan = await planIndex(root, CONFIG, { rationale: "Move" });
    expect(plan.queued).toMatchObject([{ reason: "4 units share the same content", keys: ["src/sums.ts#sum", "src/sums.ts#sumWithTax"] }]);
    expect([plan.moves, plan.created, plan.removed]).toEqual([[], [], []]);
  });

  it("defaults the rationale to the commits since the base, and refuses to write without one", async () => {
    const root = await seeded({ "src/price.ts": PRICE });
    await write(root, "src/price.ts", PRICE.replace("100", "1000"));
    const none = await planIndex(root, CONFIG);
    expect(none.rationale).toBeUndefined();
    await expect(applyIndex(root, none, human)).rejects.toThrow("No rationale");

    runGit(root, "commit", "-q", "-am", "Use mills (#9)\n\nCo-Authored-By: Someone <x@example.com>");
    const fromCommits = await planIndex(root, CONFIG, { since: "HEAD~1" });
    expect(fromCommits.rationale).toBe("Use mills (#9)");
    expect(fromCommits.versions[0]!.version.links).toEqual([{ kind: "github-issue", ref: "#9" }]);
  });

  it("records React components with their props interface and renders deps when the config lists react", async () => {
    const config = { ...CONFIG, include: ["src/**/*.{ts,tsx}"], adapters: ["typescript", "react"] };
    const root = await seeded({});
    await write(root, "src/price.ts", "export function formatPrice(n: number) {\n  return n.toFixed(2);\n}\n");
    await write(root, "src/PriceTag.tsx", 'import { memo } from "react";\nimport { formatPrice } from "./price.ts";\nexport const PriceTag = memo(function PriceTag({ n, unit = "GBP" }: { n: number; unit?: string }) {\n  return <span>{formatPrice(n)} {unit}</span>;\n});\n');
    await write(root, "src/Page.tsx", 'import { PriceTag } from "./PriceTag.tsx";\nexport function Page() {\n  return <main><PriceTag n={1} /></main>;\n}\n');
    const plan = await planIndex(root, config, { rationale: "Add pages" });
    const made = new Map(plan.created.map((unit) => [unit.name, unit]));
    expect([...made.values()].map((u) => [u.name, u.kind, u.framework])).toEqual([
      ["Page", "component", "react"],
      ["PriceTag", "component", "react"],
      ["formatPrice", "function", "none"],
    ]);
    expect(Object.keys(made.get("Page")!.versions[0]!.deps ?? {})).toEqual([made.get("PriceTag")!.uid]);
  });

  it("takes a doc comment the store lacks, without a version or a rationale, and leaves docs whose comment is gone (ADR 0037)", async () => {
    const root = await seeded({
      "src/price.ts": `/** Formats cents. */\n${PRICE}`,
      "src/b.ts": PRICE.replace("formatPrice", "formatB"),
      "src/c.ts": `/** Formats c. */\n${PRICE.replace("formatPrice", "formatC")}`,
    });
    const before = await store(root);
    await write(root, "src/price.ts", `/**\n * Formats cents\n * as euros.\n */\n${PRICE}`);
    await write(root, "src/b.ts", `/** Formats b. */\n${PRICE.replace("formatPrice", "formatB")}`);
    await write(root, "src/c.ts", PRICE.replace("formatPrice", "formatC"));

    const plan = await planIndex(root, CONFIG);
    // Comments never change a content hash, so there is no version and nothing to give a reason for.
    expect(plan).toMatchObject({ versions: [], rationale: undefined, fresh: 3 });
    const price = before.get("formatPrice")!;
    const b = before.get("formatB")!;
    expect(plan.docs).toEqual([
      { uid: b.uid, key: "src/b.ts#formatB", to: "Formats b.", against: b.versions[0]!.contentHash },
      { uid: price.uid, key: "src/price.ts#formatPrice", from: "Formats cents.", to: "Formats cents\nas euros.", against: price.versions[0]!.contentHash },
    ]);
    const text = formatIndexPlan(plan);
    expect(text).toContain("# src/b.ts#formatB docs taken from its doc comment");
    expect(text).toContain("# src/price.ts#formatPrice docs updated from its doc comment");
    expect(text).toContain("0 reclassified, 2 redocumented, 0 queued");
    expect(await applyIndex(root, plan, human)).toBe(2);

    const after = await store(root);
    expect(after.get("formatPrice")).toMatchObject({ docs: "Formats cents\nas euros.", docsAgainst: price.versions[0]!.contentHash, versions: price.versions });
    expect(after.get("formatB")).toMatchObject({ docs: "Formats b.", docsAgainst: b.versions[0]!.contentHash });
    expect(after.get("formatC")!.docs).toBe("Formats c.");
    // Rewrapping the same words is no change.
    await write(root, "src/price.ts", `/** Formats cents as euros. */\n${PRICE}`);
    expect((await planIndex(root, CONFIG)).docs).toEqual([]);
  });

  it("writes docs against the version an edit records, and leaves docs an interface change left behind (ADR 0035)", async () => {
    const root = await seeded({ "src/a.ts": `/** Formats a. */\n${PRICE.replace("formatPrice", "formatA")}`, "src/b.ts": `/** Formats b. */\n${PRICE.replace("formatPrice", "formatB")}` });
    const widen = (name: string) => PRICE.replace("formatPrice", name).replace("(cents: number)", "(cents: number, digits = 2)").replace("toFixed(2)", "toFixed(digits)");
    await write(root, "src/a.ts", `/** Formats a to \`digits\` places. */\n${widen("formatA")}`);
    await write(root, "src/b.ts", `/** Formats b. */\n${widen("formatB")}`);

    const plan = await planIndex(root, CONFIG, { rationale: "Take digits" });
    const version = plan.versions.find(({ key }) => key === "src/a.ts#formatA")!.version;
    expect(version.change).toBe("interface");
    expect(plan.docs).toEqual([{ uid: expect.any(String), key: "src/a.ts#formatA", from: "Formats a.", to: "Formats a to `digits` places.", against: version.contentHash }]);
    await applyIndex(root, plan, human);
    const units = await store(root);
    expect(units.get("formatA")).toMatchObject({ docs: "Formats a to `digits` places.", docsAgainst: version.contentHash });
    // b's comment did not change with its interface, so its docs still point at the version before: stale-docs can say so.
    expect(units.get("formatB")!.docsAgainst).toBe(units.get("formatB")!.versions[0]!.contentHash);
  });

  it("reclassifies units an adapter now claims, without a rationale, re-recording the interface hash it now has", async () => {
    const plain = { ...CONFIG, include: ["src/**/*.{ts,tsx}"] };
    const root = await mkdtemp(join(tmpdir(), "poetics-index-reclassify-"));
    runGit(root, "init", "-q", "-b", "main");
    await write(root, "src/Page.tsx", "export function Page() {\n  return <main />;\n}\n");
    await write(root, "src/price.ts", PRICE);
    // Recorded before the React adapter: the component is a plain function.
    await applyIndex(root, await planIndex(root, plain, { rationale: "Seed" }), human);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Seed");
    expect((await store(root)).get("Page")).toMatchObject({ kind: "function", framework: "none" });

    const react = { ...plain, adapters: ["typescript", "react"] };
    const plan = await planIndex(root, react);
    expect(plan.reclassified).toEqual([
      { uid: (await store(root)).get("Page")!.uid, key: "src/Page.tsx#Page", from: { kind: "function", framework: "none" }, to: { kind: "component", framework: "react" } },
    ]);
    // A component's interface is its props, not a function signature: the same code, rehashed under the adapter's rules (ADR 0024).
    expect(plan).toMatchObject({ fresh: 1, moves: [], created: [], rationale: undefined });
    expect(plan.versions.map(({ key, version }) => [key, version.change])).toEqual([["src/Page.tsx#Page", "rehash"]]);
    expect(formatIndexPlan(plan)).toContain("* src/Page.tsx#Page function (none) -> component (react)");
    expect(await applyIndex(root, plan, human)).toBe(1);
    const page = (await store(root)).get("Page")!;
    expect([page.kind, page.framework, page.versions.map((v) => v.change)]).toEqual(["component", "react", ["created", "rehash"]]);
    expect((await planIndex(root, react)).reclassified).toEqual([]);
  });

  describe("declareLineage", () => {
    const ref = (file: string, name: string) => ({ file, name, kind: "function" as const });

    it("settles look-alikes poetics index would only queue, and refuses what the code disagrees with", async () => {
      const pair = TOTAL + TOTAL.replace("function total(", "function totalWithTax(");
      const root = await seeded({ "src/cart.ts": pair });
      const before = await store(root);
      await rm(join(root, "src/cart.ts"));
      await write(root, "src/sums.ts", pair.replace("function total(", "function sum(").replace("totalWithTax", "sumWithTax"));
      expect((await planIndex(root, CONFIG, { rationale: "x" })).queued).toHaveLength(1);

      await expect(declareLineage(root, CONFIG, { kind: "move", uids: [before.get("total")!.uid], to: [ref("src/nowhere.ts", "sum")] }, human)).rejects.toThrow(
        "Declaration rejected: there is no function sum in src/nowhere.ts",
      );
      const moved = await declareLineage(root, CONFIG, { kind: "move", uids: [before.get("total")!.uid], to: [ref("src/sums.ts", "sum")] }, human);
      expect(moved.moved.map((m) => [m.key, m.lineage])).toEqual([["src/sums.ts#sum", [{ kind: "move", from: "src/cart.ts" }, { kind: "rename", from: "total" }]]]);
      await declareLineage(root, CONFIG, { kind: "move", uids: [before.get("totalWithTax")!.uid], to: [ref("src/sums.ts", "sumWithTax")] }, human);
      expect(await planIndex(root, CONFIG)).toMatchObject({ fresh: 2, moves: [], created: [], removed: [], queued: [], rejected: [] });
    });

    it("writes a declared split's part with lineage both ways, and a merge's removal, each with its own reason", async () => {
      const root = await seeded({ "src/cart.ts": TOTAL, "src/price.ts": PRICE + PRICE.replace("formatPrice", "formatCents") });
      const before = await store(root);
      await write(root, "src/cart.ts", `${TOTAL}export function subtotal(items: number[]) {\n  return items.length;\n}\n`);
      const split = await declareLineage(root, CONFIG, { kind: "split", uids: [before.get("total")!.uid], to: [ref("src/cart.ts", "total"), ref("src/cart.ts", "subtotal")] }, human);
      expect(split.created.map((u) => [u.name, u.lineage, u.versions[0]!.rationale])).toEqual([
        ["subtotal", [{ kind: "split", uids: [before.get("total")!.uid] }], `Split out of total (${before.get("total")!.uid}).`],
      ]);
      expect((await store(root)).get("total")!.lineage).toEqual([{ kind: "split", uids: [split.created[0]!.uid] }]);

      await write(root, "src/price.ts", PRICE);
      const merge = await declareLineage(root, CONFIG, { kind: "merge", uids: [before.get("formatPrice")!.uid, before.get("formatCents")!.uid], to: [ref("src/price.ts", "formatPrice")] }, human);
      expect(merge.removed.map((r) => [r.uid, r.version.rationale])).toEqual([[before.get("formatCents")!.uid, `Merged into formatPrice (${before.get("formatPrice")!.uid}).`]]);
      const after = await store(root);
      expect(after.get("formatPrice")!.lineage).toEqual([{ kind: "merge", uids: [before.get("formatCents")!.uid] }]);
      expect(after.get("formatCents")!.versions.at(-1)!.change).toBe("removed");
    });
  });

  it("links each commit's issue references to the units in the files it touched", async () => {
    const root = await seeded({ "src/a.ts": TOTAL, "src/b.ts": PRICE });
    await write(root, "src/a.ts", TOTAL.replace("sum += item;", "sum += item * 2;"));
    runGit(root, "commit", "-q", "-am", "Double items (fixes #7)\n\nCo-Authored-By: Someone <x@example.com>");
    await write(root, "src/b.ts", PRICE.replace("100", "1000"));
    runGit(root, "commit", "-q", "-am", "Use mills\n\nRefs Pixerate/other#3");
    await write(root, "src/new.ts", "export function fresh() {\n  return 1;\n}\n");
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "Add fresh, see #8");

    const linksOf = (plan: Awaited<ReturnType<typeof planIndex>>) =>
      Object.fromEntries([...plan.versions.map((v) => [v.key, v.version.links]), ...plan.created.map((u) => [u.name, u.versions[0]!.links])]);
    expect(linksOf(await planIndex(root, CONFIG, { since: "HEAD~3" }))).toEqual({
      "src/a.ts#total": [{ kind: "github-issue", ref: "#7" }],
      "src/b.ts#formatPrice": [{ kind: "github-issue", ref: "Pixerate/other#3" }],
      fresh: [{ kind: "github-issue", ref: "#8" }],
    });
    // An explicit rationale speaks for the whole run, so its references go on every version.
    expect(linksOf(await planIndex(root, CONFIG, { since: "HEAD~3", rationale: "Pricing pass (#9)" }))["src/b.ts#formatPrice"]).toEqual([
      { kind: "github-issue", ref: "#9" },
      { kind: "github-issue", ref: "Pixerate/other#3" },
    ]);
  });
});

describe("indexWriteCommand", () => {
  const plan = (rationale: string | undefined, versionRationale: string) =>
    ({ base: null, rationale, fresh: 0, moves: [], versions: [{ uid: "u", key: "src/a.ts#a", version: { rationale: versionRationale } }], created: [], removed: [], relinks: [], linked: [], reclassified: [], queued: [], rejected: [] }) as unknown as Parameters<typeof indexWriteCommand>[0];

  it("adds --write to the dry run's own arguments, and a rationale to fill in when one is needed", () => {
    expect(indexWriteCommand(plan(undefined, ""))).toBe('poetics index --write --rationale "<why>"');
    expect(indexWriteCommand(plan(undefined, ""), ["--since", "main", "--agent", "gemini-cli"])).toBe('poetics index --since main --agent gemini-cli --write --rationale "<why>"');
  });

  it("asks for no rationale when the plan has one or needs none", () => {
    expect(indexWriteCommand(plan("From the commit", ""))).toBe("poetics index --write");
    expect(indexWriteCommand(plan(undefined, "Its own"))).toBe("poetics index --write");
  });

  it("keeps a rationale already given, quoted for the shell, and does not repeat --write", () => {
    expect(indexWriteCommand(plan("Fix it's total", ""), ["--write", "--rationale", "Fix it's total"])).toBe("poetics index --rationale 'Fix it'\\''s total' --write");
  });
});
