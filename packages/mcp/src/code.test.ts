import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTypeScriptIndexer } from "@poetics/adapter-typescript";
import { REMOVED_CONTENT_HASH } from "@poetics/core";
import type { Unit } from "@poetics/core";
import { openIndex, rebuildIndex, storePaths } from "@poetics/store";
import { codeView } from "./code.ts";
import { callReadTool, changedUnits, contextPack } from "./read-tools.ts";
import type { ReadContext } from "./read-tools.ts";

const UID = {
  price: "01JB8K0000000000000000000A",
  round: "01JB8K0000000000000000000B",
  label: "01JB8K0000000000000000000C",
  gone: "01JB8K0000000000000000000D",
  old: "01JB8K0000000000000000000E",
};

const FILES = {
  "src/round.ts": `/** Rounds half up. */\nexport function roundHalf(n: number): number {\n  return Math.round(n);\n}\n`,
  "src/price.ts": `import { roundHalf } from "./round.ts";\n\n/** Formats cents. */\nexport function formatPrice(cents: number, currency = "EUR"): string {\n  return \`\${roundHalf(cents) / 100} \${currency}\`;\n}\n`,
  "src/label.ts": `import { formatPrice } from "./price.ts";\n\nexport function label(cents: number) {\n  return formatPrice(cents) + missing();\n}\n\nexport function fresh() {}\n`,
};

async function write(root: string, file: string, text: string) {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), text);
}

/** A project whose store has a unit for each export but `fresh`, one for deleted code, and one removed. */
async function project(): Promise<{ root: string; ctx: ReadContext }> {
  const root = await mkdtemp(join(tmpdir(), "poetics-mcp-code-"));
  for (const [file, text] of Object.entries(FILES)) await write(root, file, text);
  // The test formatPrice links, so the store is valid; it exports nothing, so it is no unit.
  await write(root, "src/price.test.ts", "// formatPrice tests\n");
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"] }));
  const code = createTypeScriptIndexer({ root, files: Object.keys(FILES) }).index().units;
  const hashOf = (name: string) => code.find((u) => u.name === name)!.contentHash;
  const unit = (uid: string, name: string, file: string, contentHash: Unit["versions"][number]["contentHash"], extra: Partial<Unit> = {}): Unit => ({
    uid,
    kind: "function",
    framework: "none",
    name,
    location: { file },
    versions: [{ contentHash, parent: null, change: "created", actor: { kind: "human" }, rationale: `Create ${name}` }],
    ...extra,
  });
  const units = [
    unit(UID.price, "formatPrice", "src/price.ts", hashOf("formatPrice"), { docs: "Formats cents.", tests: [{ file: "src/price.test.ts", via: "static" }] }),
    unit(UID.round, "roundHalf", "src/round.ts", hashOf("roundHalf"), { docs: "Rounds half\n  up." }),
    // Recorded before its last edit, so it is stale.
    unit(UID.label, "label", "src/label.ts", `b3:${"9".repeat(64)}`),
    unit(UID.gone, "gone", "src/gone.ts", `b3:${"8".repeat(64)}`),
    unit(UID.old, "old", "src/old.ts", `b3:${"7".repeat(64)}`),
  ];
  units[4]!.versions.push({ contentHash: REMOVED_CONTENT_HASH, provisional: true, parent: `b3:${"7".repeat(64)}`, change: "removed", actor: { kind: "human" }, rationale: "Gone." });
  for (const u of units) await write(root, `.poetics/units/${u.uid}.json`, JSON.stringify(u));
  const paths = storePaths(root);
  const db = openIndex(":memory:");
  await rebuildIndex(paths, db);
  return { root, ctx: { paths, db, code: () => codeView(root, units) } };
}

describe("codeView", () => {
  it("joins indexed code to the units at their places, with a uid graph", async () => {
    const { ctx } = await project();
    const view = await ctx.code!();
    expect([...view.byUid.keys()].sort()).toEqual([UID.price, UID.round, UID.label].sort());
    expect(view.untracked.map((u) => u.name)).toEqual(["fresh"]);
    expect(view.missing).toEqual([UID.gone]);
    expect(view.graph.dependenciesOf(UID.label)).toEqual([UID.price]);
    expect(view.graph.dependentsOf(UID.round)).toEqual([UID.price]);
    expect(view.graph.unresolved).toMatchObject([{ from: UID.label, kind: "calls", reason: "missing does not resolve to a declaration" }]);
    expect(view.sourceOf(view.byUid.get(UID.round)!)).toBe("export function roundHalf(n: number): number {\n  return Math.round(n);\n}");
    // After its doc comment on line 1.
    expect(view.linesOf(view.byUid.get(UID.round)!)).toEqual({ startLine: 2, endLine: 4 });
    expect(view.linesOf(view.byUid.get(UID.price)!)).toEqual({ startLine: 4, endLine: 6 });
  });
});

