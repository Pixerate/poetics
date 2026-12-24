import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTypeScriptIndexer } from "@poetics/adapter-typescript";
import { codeView, currentHashes } from "@poetics/cli";
import { REMOVED_CONTENT_HASH } from "@poetics/core";
import type { Unit } from "@poetics/core";
import { openIndex, rebuildIndex, storePaths } from "@poetics/store";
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

describe("poetics_status", () => {
  it("reports stale, untracked and missing units, stale docs, untested units and unresolved uses", async () => {
    const { root, ctx } = await project();
    expect(((await callReadTool(ctx, "poetics_status", {})) as { staleDocs: unknown[] }).staleDocs).toEqual([]);
    await write(root, "src/round.ts", FILES["src/round.ts"].replace("Rounds half up.", "Rounds half to even."));
    const report = (await callReadTool(ctx, "poetics_status", {})) as Record<string, Array<Record<string, unknown>>> & { ok: boolean };
    expect(report.ok).toBe(false);
    expect(report.stale!.map((u) => u["name"])).toEqual(["label"]);
    expect(report.untracked!.map((u) => u["name"])).toEqual(["fresh"]);
    expect(report.missing!.map((u) => u["name"])).toEqual(["gone"]);
    // Stored with a line break the code does not have, which alone is not stale.
    expect(report.staleDocs).toMatchObject([{ name: "roundHalf", stored: "Rounds half\n  up.", code: "Rounds half to even.", reason: "differs" }]);
    expect(report.untested!.map((u) => u["name"]).sort()).toEqual(["label", "roundHalf"]);
    expect(report.unresolved!.map((u) => u["name"])).toEqual(["label"]);

    const scoped = (await callReadTool(ctx, "poetics_status", { scope: "src/price.ts" })) as { ok: boolean; stale: unknown[]; untested: unknown[] };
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
    const report = (await callReadTool(ctx, "poetics_status", {})) as { staleDocs: Array<Record<string, unknown>> };
    expect(report.staleDocs).toEqual([{ uid: UID.price, name: "formatPrice", file: "src/price.ts", stored: "Formats cents.", code: "Formats cents.", reason: "interface-changed" }]);

    await write(root, `.poetics/units/${UID.price}.json`, JSON.stringify({ ...price, docsAgainst: current }));
    expect(((await callReadTool(ctx, "poetics_status", {})) as { staleDocs: unknown[] }).staleDocs).toEqual([]);
  });
});

describe("poetics_status and the store's files (ADR 0033)", () => {
  it("lists store problems for units in scope, and fails on an error", async () => {
    const { ctx } = await project();
    type Report = { ok: boolean; store: Array<{ severity: string; file: string; message: string }> };
    const verify = async (scope?: string) => (await callReadTool(ctx, "poetics_status", scope === undefined ? {} : { scope })) as Report;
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
    const report = (await callReadTool(ctx, "poetics_status", { scope: "src/price.ts" })) as { ok: boolean; store: Array<{ file: string }> };
    expect(report.ok).toBe(false);
    expect(new Set(report.store.map((p) => p.file))).toEqual(new Set([".poetics/units/01JB8K00000000000000000BAD.json", ".poetics/notes/01JB8N0000000000000000000B.json"]));
  });
});

describe("poetics_status on reverted code", () => {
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
    const staleNotes = async () => ((await callReadTool(ctx, "poetics_status", { scope: "src/price.ts" })) as { staleNotes: unknown[] }).staleNotes;

    price.versions.push(edit(other, original));
    await writeFile(file, JSON.stringify(price));
    expect(await staleNotes()).toMatchObject([{ id: note.id, units: [UID.price] }]);

    price.versions.push(edit(original, other));
    await writeFile(file, JSON.stringify(price));
    expect(await staleNotes()).toEqual([]);
  });
});

