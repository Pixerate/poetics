import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REMOVED_CONTENT_HASH } from "@poetics/core";
import type { IssueTracker, TrackedPullRequest, TrackedReviewComment, Unit } from "@poetics/core";
import { checkStore, createValidator, loadSchemaSet, storePaths } from "@poetics/store";
import type { DraftRequest, Drafter } from "./draft.ts";
import { applyBackfill, applyPrehistory, confidenceOf, exportsIntroduced, walkChange, formatBackfillPlan, formatPrehistoryPlan, planBackfill, planPrehistory } from "./backfill.ts";
import { applyIndex, planIndex } from "./indexing.ts";
import { adaptersFor } from "./adapters.ts";
import { runGit, write } from "./test-helpers.ts";

const CONFIG = { include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] };
// Each test builds a git repository and indexes it, which can pass Vitest's 5s default when the whole suite runs at once.
const GIT_TIMEOUT_MS = 30_000;

const commit = (root: string, message: string) => {
  runGit(root, "add", "-A");
  runGit(root, "commit", "-q", "-m", message);
};

/** A repository with history but no store: the case backfill exists for. */
async function adopted(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-backfill-"));
  runGit(root, "init", "-q", "-b", "main");
  await write(root, "package.json", JSON.stringify({ name: "@x/pkg", type: "module" }));
  await write(root, ".gitignore", ".poetics/cache/\n");
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], ...CONFIG }));
  await write(root, "src/price.ts", "export function formatPrice(n: number) {\n  return n.toFixed(2);\n}\n");
  await write(root, "docs/guide.md", "Call `formatPrice` for invoices.\n");
  commit(root, "feat(core): add formatPrice\n\nInvoices need two decimals (#12).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");

  await write(root, "src/util.ts", "export function one() {\n  return 1;\n}\nexport function two() {\n  return 2;\n}\n");
  commit(root, "chore: initial import");

  await write(root, "src/tax.ts", "export function taxOf(n: number) {\n  return n * 0.2;\n}\n");
  await write(root, ".changeset/tax.md", '---\n"@x/pkg": minor\n---\n\nAdd taxOf so totals can show VAT separately.\n');
  commit(root, "feat: tax");

  // Not committed yet: one with TSDoc, one without.
  await write(root, "src/new.ts", "/** Rounds half up. */\nexport function roundHalf(n: number) {\n  return Math.round(n);\n}\nexport function bare() {}\n");
  return root;
}

const byName = (plan: Awaited<ReturnType<typeof planBackfill>>) => new Map(plan.created.map(({ unit }) => [unit.name, unit]));