describe("context packs with code", () => {
  it("include the unit's code and signature, and its callers' and dependencies' signatures", async () => {
    const { ctx } = await project();
    const pack = await contextPack(ctx, { unit: UID.price });
    expect(pack.unit.signature).toBe('export function formatPrice(cents: number, currency = "EUR"): string');
    expect(pack.code).toContain("return `${roundHalf(cents) / 100} ${currency}`;");
    expect(pack.dependencies).toMatchObject([{ uid: UID.round, signature: "export function roundHalf(n: number): number" }]);
    expect(pack.callers).toMatchObject([{ uid: UID.label, signature: "export function label(cents: number)" }]);
    expect(pack.missing).toEqual([]);
  });

  it("keep the first lines of code that does not fit, and say what they cut", async () => {
    const { ctx } = await project();
    const full = await contextPack(ctx, { unit: UID.price });
    // Room for the unit and a few tokens more, so the code has to be cut.
    const unitOnly = { ...full, code: undefined, notes: [], tests: [], dependencies: [], callers: [], history: [], truncated: { code: 1 }, estimatedTokens: 0 };
    const tight = await contextPack(ctx, { unit: UID.price, tokenBudget: Math.ceil(JSON.stringify(unitOnly).length / 4) + 30 });
    expect(tight.truncated["code"]).toBeGreaterThan(0);
    expect(tight.code ?? "").toMatch(/^export function formatPrice/);
  });

  it("say when the indexer cannot read the unit", async () => {
    const { ctx } = await project();
    expect((await contextPack(ctx, { unit: UID.gone })).missing).toEqual(["code and signatures: no function gone in src/gone.ts that the TypeScript indexer can read"]);
  });
});

describe("poetics_impact", () => {
  it("ranks what a change to the given units would reach, with unresolved uses inside it", async () => {
    const { ctx } = await project();
    const report = (await callReadTool(ctx, "poetics_impact", { units: ["roundHalf"] })) as {
      impact: Array<{ name: string; distance: number; reason: string }>;
      unresolved: Array<{ name: string }>;
    };
    expect(report.impact.map(({ name, distance, reason }) => [name, distance, reason])).toEqual([
      ["roundHalf", 0, "own"],
      ["formatPrice", 1, "closure"],
      ["label", 2, "closure"],
    ]);
    expect(report.unresolved.map((u) => u.name)).toEqual(["label"]);
  });

  it("takes changed units and interface changes from a change set", () => {
    const set = {
      from: "a",
      to: "b",
      unrecorded: [],
      decisions: [],
      notes: [],
      commits: [
        {
          commit: "c",
          subject: "s",
          units: [
            { uid: UID.round, name: "roundHalf", kind: "function" as const, file: "src/round.ts", status: "changed" as const, lineage: [], versions: [{ change: "interface" }] },
            { uid: UID.price, name: "formatPrice", kind: "function" as const, file: "src/price.ts", status: "changed" as const, lineage: [], versions: [{ change: "behaviour" }] },
          ],
        },
      ],
    } as unknown as Parameters<typeof changedUnits>[0];
    expect(changedUnits(set)).toEqual({ changed: [UID.price, UID.round].sort(), interfaceChanged: [UID.round] });
  });
});

describe("poetics_verify", () => {
  it("reports stale, untracked and missing units, stale docs, untested units and unresolved uses", async () => {
    const { root, ctx } = await project();
    expect(((await callReadTool(ctx, "poetics_verify", {})) as { staleDocs: unknown[] }).staleDocs).toEqual([]);
    await write(root, "src/round.ts", FILES["src/round.ts"].replace("Rounds half up.", "Rounds half to even."));
    const report = (await callReadTool(ctx, "poetics_verify", {})) as Record<string, Array<Record<string, unknown>>> & { ok: boolean };
    expect(report.ok).toBe(false);
    expect(report.stale!.map((u) => u["name"])).toEqual(["label"]);
    expect(report.untracked!.map((u) => u["name"])).toEqual(["fresh"]);
    expect(report.missing!.map((u) => u["name"])).toEqual(["gone"]);
    // Stored with a line break the code does not have, which alone is not stale.
    expect(report.staleDocs).toMatchObject([{ name: "roundHalf", stored: "Rounds half\n  up.", code: "Rounds half to even.", reason: "differs" }]);
    expect(report.untested!.map((u) => u["name"]).sort()).toEqual(["label", "roundHalf"]);
    expect(report.unresolved!.map((u) => u["name"])).toEqual(["label"]);

    const scoped = (await callReadTool(ctx, "poetics_verify", { scope: "src/price.ts" })) as { ok: boolean; stale: unknown[]; untested: unknown[] };
    expect([scoped.ok, scoped.stale, scoped.untested]).toEqual([true, [], []]);
  });

  it("reports docs written against a version before an interface change, once and not as differing (ADR 0035)", async () => {
    const { root, ctx } = await project();
    const file = join(root, ".poetics/units", `${UID.price}.json`);
    const price = JSON.parse(await readFile(file, "utf8")) as Unit;
    const current = price.versions[0]!.contentHash;
    const earlier = `b3:${"6".repeat(64)}` as Unit["versions"][number]["contentHash"];
    price.versions = [
      { ...price.versions[0]!, contentHash: earlier },
      { contentHash: current, parent: earlier, change: "interface", actor: { kind: "human" }, rationale: "Takes a currency." },
    ];
    await write(root, `.poetics/units/${UID.price}.json`, JSON.stringify({ ...price, docsAgainst: earlier }));
    const report = (await callReadTool(ctx, "poetics_verify", {})) as { staleDocs: Array<Record<string, unknown>> };
    expect(report.staleDocs).toEqual([{ uid: UID.price, name: "formatPrice", file: "src/price.ts", stored: "Formats cents.", code: "Formats cents.", reason: "interface-changed" }]);

    await write(root, `.poetics/units/${UID.price}.json`, JSON.stringify({ ...price, docsAgainst: current }));
    expect(((await callReadTool(ctx, "poetics_verify", {})) as { staleDocs: unknown[] }).staleDocs).toEqual([]);
  });
});