describe("poetics_unit and context packs on recorded test runs (ADR 0040)", () => {
  const RUN = "01JB8K0000000000000000001A";

  /** Records a run of formatPrice's linked test against the code as it is. */
  async function record({ root, ctx }: Awaited<ReturnType<typeof project>>, outcome: "passed" | "failed") {
    await write(root, "pnpm-lock.yaml", "lock\n");
    const view = await ctx.code!();
    const now = currentHashes(root, view);
    const run = {
      id: RUN,
      actor: { kind: "human" },
      runner: { name: "vitest", version: "5.0.0" },
      runtime: { name: "node", version: "24.15.0" },
      lockfile: { file: "pnpm-lock.yaml", hash: now.fileHashOf("pnpm-lock.yaml") },
      testFiles: [{ file: "src/price.test.ts", hash: now.fileHashOf("src/price.test.ts"), tests: [{ name: "works", outcome }] }],
      units: { [UID.price]: { contentHash: view.byUid.get(UID.price)!.contentHash, closureHash: now.closures.get(UID.price) } },
    };
    await write(root, `.poetics/evidence/${RUN}.json`, JSON.stringify(run));
  }
  const price = (ctx: ReadContext) => callReadTool(ctx, "poetics_unit", { unit: UID.price });

  it("verifies a unit and its test by a fresh pass, until something it calls changes", async () => {
    const repo = await project();
    await record(repo, "passed");
    expect(await price(repo.ctx)).toMatchObject({ verification: { state: "verified", evidence: RUN }, tests: [{ file: "src/price.test.ts", verified: true }] });
    await write(repo.root, "src/round.ts", FILES["src/round.ts"].replace("Math.round", "Math.floor"));
    expect(await price(repo.ctx)).toMatchObject({
      verification: { state: "stale", evidence: RUN, changed: ["its code or code it may depend on"] },
      tests: [{ verified: false }],
    });
  });

  it("names the test whose recorded run failed", async () => {
    const repo = await project();
    await record(repo, "failed");
    expect(await price(repo.ctx)).toMatchObject({ verification: { state: "failing", file: "src/price.test.ts", test: "works" }, tests: [{ verified: false }] });
  });

  it("a pack says the same as poetics_unit when a run covers the unit, and counts it in its budget", async () => {
    const repo = await project();
    const before = await contextPack(repo.ctx, { unit: UID.price });
    await record(repo, "passed");
    const pack = await contextPack(repo.ctx, { unit: UID.price });
    expect(pack).toMatchObject({ verification: { state: "verified", evidence: RUN }, tests: [{ file: "src/price.test.ts", via: "static", verified: true }] });
    expect(pack.estimatedTokens).toBeGreaterThan(before.estimatedTokens);
    await write(repo.root, "src/round.ts", FILES["src/round.ts"].replace("Math.round", "Math.floor"));
    expect(await contextPack(repo.ctx, { unit: UID.price })).toMatchObject({ verification: { state: "stale" }, tests: [{ verified: false }] });
  });

  it("a pack says nothing of runs when none covers the unit, so it costs no tokens", async () => {
    const repo = await project();
    await record(repo, "passed");
    const pack = await contextPack(repo.ctx, { unit: UID.round });
    expect(pack).not.toHaveProperty("verification");
    const unrun = await project();
    const price = await contextPack(unrun.ctx, { unit: UID.price });
    expect(price).not.toHaveProperty("verification");
    expect(price.tests).toEqual([{ file: "src/price.test.ts", via: "static" }]);
  });

  it("leaves both out when there is a run but no code to compare it with", async () => {
    const repo = await project();
    await record(repo, "passed");
    const { code: _code, ...storeOnly } = repo.ctx;
    const unit = (await price(storeOnly)) as { tests: object[] };
    expect(unit).not.toHaveProperty("verification");
    expect(unit.tests).toEqual([{ file: "src/price.test.ts", via: "static" }]);
    const pack = await contextPack(storeOnly, { unit: UID.price });
    expect(pack).not.toHaveProperty("verification");
    expect(pack.tests).toEqual(unit.tests);
  });
});