describe("planBackfill", { timeout: GIT_TIMEOUT_MS }, () => {
  it("infers each new unit's rationale from the most specific evidence, with a computed confidence", async () => {
    const root = await adopted();
    const plan = await planBackfill(root, CONFIG);
    const units = byName(plan);
    const sha = (subject: string) => runGit(root, "log", "--format=%H", `--grep=${subject}`).trim();

    expect(units.get("formatPrice")!.versions[0]).toMatchObject({
      change: "created",
      commit: sha("add formatPrice"),
      rationale: "Invoices need two decimals (#12).",
      actor: { kind: "agent", tool: "Claude Opus 5.5", reviewed: false },
      links: [
        { kind: "github-issue", ref: "#12" },
        { kind: "doc", ref: "docs/guide.md" },
      ],
      inferred: { by: "poetics-backfill", confidence: "high", sources: ["commit", "doc"], drafted: false, reviewed: false },
    });
    // The same commit introduced both, so its text speaks to neither in particular.
    expect(units.get("one")!.versions[0]).toMatchObject({ rationale: "initial import", actor: { kind: "human" }, inferred: { confidence: "medium" } });
    // The commit introduced taxOf alone, so its changeset speaks to this unit, not only to its package.
    expect(units.get("taxOf")!.versions[0]).toMatchObject({
      rationale: "Add taxOf so totals can show VAT separately.",
      links: [{ kind: "changeset", ref: ".changeset/tax.md" }],
      inferred: { confidence: "high", sources: ["changeset", "commit"] },
    });
    expect(units.get("roundHalf")!.versions[0]).toMatchObject({ rationale: "Rounds half up.", inferred: { confidence: "low", sources: ["comment"] } });
    expect(units.get("roundHalf")!.versions[0]!.commit).toBeUndefined();
    expect(units.get("bare")!.versions[0]).toMatchObject({ rationale: expect.stringContaining("nothing in the repository says why"), inferred: { confidence: "low", sources: [] } });
    expect(plan.byConfidence).toEqual({ high: 2, medium: 2, low: 2 });
  });

  it("treats a changeset that does not name the unit as speaking to its package, not to it", async () => {
    const root = await adopted();
    await write(root, "src/fee.ts", "export function feeOf(n: number) {\n  return n * 0.01;\n}\n");
    await write(root, ".changeset/fees.md", '---\n"@x/pkg": patch\n---\n\nCharge a card fee.\n');
    commit(root, "feat: fees");
    expect(byName(await planBackfill(root, CONFIG)).get("feeOf")!.versions[0]).toMatchObject({ rationale: "Charge a card fee.", inferred: { confidence: "medium" } });
  });

  it("treats a changeset that names the unit among others as speaking to the whole change", async () => {
    const root = await adopted();
    await write(root, "src/cart.ts", "export function cartTotal() {\n  return 0;\n}\nexport function cartCount() {\n  return 0;\n}\n");
    await write(root, ".changeset/cart.md", '---\n"@x/pkg": minor\n---\n\nAdd a cart: `cartTotal` sums it and `cartCount` counts it.\n');
    commit(root, "feat: cart");
    const units = byName(await planBackfill(root, CONFIG));
    expect(units.get("cartTotal")!.versions[0]).toMatchObject({ rationale: expect.stringContaining("cartTotal"), inferred: { confidence: "medium", sources: ["changeset", "commit"] } });
    expect(units.get("cartCount")!.versions[0]!.inferred!.confidence).toBe("medium");
  });

  it("counts the unit's own doc comment as speaking to it when the change's text is shared", async () => {
    const root = await adopted();
    await write(root, "src/count.ts", "/** Counts items, skipping empty ones. */\nexport function countOf() {\n  return 1;\n}\nexport function sizeOf() {\n  return 2;\n}\n");
    commit(root, "feat: counting");
    const units = byName(await planBackfill(root, CONFIG));
    // The doc comment says what this unit is for and leads; the shared reason follows it (ADR 0019).
    expect(units.get("countOf")!.versions[0]).toMatchObject({ rationale: "Counts items, skipping empty ones.\n\ncounting", inferred: { confidence: "high", sources: ["commit", "comment"] } });
    expect(units.get("sizeOf")!.versions[0]).toMatchObject({ rationale: "counting", inferred: { confidence: "medium", sources: ["commit"] } });
  });

  // ADR 0019 kept a one-unit commit's text as the whole rationale; ADR 0022 leads it with the doc comment too, since
  // on repositories that adopt Poetics late that text is often a few words ("feat: environmentManager").
  it("leads a one-unit commit's text with the unit's doc comment as well", async () => {
    const root = await adopted();
    await write(root, "src/trim.ts", "/** Trims whitespace from both ends. */\nexport function trimBoth(s: string) {\n  return s.trim();\n}\n");
    // Only this file: adopted() leaves src/new.ts uncommitted.
    runGit(root, "add", "src/trim.ts");
    runGit(root, "commit", "-q", "-m", "feat: trim pasted codes\n\nPasted coupon codes carry stray spaces.");
    expect(byName(await planBackfill(root, CONFIG)).get("trimBoth")!.versions[0]).toMatchObject({
      rationale: "Trims whitespace from both ends.\n\nPasted coupon codes carry stray spaces.",
      inferred: { confidence: "high", sources: ["commit", "comment"] },
    });
  });

  it("counts what a commit introduced when it was made, so a survivor of a large commit is not about it alone (ADR 0022)", async () => {
    const root = await adopted();
    await write(root, "src/legacy.ts", "export function keepMe() {\n  return 1;\n}\nexport function dropMe() {\n  return 2;\n}\n");
    runGit(root, "add", "src/legacy.ts");
    runGit(root, "commit", "-q", "-m", "initial commit");
    await write(root, "src/legacy.ts", "export function keepMe() {\n  return 1;\n}\n");
    runGit(root, "add", "src/legacy.ts");
    runGit(root, "commit", "-q", "-m", "chore: drop dropMe");
    // keepMe is the only unit left from "initial commit", but that commit introduced two exports.
    expect(byName(await planBackfill(root, CONFIG)).get("keepMe")!.versions[0]).toMatchObject({ rationale: "initial commit", inferred: { confidence: "medium", sources: ["commit"] } });
  });

  it("never stores author names or emails", async () => {
    const root = await adopted();
    const text = JSON.stringify((await planBackfill(root, CONFIG)).created.map(({ unit }) => unit));
    expect(text).not.toContain("noreply@anthropic.com");
    expect(text).not.toContain("test@example.com");
    expect(text).not.toContain("Test");
  });

  it("writes the units, after which a second plan has nothing to create", async () => {
    const root = await adopted();
    expect(await applyBackfill(root, await planBackfill(root, CONFIG))).toBe(6);
    const files = await readdir(join(root, ".poetics/units"));
    const written = await Promise.all(files.map(async (f) => JSON.parse(await readFile(join(root, ".poetics/units", f), "utf8")) as Unit));
    expect(written.find((u) => u.name === "formatPrice")!.versions[0]!.actor).toEqual({ kind: "agent", tool: "Claude Opus 5.5", reviewed: false });
    expect((await planBackfill(root, CONFIG)).created).toEqual([]);
  });

  it("warns when a package the code uses is not installed", async () => {
    const root = await adopted();
    await write(root, "package.json", JSON.stringify({ type: "module", dependencies: { money: "1" } }));
    await write(root, "src/pay.ts", "import { Money } from 'money';\nexport function pay() {\n  return Money();\n}\n");
    const plan = await planBackfill(root, CONFIG);
    expect(plan.notInstalled).toEqual(["money"]);
    expect(formatBackfillPlan(plan)).toContain("! Not installed: money.");
  });

  it("lists tests in a test folder that use a recorded unit and are not linked to it", async () => {
    const root = await adopted();
    await applyIndex(root, await planIndex(root, CONFIG, { rationale: "Recorded by hand" }), { kind: "human" });
    await write(root, "test/money.test.ts", "import { formatPrice } from '../src/price';\nformatPrice(1);\n");
    expect((await planBackfill(root, CONFIG)).missingTests).toMatchObject([{ name: "formatPrice", test: "test/money.test.ts" }]);
  });

  it("leaves existing units alone and lists their gaps, unrecorded changes and candidate notes", async () => {
    const root = await adopted();
    await applyIndex(root, await planIndex(root, CONFIG, { rationale: "Recorded by hand" }), { kind: "human" });
    const before = await readdir(join(root, ".poetics/units"));
    await write(root, "src/price.ts", "/** Formats a price. */\nexport function formatPrice(n: number) {\n  // HACK: toFixed rounds half to even on some engines\n  return n.toFixed(3);\n}\n");
    await write(root, "src/price.test.ts", "import { formatPrice } from './price.ts';\n");
    const plan = await planBackfill(root, CONFIG);
    expect(plan.created).toEqual([]);
    expect(plan.unrecorded).toBe(1);
    expect(plan.missingDocs.map((g) => g.name)).toEqual(["formatPrice"]);
    expect(plan.missingTests).toMatchObject([{ name: "formatPrice", test: "src/price.test.ts" }]);
    expect(plan.candidateNotes).toEqual([{ file: "src/price.ts", line: 3, text: "HACK: toFixed rounds half to even on some engines" }]);
    expect(await readdir(join(root, ".poetics/units"))).toEqual(before);
  });
});