describe("poetics_verify and the store's files (ADR 0033)", () => {
  it("lists store problems for units in scope, and fails on an error", async () => {
    const { ctx } = await project();
    type Report = { ok: boolean; store: Array<{ severity: string; file: string; message: string }> };
    const verify = async (scope?: string) => (await callReadTool(ctx, "poetics_verify", scope === undefined ? {} : { scope })) as Report;
    // gone's code was deleted without a removed version, which the store rules also flag.
    const all = await verify();
    expect(all.store).toMatchObject([{ severity: "error", file: `.poetics/units/${UID.gone}.json`, message: expect.stringMatching(/src\/gone\.ts does not exist/) }]);

    const price = await verify("src/price.ts");
    expect(price).toMatchObject({ ok: true, store: [] });

    const gone = await verify("src/gone.ts");
    expect(gone.ok).toBe(false);
    expect(gone.store.map((p) => p.file)).toEqual([`.poetics/units/${UID.gone}.json`]);
  });

  it("always lists problems in the config, lock and notes, and in unit files it cannot read", async () => {
    const { root, ctx } = await project();
    await write(root, ".poetics/units/01JB8K00000000000000000BAD.json", "{ not json");
    await write(root, ".poetics/notes/01JB8N0000000000000000000B.json", JSON.stringify({ id: "01JB8N0000000000000000000B", kind: "gotcha" }));
    const report = (await callReadTool(ctx, "poetics_verify", { scope: "src/price.ts" })) as { ok: boolean; store: Array<{ file: string }> };
    expect(report.ok).toBe(false);
    expect(new Set(report.store.map((p) => p.file))).toEqual(new Set([".poetics/units/01JB8K00000000000000000BAD.json", ".poetics/notes/01JB8N0000000000000000000B.json"]));
  });
});

describe("poetics_verify on reverted code", () => {
  it("keeps a note confirmed when the code is back to what it observed, and flags it while it differs (ADR 0032)", async () => {
    const { root, ctx } = await project();
    const file = join(root, ".poetics", "units", `${UID.price}.json`);
    const price = JSON.parse(await readFile(file, "utf8")) as Unit;
    const original = price.versions[0]!.contentHash;
    const other = `b3:${"6".repeat(64)}` as const;
    const edit = (contentHash: Unit["versions"][number]["contentHash"], parent: Unit["versions"][number]["contentHash"]) =>
      ({ contentHash, parent, change: "behaviour" as const, actor: { kind: "human" as const }, rationale: "Edited." });
    const note = { id: "01JB8N0000000000000000000A", kind: "gotcha", area: "tooling", title: "Cents", symptoms: ["boom"], cause: "Because.", fix: "Fix.", anchors: { units: [{ uid: UID.price, observedAt: original }] }, status: "active", actor: { kind: "human" } };
    await write(root, `.poetics/notes/${note.id}.json`, JSON.stringify(note));
    const staleNotes = async () => ((await callReadTool(ctx, "poetics_verify", { scope: "src/price.ts" })) as { staleNotes: unknown[] }).staleNotes;

    price.versions.push(edit(other, original));
    await writeFile(file, JSON.stringify(price));
    expect(await staleNotes()).toMatchObject([{ id: note.id, units: [UID.price] }]);

    price.versions.push(edit(original, other));
    await writeFile(file, JSON.stringify(price));
    expect(await staleNotes()).toEqual([]);
  });
});

describe("codeView with React", () => {
  it("sees components and renders edges when the config lists react", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-mcp-react-"));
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
    const root = await mkdtemp(join(tmpdir(), "poetics-mcp-svelte-"));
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
  });
});