describe("confidenceOf", () => {
  it("is high for a reason with evidence about this unit alone, medium for a shared reason, and low with no reason", () => {
    expect(confidenceOf({ reason: true, specific: true })).toBe("high");
    expect(confidenceOf({ reason: true, specific: false })).toBe("medium");
    expect(confidenceOf({ reason: false, specific: true })).toBe("low");
    expect(confidenceOf({ reason: false, specific: false })).toBe("low");
  });
});

describe("formatBackfillPlan", { timeout: GIT_TIMEOUT_MS }, () => {
  it("lists new units with their confidence, then what to add by hand, then a summary", async () => {
    const root = await adopted();
    const text = formatBackfillPlan(await planBackfill(root, CONFIG));
    expect(text).toContain("+ src/price.ts#formatPrice [high] Invoices need two decimals (#12).");
    expect(text).toMatch(/Would create 6 new unit\(s\) \(2 high, 2 medium, 2 low confidence\)\. Run with --write to write them\.$/);
  });

  it("backfills React components as components when the config lists react", async () => {
    const root = await adopted();
    await write(root, "src/Badge.tsx", "export function Badge() {\n  return <b />;\n}\n");
    const units = byName(await planBackfill(root, { ...CONFIG, include: ["src/**/*.{ts,tsx}"], adapters: ["typescript", "react"] }));
    expect(units.get("Badge")).toMatchObject({ kind: "component", framework: "react" });
  });
});

describe("planPrehistory", { timeout: GIT_TIMEOUT_MS }, () => {
  const TOTAL = (name: string) => `export function ${name}(items: number[], rate: number): number {\n  let sum = 0;\n  for (const item of items) {\n    if (item <= 0) continue;\n    sum += item;\n  }\n  return sum + Math.round(sum * rate * 100) / 100;\n}\n`;

  /** A repo with history, then adopted: the snapshot's unit files are committed last. */
  async function adoptedLate(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "poetics-prehistory-"));
    runGit(root, "init", "-q", "-b", "main");
    await write(root, ".gitignore", ".poetics/cache/\n");
    await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], ...CONFIG }));
    await write(root, "src/price.ts", TOTAL("formatPrice"));
    commit(root, "Add formatPrice (#1)");
    await write(root, "src/price.ts", TOTAL("formatPrice").replace("sum += item;", "sum += item * 2;"));
    commit(root, "Double each item for bulk orders\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>");
    await write(root, "src/price.ts", "");
    await write(root, "src/money.ts", TOTAL("formatAmount").replace("sum += item;", "sum += item * 2;"));
    commit(root, "Move to money");
    await applyBackfill(root, await planBackfill(root, CONFIG));
    commit(root, "Adopt Poetics");
    return root;
  }

  it("follows a unit back through edits, renames and moves, stopping at the commit that recorded it", async () => {
    const root = await adoptedLate();
    const plan = await planPrehistory(root, CONFIG);
    const sha = (subject: string) => runGit(root, "log", "--format=%H", `--grep=${subject}`).trim();
    expect(plan.commits).toBe(4);
    expect(plan.units).toHaveLength(1);
    const [entry] = plan.units;
    expect(entry).toMatchObject({ name: "formatAmount", file: "src/money.ts" });
    expect(entry!.stoppedAt).toBeUndefined();
    expect(entry!.prehistory).toMatchObject([
      { change: "created", parent: null, commit: sha("Add formatPrice"), rationale: "Add formatPrice (#1)", links: [{ kind: "github-pr", ref: "#1" }], actor: { kind: "human" }, inferred: { by: "poetics-backfill", confidence: "high", sources: ["commit"] } },
      { change: "behaviour", commit: sha("Double each item"), rationale: "Double each item for bulk orders", actor: { kind: "agent", tool: "Claude Opus 5.5", reviewed: false } },
    ]);
    expect(entry!.prehistory[1]!.parent).toBe(entry!.prehistory[0]!.contentHash);
  });

  it("writes prehistory once, after which re-running changes nothing", async () => {
    const root = await adoptedLate();
    expect(await applyPrehistory(root, await planPrehistory(root, CONFIG))).toBe(1);
    expect(await applyPrehistory(root, await planPrehistory(root, CONFIG))).toBe(0);
    const files = await readdir(join(root, ".poetics/units"));
    const unit = JSON.parse(await readFile(join(root, ".poetics/units", files[0]!), "utf8")) as Unit;
    expect([unit.prehistory!.length, unit.versions.length, unit.versions[0]!.change]).toEqual([2, 1, "created"]);
  });

  it("does not claim history across a move matching would only queue", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-prehistory-queue-"));
    runGit(root, "init", "-q", "-b", "main");
    await write(root, ".gitignore", ".poetics/cache/\n");
    await write(root, "src/cart.ts", TOTAL("total") + TOTAL("totalWithTax"));
    commit(root, "Add totals");
    await write(root, "src/cart.ts", "");
    await write(root, "src/sums.ts", TOTAL("sum") + TOTAL("sumWithTax"));
    commit(root, "Move totals");
    await applyBackfill(root, await planBackfill(root, CONFIG));
    commit(root, "Adopt Poetics");
    const plan = await planPrehistory(root, CONFIG);
    const sum = plan.units.find((u) => u.name === "sum")!;
    expect(sum.prehistory.map((v) => v.change)).toEqual(["created"]);
    expect(sum.stoppedAt).toMatchObject({ reason: "4 units share the same content" });
    expect(sum.prehistory[0]!.commit).toBe(runGit(root, "log", "--format=%H", "--grep=Move totals").trim());
  });

  it("describes the plan for people", async () => {
    const root = await adoptedLate();
    expect(formatPrehistoryPlan(await planPrehistory(root, CONFIG))).toMatch(/^src\/money\.ts#formatAmount: 2 version\(s\) back to [0-9a-f]{7}\nWould record 2 version\(s\) of prehistory for 1 unit\(s\), from 4 commit\(s\)\./);
  });
  describe("with an issue tracker", () => {
    /** A tracker that knows one pull request, for the commit whose subject starts with `subject`. */
    const trackerFor = (root: string, subject: string, pr: Partial<TrackedPullRequest>, comments: TrackedReviewComment[] = []): IssueTracker => {
      const sha = runGit(root, "log", "--format=%H", `--grep=^${subject}`).trim();
      const full: TrackedPullRequest = { number: 7, url: "https://github.com/acme/shop/pull/7", title: "Bulk orders", body: "Fixes #2", labels: [], ...pr };
      return {
        name: "github",
        async pullRequestsFor(commit) {
          return commit === sha ? [full] : [];
        },
        async reviewComments() {
          return comments;
        },
      };
    };

    it("links pull requests and closed issues, raises confidence when one speaks to the unit, and never quotes it", async () => {
      const root = await adoptedLate();
      const tracker = trackerFor(root, "Double each item", { body: "formatPrice doubles for bulk. Fixes #2" });
      const plan = await planPrehistory(root, CONFIG, { tracker, trackerStatus: "used" });
      const doubled = plan.units[0]!.prehistory[1]!;
      expect(doubled.links).toEqual([
        { kind: "github-pr", ref: "#7", url: "https://github.com/acme/shop/pull/7" },
        { kind: "github-issue", ref: "#2" },
      ]);
      expect(doubled.inferred).toMatchObject({ confidence: "high", sources: ["commit", "pull-request", "issue"] });
      expect(doubled.rationale).toBe("Double each item for bulk orders");
      expect(JSON.stringify(plan)).not.toContain("doubles for bulk");
      expect(plan.tracker).toEqual({ name: "github", status: "used", pullRequests: 1 });
      expect(formatPrehistoryPlan(plan)).toContain("GitHub: linked 1 pull request(s).");
    });

    it("keeps a commit or pull request that names the unit among others it changed at medium", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-prehistory-shared-"));
      runGit(root, "init", "-q", "-b", "main");
      await write(root, ".gitignore", ".poetics/cache/\n");
      await write(root, "src/cart.ts", TOTAL("total") + TOTAL("subtotal").replace("let sum = 0;", "let sum = 1;"));
      commit(root, "Add totals");
      await write(root, "src/cart.ts", TOTAL("total").replace("sum += item;", "sum += item * 2;") + TOTAL("subtotal").replace("let sum = 0;", "let sum = 1;").replace("sum += item;", "sum += item * 3;"));
      commit(root, "Scale total for bulk orders, and subtotal with it");
      await applyBackfill(root, await planBackfill(root, CONFIG));
      commit(root, "Adopt Poetics");
      const tracker = trackerFor(root, "Scale total", { title: "Scale total", body: "" });
      const plan = await planPrehistory(root, CONFIG, { tracker, trackerStatus: "used" });
      const total = plan.units.find((u) => u.name === "total")!;
      expect(total.prehistory.map((v) => [v.change, v.inferred!.confidence])).toEqual([
        ["created", "medium"],
        ["behaviour", "medium"],
      ]);
    });

    it("counts a review comment on the unit's lines in that commit as speaking to it", async () => {
      const root = await adoptedLate();
      const tracker = trackerFor(root, "Double each item", {}, [{ path: "src/price.ts", startLine: 5, endLine: 5, body: "why double?" }]);
      const doubled = (await planPrehistory(root, CONFIG, { tracker, trackerStatus: "used" })).units[0]!.prehistory[1]!;
      expect(doubled.inferred).toMatchObject({ confidence: "high", sources: ["commit", "pull-request", "issue", "comment"] });
    });

    it("gives snapshot units the same links and confidence", async () => {
      const root = await adopted();
      const sha = runGit(root, "log", "--format=%H", "-1").trim();
      const tracker: IssueTracker = {
        name: "github",
        async pullRequestsFor(commit) {
          return commit === sha ? [{ number: 9, url: "u9", title: "t", body: "", labels: [] }] : [];
        },
        async reviewComments() {
          return [];
        },
      };
      const plan = await planBackfill(root, CONFIG, { tracker, trackerStatus: "used" });
      const linked = plan.created.filter(({ unit }) => (unit.versions[0]!.links ?? []).some((l) => typeof l !== "string" && l.kind === "github-pr" && l.ref === "#9"));
      expect(linked.length).toBeGreaterThan(0);
      for (const { unit } of linked) expect(unit.versions[0]!.inferred!.sources).toContain("pull-request");
      expect(plan.tracker).toEqual({ name: "github", status: "used", pullRequests: 1 });
      expect(formatBackfillPlan(plan)).toContain("GitHub: linked 1 pull request(s).");
    });

    it("leaves prehistory recorded without a tracker alone when a walk with one would change it", async () => {
      const root = await adoptedLate();
      expect(await applyPrehistory(root, await planPrehistory(root, CONFIG))).toBe(1);
      const tracker = trackerFor(root, "Double each item", {});
      const plan = await planPrehistory(root, CONFIG, { tracker, trackerStatus: "used" });
      expect([plan.units, plan.kept]).toEqual([[], 1]);
      expect(formatPrehistoryPlan(plan)).toContain("1 unit(s) keep the prehistory already recorded, which this walk would not extend.");
    });
  });

  describe("with a drafter", () => {
    /** Drafts from the first evidence it is given, and records every request. */
    const recording = (calls: DraftRequest[]): Drafter => ({
      id: "test",
      async draft(request) {
        calls.push(request);
        const first = request.evidence[0];
        return first ? { rationale: `Drafted for ${request.unit.name} at ${request.change}.`, cites: [first.id], diffOnly: false } : { rationale: "What changed; the reason is not recorded.", cites: [], diffOnly: true };
      },
    });
    const privateTracker = (root: string, visibility: "public" | "private"): IssueTracker => {
      const sha = runGit(root, "log", "--format=%H", "--grep=^Double each item").trim();
      return {
        name: "github",
        async pullRequestsFor(commit) {
          return commit === sha ? [{ number: 7, url: "u7", title: "Bulk orders", body: "Secret plan for the bulk discount", labels: [] }] : [];
        },
        async reviewComments() {
          return [];
        },
        async visibility() {
          return visibility;
        },
      };
    };

    it("drafts each reconstructed version from its code and evidence, and marks it drafted", async () => {
      const root = await adoptedLate();
      const calls: DraftRequest[] = [];
      const plan = await planPrehistory(root, CONFIG, { drafter: recording(calls) });
      const [created, doubled] = plan.units[0]!.prehistory;
      expect([created!.rationale, doubled!.rationale]).toEqual(["Drafted for formatPrice at created.", "Drafted for formatPrice at behaviour."]);
      expect(doubled!.inferred).toMatchObject({ drafted: true, confidence: "high" });
      const request = calls.find((c) => c.change === "behaviour")!;
      expect(request.code).toContain("sum += item * 2;");
      expect(request.previous).toContain("sum += item;");
      expect(request.evidence).toEqual([{ id: "e1", source: "commit", ref: doubled!.commit, text: "Double each item for bulk orders" }]);
      expect(plan.draft).toEqual({ drafted: 2, cached: 0, rejected: [], failed: [] });
      expect(formatPrehistoryPlan(plan)).toContain("Drafted 2 rationale(s); 0 rejected and 0 failed kept their extracted rationale.");
    });

    it("sends pull request text only for a public repository or with draftPrivate, never to be quoted", async () => {
      const root = await adoptedLate();
      const sent = async (visibility: "public" | "private", draftPrivate: boolean) => {
        const calls: DraftRequest[] = [];
        await planPrehistory(root, CONFIG, { tracker: privateTracker(root, visibility), trackerStatus: "used", drafter: recording(calls), ...(draftPrivate ? { draftPrivate } : {}) });
        return calls.find((c) => c.change === "behaviour")!;
      };
      expect((await sent("private", false)).evidence.map((e) => e.source)).toEqual(["commit"]);
      const opted = await sent("private", true);
      expect(opted.evidence.map((e) => e.source)).toEqual(["commit", "pull-request"]);
      expect(opted.doNotQuote).toEqual(["e2"]);
      expect((await sent("public", false)).evidence.map((e) => e.source)).toEqual(["commit", "pull-request"]);
    });

    it("drafts snapshot units and counts confidence after drafting", async () => {
      const root = await adopted();
      const calls: DraftRequest[] = [];
      const diffOnly: Drafter = {
        id: "diff",
        async draft(request) {
          calls.push(request);
          return { rationale: "What it does; the reason is not recorded.", cites: [], diffOnly: true };
        },
      };
      const plan = await planBackfill(root, CONFIG, { drafter: diffOnly });
      expect(plan.created.every(({ unit }) => unit.versions[0]!.rationale === "What it does; the reason is not recorded." && unit.versions[0]!.inferred!.drafted)).toBe(true);
      expect(plan.byConfidence).toEqual({ high: 0, medium: 0, low: plan.created.length });
      expect(calls[0]!.code).toMatch(/^export function /);
      expect(formatBackfillPlan(plan)).toContain(`Drafted ${plan.created.length} rationale(s)`);
    });

    it("gives a recovered unit's created version the drafted rationale of its last change", async () => {
      const root = await mkdtemp(join(tmpdir(), "poetics-draft-removed-"));
      runGit(root, "init", "-q", "-b", "main");
      await write(root, ".gitignore", ".poetics/cache/\n");
      await write(root, "src/a.ts", TOTAL("keepMe") + TOTAL("dropMe"));
      commit(root, "Add both");
      await write(root, "src/a.ts", TOTAL("keepMe"));
      commit(root, "Drop dropMe");
      await applyBackfill(root, await planBackfill(root, CONFIG));
      commit(root, "Adopt Poetics");
      const plan = await planPrehistory(root, CONFIG, { includeRemoved: true, drafter: recording([]) });
      const [unit] = plan.removed;
      expect(unit!.versions[0]!.rationale).toBe(unit!.prehistory!.at(-1)!.rationale);
      expect(unit!.versions[1]!.rationale).toBe("Drafted for dropMe at removed.");
    });

    it("leaves prehistory recorded without drafts alone", async () => {
      const root = await adoptedLate();
      expect(await applyPrehistory(root, await planPrehistory(root, CONFIG))).toBe(1);
      const plan = await planPrehistory(root, CONFIG, { drafter: recording([]) });
      expect([plan.units, plan.kept]).toEqual([[], 1]);
    });
  });

  describe("with includeRemoved", () => {
    const DISCOUNT = (rate: string) => `export function applyDiscount(price: number, code: string): number {\n  if (code.length === 0) return price;\n  const off = Math.round(price * ${rate});\n  for (let i = 0; i < code.length; i++) {\n    if (code[i] === "x") return price;\n  }\n  return price - off;\n}\n`;
    const sha = (root: string, subject: string) => runGit(root, "log", "--format=%H", `--grep=${subject}`).trim();
    const SCHEMAS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../schemas");

    /** formatPrice lives on; applyDiscount is added, changed and deleted, all before Poetics is adopted. */
    async function deletedBeforeAdoption(): Promise<string> {
      const root = await mkdtemp(join(tmpdir(), "poetics-prehistory-removed-"));
      runGit(root, "init", "-q", "-b", "main");
      await write(root, ".gitignore", ".poetics/cache/\n");
      await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], ...CONFIG }));
      await write(root, "src/price.ts", TOTAL("formatPrice"));
      await write(root, "src/discount.ts", DISCOUNT("0.1"));
      commit(root, "Add pricing");
      await write(root, "src/discount.ts", DISCOUNT("0.15"));
      commit(root, "Raise the discount (#7)");
      await write(root, "src/discount.ts", "");
      commit(root, "Drop applyDiscount: coupons replace it");
      await applyBackfill(root, await planBackfill(root, CONFIG));
      commit(root, "Adopt Poetics");
      return root;
    }

    it("recovers an export deleted before adoption as a removed unit with its history", async () => {
      const root = await deletedBeforeAdoption();
      expect((await planPrehistory(root, CONFIG)).removed).toEqual([]);
      const plan = await planPrehistory(root, CONFIG, { includeRemoved: true });
      expect(plan.removed).toHaveLength(1);
      const [unit] = plan.removed;
      expect(unit).toMatchObject({ kind: "function", framework: "none", name: "applyDiscount", location: { file: "src/discount.ts" } });
      expect(unit!.prehistory!.map((v) => [v.change, v.commit])).toEqual([
        ["created", sha(root, "Add pricing")],
        ["behaviour", sha(root, "Raise the discount")],
      ]);
      const [created, removed] = unit!.versions;
      expect(created).toMatchObject({ ...unit!.prehistory![1], parent: null, change: "created" });
      expect(removed).toEqual({
        contentHash: REMOVED_CONTENT_HASH,
        provisional: true,
        parent: created!.contentHash,
        change: "removed",
        commit: sha(root, "Drop applyDiscount"),
        actor: { kind: "human" },
        rationale: "Drop applyDiscount: coupons replace it",
        inferred: { by: "poetics-backfill", confidence: "high", sources: ["commit"], drafted: false, reviewed: false },
      });
    });

    it("writes recovered units the store accepts, and finds nothing new on a rerun", async () => {
      const root = await deletedBeforeAdoption();
      // formatPrice's prehistory, and the recovered applyDiscount.
      expect(await applyPrehistory(root, await planPrehistory(root, CONFIG, { includeRemoved: true }))).toBe(2);
      const result = await checkStore(storePaths(root), createValidator(await loadSchemaSet(SCHEMAS)));
      expect(result.problems.filter((p) => p.severity === "error")).toEqual([]);
      expect((await planPrehistory(root, CONFIG, { includeRemoved: true })).removed).toEqual([]);
      commit(root, "Record the recovered unit");
      expect((await planPrehistory(root, CONFIG, { includeRemoved: true })).removed).toEqual([]);
    });

    it("leaves code deleted after its unit file was committed to poetics index", async () => {
      for (const together of [false, true]) {
        const root = await mkdtemp(join(tmpdir(), "poetics-prehistory-recorded-"));
        runGit(root, "init", "-q", "-b", "main");
        await write(root, ".gitignore", ".poetics/cache/\n");
        await write(root, "src/discount.ts", DISCOUNT("0.1"));
        // Recorded in a later commit, or in the same commit as the code.
        if (!together) commit(root, "Add applyDiscount");
        await applyBackfill(root, await planBackfill(root, CONFIG));
        commit(root, "Adopt Poetics");
        await write(root, "src/discount.ts", "");
        commit(root, "Drop applyDiscount");
        expect((await planPrehistory(root, CONFIG, { includeRemoved: true })).removed).toEqual([]);
      }
    });

    it("lists recovered deletions for people", async () => {
      const root = await deletedBeforeAdoption();
      const text = formatPrehistoryPlan(await planPrehistory(root, CONFIG, { includeRemoved: true }));
      expect(text).toMatch(/^- src\/discount\.ts#applyDiscount: deleted in [0-9a-f]{7} \[high\], 2 version\(s\) before; Drop applyDiscount: coupons replace it$/m);
      expect(text).toContain("1 deleted export(s) would be recovered as removed units.");
    });
  });

  describe("over a range", () => {
    const sha = (root: string, subject: string) => runGit(root, "log", "--format=%H", `--grep=${subject}`).trim();

    it("walks only the commits after from, opening code that was already there at its first change", async () => {
      const root = await adoptedLate();
      const from = sha(root, "Add formatPrice");
      const plan = await planPrehistory(root, CONFIG, { from });
      expect(plan.commits).toBe(3);
      expect(plan.range).toEqual({ from, to: runGit(root, "rev-parse", "HEAD").trim() });
      const [entry] = plan.units;
      expect(entry!.prehistory).toMatchObject([{ change: "created", parent: null, commit: sha(root, "Double each item"), rationale: "Double each item for bulk orders" }]);
      expect(entry!.stoppedAt).toEqual({ commit: sha(root, "Double each item"), reason: `the range starts after ${from.slice(0, 7)}; earlier history was not walked` });
    });

    it("lets a walk from further back extend what a shorter range wrote", async () => {
      const root = await adoptedLate();
      expect(await applyPrehistory(root, await planPrehistory(root, CONFIG, { from: sha(root, "Add formatPrice") }))).toBe(1);
      const full = await planPrehistory(root, CONFIG);
      expect(await applyPrehistory(root, full)).toBe(1);
      const files = await readdir(join(root, ".poetics/units"));
      const unit = JSON.parse(await readFile(join(root, ".poetics/units", files[0]!), "utf8")) as Unit;
      expect(unit.prehistory).toEqual(full.units[0]!.prehistory);
      expect(unit.prehistory!.map((v) => v.change)).toEqual(["created", "behaviour"]);
    });

    it("gives code nothing when it did not change in the range", async () => {
      const root = await adoptedLate();
      const plan = await planPrehistory(root, CONFIG, { from: sha(root, "Move to money") });
      expect([plan.commits, plan.units]).toEqual([1, []]);
    });

    it("leaves out units recorded after to, rather than stopping their prehistory short", async () => {
      const root = await adoptedLate();
      const to = sha(root, "Move to money");
      const plan = await planPrehistory(root, CONFIG, { to });
      expect([plan.commits, plan.units, plan.beyond, plan.range]).toEqual([3, [], 1, { to }]);
      expect(formatPrehistoryPlan(plan)).toContain(`1 unit(s) were recorded after ${to.slice(0, 7)}, where the range ends; walk to a later commit to reach them.`);
    });

    it("skips units recorded by from, whose prehistory is before the range", async () => {
      const root = await adoptedLate();
      await write(root, "src/money.ts", TOTAL("formatAmount").replace("sum += item;", "sum += item * 3;"));
      commit(root, "Triple each item");
      const plan = await planPrehistory(root, CONFIG, { from: sha(root, "Adopt Poetics") });
      expect([plan.commits, plan.units, plan.beyond]).toEqual([1, [], 0]);
    });

    it("refuses refs that name no commit, a from off the first-parent line, and a range in an empty repository", async () => {
      const root = await adoptedLate();
      await expect(planPrehistory(root, CONFIG, { from: "no-such-ref" })).rejects.toThrow("no-such-ref does not name a commit");
      await expect(planPrehistory(root, CONFIG, { from: "HEAD", to: sha(root, "Add formatPrice") })).rejects.toThrow(/is not on the first-parent line of/);
      const empty = await mkdtemp(join(tmpdir(), "poetics-prehistory-empty-"));
      runGit(empty, "init", "-q", "-b", "main");
      await expect(planPrehistory(empty, CONFIG, { from: "HEAD" })).rejects.toThrow("The repository has no commits to walk a range of");
    });

    it("says where the range starts in the summary", async () => {
      const root = await adoptedLate();
      const from = sha(root, "Add formatPrice");
      expect(formatPrehistoryPlan(await planPrehistory(root, CONFIG, { from }))).toContain(`from 3 commit(s) after ${from.slice(0, 7)}.`);
    });
  });
});

describe("exportsIntroduced", { timeout: GIT_TIMEOUT_MS }, () => {
  it("counts the exports a commit added in scope, deleted since or not, following renames and skipping deletions", async () => {
    const root = await adopted();
    const head = (subject: string) => runGit(root, "log", "--format=%H", `--grep=${subject}`).trim();
    const all = () => true;
    const ts = adaptersFor(root, { adapters: ["typescript"] });
    expect(exportsIntroduced(root, head("add formatPrice"), all, ts)).toBe(1);
    expect(exportsIntroduced(root, head("initial import"), all, ts)).toBe(2);
    expect(exportsIntroduced(root, head("initial import"), (file) => file !== "src/util.ts", ts)).toBe(0);
    expect(exportsIntroduced(root, head("initial import"), all, ts, 1)).toBe(1);
    runGit(root, "mv", "src/util.ts", "src/utils.ts");
    await write(root, "src/utils.ts", "export function one() {\n  return 1;\n}\nexport function two() {\n  return 2;\n}\nexport function three() {\n  return 3;\n}\n");
    runGit(root, "add", "src/utils.ts");
    runGit(root, "commit", "-q", "-m", "refactor: rename util and add three");
    // A rename is read against the file's old name, so only three is new.
    expect(exportsIntroduced(root, head("rename util"), all, ts)).toBe(1);
    runGit(root, "rm", "-q", "src/tax.ts");
    runGit(root, "commit", "-q", "-m", "chore: drop tax");
    expect(exportsIntroduced(root, head("drop tax"), all, ts)).toBe(0);
  });
});

describe("walkChange", () => {
  const hash = (n: string) => `b3:${n.repeat(64)}` as const;
  it("is interface when the signature as written changed, cosmetic when the runtime tree did not, else behaviour", () => {
    expect(walkChange({ signature: "f(a)", runtimeHash: hash("1") }, { signature: "f(a, b)", runtimeHash: hash("1") })).toBe("interface");
    expect(walkChange({ signature: "f(a)", runtimeHash: hash("1") }, { signature: "f(a)", runtimeHash: hash("1") })).toBe("cosmetic");
    expect(walkChange({ signature: "f(a)", runtimeHash: hash("1") }, { signature: "f(a)", runtimeHash: hash("2") })).toBe("behaviour");
  });

  it("is never cosmetic when neither side has a runtime hash, as for a language without erasable types", () => {
    expect(walkChange({ signature: "f(a)" }, { signature: "f(a)" })).toBe("behaviour");
  });
});
