import { rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMOVED_CONTENT_HASH, gitBlobHash } from "@poetics/core";
import type { Unit } from "@poetics/core";
import { checkChange } from "./change.ts";
import { declarationsIn } from "./declarations.ts";
import { FN_A, SCOPE, makeGitRepo, runGit, unitFor, write, writeUnitFile } from "./test-helpers.ts";

const UID = "01JB8K0000000000000000000A";
const UID_B = "01JB8K0000000000000000000B";
const kinds = (report: Awaited<ReturnType<typeof checkChange>>) => report.findings.map((f) => `${f.severity}:${f.kind}`);
const FN_A2 = "export function a() {\n  return 2;\n}";

function appendVersion(unit: Unit, source: string, extra: Partial<Unit["versions"][number]> = {}): Unit {
  unit.versions.push({
    contentHash: gitBlobHash(source),
    provisional: true,
    parent: unit.versions.at(-1)!.contentHash,
    change: "behaviour",
    actor: { kind: "human" },
    rationale: "Return 2 so the total is right",
    links: [{ kind: "github-issue", ref: "#1" }],
    ...extra,
  });
  return unit;
}

describe("checkChange", () => {
  it("passes when nothing changed", async () => {
    const root = await makeGitRepo(UID);
    expect(await checkChange(root, "HEAD", SCOPE)).toMatchObject({ changedCodeFiles: [], changedUnits: 0, findings: [] });
  });

  it("flags a code change with no unit version", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/a.ts", `${FN_A2}\n`);
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(report.changedCodeFiles).toEqual(["src/a.ts"]);
    expect(kinds(report)).toEqual(["error:stale"]);
  });

  it("passes a code change recorded with a version and a test change", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/a.ts", `${FN_A2}\n`);
    await write(root, "src/a.test.ts", "// updated\n");
    await writeUnitFile(root, appendVersion(unitFor(UID, "a", FN_A), FN_A2));
    expect((await checkChange(root, "HEAD", SCOPE)).findings).toEqual([]);
  });

  it("warns when a behaviour change has no test change and no links", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/a.ts", `${FN_A2}\n`);
    await writeUnitFile(root, appendVersion(unitFor(UID, "a", FN_A), FN_A2, { links: [] }));
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(kinds(report)).toEqual(["warning:no-links", "warning:unverified"]);
    // Each warning says what clears it, so an agent need not read the CLI's source to find out.
    expect(report.findings[0]!.message).toMatch(/add the one it came from to the version's links, e\.g\. \{"kind":"github-issue","ref":"#123"\}.*or leave it if nothing tracked asked for the change$/);
    expect(report.findings[1]!.message).toMatch(/none of its linked tests changed \(src\/a\.test\.ts\); add a test for the change there, or link the test that covers it with poetics_link_test \(by hand: the unit's tests, "via": "explicit"\)$/);
  });

  it("tells a behaviour change with no linked tests to write and link one", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/a.ts", `${FN_A2}\n`);
    await writeUnitFile(root, appendVersion(unitFor(UID, "a", FN_A, { tests: [] }), FN_A2));
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(kinds(report)).toEqual(["warning:unverified"]);
    expect(report.findings[0]!.message).toBe(
      'a: behaviour change but the unit has no linked tests; write a test beside it that names it (src/a.test.ts) and run poetics index --write to link it, or link the test that covers it with poetics_link_test (by hand: the unit\'s tests, "via": "explicit")',
    );
  });

  it("flags new exports without units, including in new files", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/b.ts", "export function b() {}\n");
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(report.findings.map((f) => `${f.kind}:${f.file}`)).toEqual(["untracked:src/b.ts"]);
  });

  it("flags units left behind when their file is deleted", async () => {
    const root = await makeGitRepo(UID);
    await rm(join(root, "src", "a.ts"));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["error:orphaned"]);
  });

  it("accepts a deleted export recorded with a removed version", async () => {
    const root = await makeGitRepo(UID);
    await rm(join(root, "src", "a.ts"));
    await writeUnitFile(
      root,
      appendVersion(unitFor(UID, "a", FN_A), "", { contentHash: REMOVED_CONTENT_HASH, change: "removed", rationale: "Folded into b" }),
    );
    expect((await checkChange(root, "HEAD", SCOPE)).findings).toEqual([]);
  });

  it("flags deleted unit files", async () => {
    const root = await makeGitRepo(UID);
    await rm(join(root, "src", "a.ts"));
    await rm(join(root, ".poetics", "units", `${UID}.json`));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["error:deleted-unit"]);
  });

  it("warns when a removal leaves dependents without versions", async () => {
    const root = await makeGitRepo(UID);
    const callerSource = "export function b() {\n  return a();\n}";
    const caller = unitFor(UID_B, "b", callerSource, { location: { file: "src/b.ts" }, tests: [] });
    caller.versions[0]!.deps = { [UID]: gitBlobHash(FN_A) };
    await write(root, "src/b.ts", `${callerSource}\n`);
    await writeUnitFile(root, caller);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "caller");

    await rm(join(root, "src", "a.ts"));
    await writeUnitFile(root, appendVersion(unitFor(UID, "a", FN_A), "", { contentHash: REMOVED_CONTENT_HASH, change: "removed" }));
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(kinds(report)).toEqual(["warning:callers-not-updated"]);
    expect(report.findings[0]!.message).toBe("a: removed but its dependent b got no version; check b still works with it, or leave it if it needed no change");
  });

  it("flags edits to earlier versions", async () => {
    const root = await makeGitRepo(UID);
    const unit = unitFor(UID, "a", FN_A);
    unit.versions[0]!.rationale = "Rewritten";
    await writeUnitFile(root, unit);
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["error:rewritten-history"]);
  });

  it("requires lineage when a unit moves, and accepts it when present", async () => {
    const root = await makeGitRepo(UID);
    runGit(root, "mv", "src/a.ts", "src/moved.ts");
    const moved = unitFor(UID, "a", FN_A, { location: { file: "src/moved.ts" } });
    await writeUnitFile(root, moved);
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["error:missing-lineage"]);

    await writeUnitFile(root, { ...moved, lineage: [{ kind: "move", from: "src/a.ts" }] });
    expect((await checkChange(root, "HEAD", SCOPE)).findings).toEqual([]);
  });

  it("warns on a new lineage entry found only as a file's lone leftover pair (ADR 0029)", async () => {
    const root = await makeGitRepo(UID);
    const renamed = "export function b() {\n  return 1;\n}";
    await write(root, "src/a.ts", `${renamed}\n`);
    const unit = { ...appendVersion(unitFor(UID, "a", FN_A), renamed), name: "b" };
    await writeUnitFile(root, { ...unit, lineage: [{ kind: "rename", from: "a", via: "lone", score: 0.43 }] });
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(kinds(report).filter((k) => k.includes("lone"))).toEqual(["warning:lone-match"]);
    expect(report.findings.find((f) => f.kind === "lone-match")!.message).toBe(
      "b: rename from a was inferred only because it was the one unit left in its file (similarity 0.43); check it is the same unit, or declare which is which with lineage (poetics-refactor)",
    );

    await writeUnitFile(root, { ...unit, lineage: [{ kind: "rename", from: "a", via: "similarity", score: 0.8 }] });
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).not.toContain("warning:lone-match");
  });

  it("does not warn again about a lone match an earlier commit recorded", async () => {
    const root = await makeGitRepo(UID);
    await writeUnitFile(root, { ...unitFor(UID, "a", FN_A), lineage: [{ kind: "rename", from: "old", via: "lone", score: 0.3 }] });
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "lone");
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).not.toContain("warning:lone-match");
  });

  it("warns when an interface change leaves dependents without versions", async () => {
    const root = await makeGitRepo(UID);
    const callerSource = "export function b() {\n  return a();\n}";
    const caller = unitFor(UID_B, "b", callerSource, { location: { file: "src/b.ts" }, tests: [] });
    caller.versions[0]!.deps = { [UID]: gitBlobHash(FN_A) };
    await write(root, "src/b.ts", `${callerSource}\n`);
    await writeUnitFile(root, caller);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "caller");

    const iface = "export function a(n: number) {\n  return n;\n}";
    await write(root, "src/a.ts", `${iface}\n`);
    await write(root, "src/a.test.ts", "// updated\n");
    await writeUnitFile(root, appendVersion(unitFor(UID, "a", FN_A), iface, { change: "interface" }));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["warning:callers-not-updated"]);
  });

  it("warns when an interface change leaves docs written against an earlier version (ADR 0035)", async () => {
    const iface = "export function a(n: number) {\n  return n;\n}";
    const changed = async (docs: Partial<Pick<Unit, "docs" | "docsAgainst">>, extra: Array<Partial<Unit["versions"][number]>> = []) => {
      const root = await makeGitRepo(UID);
      await write(root, "src/a.ts", `${iface}\n`);
      await write(root, "src/a.test.ts", "// updated\n");
      const unit = appendVersion(unitFor(UID, "a", FN_A, docs), iface, { change: "interface" });
      for (const version of extra) appendVersion(unit, iface, version);
      await writeUnitFile(root, unit);
      return checkChange(root, "HEAD", SCOPE);
    };
    // Docs with no docsAgainst are as old as the unit, so an interface change may have left them behind.
    const report = await changed({ docs: "Returns one." });
    expect(kinds(report)).toEqual(["warning:stale-docs"]);
    expect(report.findings[0]!.message).toBe(
      "a: interface changed but its docs were written against an earlier version; rewrite them with poetics_set_docs (by hand: the doc comment and the unit's docs, to the same text), or leave it if they still hold",
    );
    expect(kinds(await changed({ docs: "Returns one.", docsAgainst: gitBlobHash(FN_A) }))).toEqual(["warning:stale-docs"]);
    // Docs set against the new version, or no docs at all, need nothing.
    expect(kinds(await changed({ docs: "Returns n.", docsAgainst: gitBlobHash(iface) }))).toEqual([]);
    expect(kinds(await changed({}))).toEqual([]);
  });

  it("compares a branch with where it forked from", async () => {
    const root = await makeGitRepo(UID);
    runGit(root, "checkout", "-q", "-b", "feature");
    await write(root, "src/a.ts", `${FN_A2}\n`);
    runGit(root, "commit", "-q", "-am", "change without version");
    const report = await checkChange(root, "main", SCOPE);
    expect(report.base).toBe(runGit(root, "rev-parse", "main").trim());
    expect(kinds(report)).toEqual(["error:stale"]);
  });

  it("warns on a TODO the change adds with no reference, not on a referenced one or one already there (ADR 0012)", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/a.ts", `// TODO: tidy\n// TODO(#2): linked\n${FN_A}\n`);
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(report.findings).toEqual([
      { severity: "warning", kind: "unreferenced-todo", file: "src/a.ts", message: "line 1: TODO with no reference; write TODO(#123) for a tracker item or TODO(note:<id>) for a note" },
    ]);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "todo");
    await write(root, "src/a.ts", `// TODO: tidy\n${FN_A}\n`);
    expect((await checkChange(root, "HEAD", SCOPE)).findings).toEqual([]);
  });

  it("warns on an active assumption the change records with no check (ADR 0012)", async () => {
    const root = await makeGitRepo(UID);
    const note = { id: UID_B, kind: "assumption", area: "store", title: "Totals fit", statement: "Totals fit a number.", consequence: "Precision is lost.", anchors: { paths: ["src/a.ts"] }, status: "active", actor: { kind: "human" } };
    await write(root, `.poetics/notes/${UID_B}.json`, JSON.stringify(note));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["warning:unchecked-assumption"]);
    await write(root, `.poetics/notes/${UID_B}.json`, JSON.stringify({ ...note, check: { kind: "command", ref: "pnpm test" } }));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual([]);
  });

  it("warns when several units share one rationale", async () => {
    const root = await makeGitRepo(UID);
    for (const [uid, name] of [["01JB8K0000000000000000000C", "c"], ["01JB8K0000000000000000000D", "d"], ["01JB8K0000000000000000000E", "e"]] as const) {
      const source = `export function ${name}() {}`;
      await write(root, `src/${name}.ts`, `${source}\n`);
      const unit = unitFor(uid, name, source, { location: { file: `src/${name}.ts` } });
      unit.versions[0]!.rationale = "Misc changes";
      await writeUnitFile(root, unit);
    }
    const report = await checkChange(root, "HEAD", SCOPE);
    expect(kinds(report)).toEqual(Array(3).fill("warning:repeated-rationale"));
    expect(report.findings[0]!.message).toBe("c: the same rationale is used for 3 units; say what changed for this one in its version's rationale (poetics_record_rationale)");
  });

  describe("rehash versions", () => {
    const rehashOf = (unit: Unit, code: string, rationale = "Rehashed by the indexer.") => {
      const [decl] = declarationsIn("src/a.ts", code);
      unit.versions.push({
        contentHash: decl!.contentHash,
        parent: unit.versions.at(-1)!.contentHash,
        change: "rehash",
        actor: { kind: "human" },
        rationale,
        links: [{ kind: "decision", ref: "docs/decisions/0014-rehash-versions.md" }],
      });
      return unit;
    };

    it("accepts a rehash of unchanged code, and many sharing one rationale", async () => {
      const root = await makeGitRepo(UID);
      await write(root, "src/b.ts", "export function b() {}\nexport function c() {}\nexport function d() {}\n");
      const others = ["b", "c", "d"].map((name, i) => unitFor(`01JB8K000000000000000000${i}C`, name, `export function ${name}() {}`, { location: { file: "src/b.ts" } }));
      for (const unit of others) await writeUnitFile(root, unit);
      runGit(root, "add", "-A");
      runGit(root, "commit", "-q", "-m", "more");
      await writeUnitFile(root, rehashOf(unitFor(UID, "a", FN_A), FN_A));
      for (const unit of others) {
        const code = `export function ${unit.name}() {}`;
        const [decl] = declarationsIn("src/b.ts", code);
        unit.versions.push({ contentHash: decl!.contentHash, parent: unit.versions[0]!.contentHash, change: "rehash", actor: { kind: "human" }, rationale: "Rehashed by the indexer.", links: ["ADR 0014"] });
        await writeUnitFile(root, unit);
      }
      expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual([]);
    });

    it("rejects a rehash that hides a code change", async () => {
      const root = await makeGitRepo(UID);
      await write(root, "src/a.ts", `${FN_A2}\n`);
      await writeUnitFile(root, rehashOf(unitFor(UID, "a", FN_A), FN_A2));
      const report = await checkChange(root, "HEAD", SCOPE);
      expect(kinds(report)).toEqual(["error:changed-rehash"]);
      expect(report.findings[0]!.message).toMatch(/the code changed since git:/);
    });

    it("rejects a rehash whose hash is not the code's", async () => {
      const root = await makeGitRepo(UID);
      await writeUnitFile(root, rehashOf(unitFor(UID, "a", FN_A), FN_A2));
      expect((await checkChange(root, "HEAD", SCOPE)).findings).toMatchObject([{ kind: "changed-rehash", message: expect.stringMatching(/is not the code's/) }]);
    });

    it("accepts a rehash of unchanged b3: code after a rule change, but not of changed code (ADR 0024)", async () => {
      const root = await makeGitRepo(UID);
      const [decl] = declarationsIn("src/a.ts", FN_A);
      const indexed = unitFor(UID, "a", FN_A);
      indexed.versions = [{ contentHash: decl!.contentHash, interfaceHash: `b3:${"1".repeat(64)}`, parent: null, change: "created", actor: { kind: "human" }, rationale: "Made." }];
      await writeUnitFile(root, indexed);
      runGit(root, "add", "-A");
      runGit(root, "commit", "-q", "-m", "indexed");
      const rulesRehash = (unit: Unit): Unit => {
        const latest = unit.versions.at(-1)!;
        unit.versions.push({ ...latest, interfaceHash: `b3:${"2".repeat(64)}`, parent: latest.contentHash, change: "rehash", rationale: "Rules changed.", links: ["ADR 0024"] });
        return unit;
      };
      await writeUnitFile(root, rulesRehash(structuredClone(indexed)));
      expect((await checkChange(root, "HEAD", SCOPE)).findings).toEqual([]);

      await write(root, "src/a.ts", `${FN_A2}\n`);
      const changed = await checkChange(root, "HEAD", SCOPE);
      expect(kinds(changed)).toEqual(["error:stale", "error:changed-rehash"]);
      expect(changed.findings[1]!.message).toMatch(/the code changed since b3:/);
    });
  });

  it("sees an unrecorded memo component when the scope lists react", async () => {
    const root = await makeGitRepo(UID);
    await write(root, "src/Tag.tsx", 'import { memo } from "react";\nexport const Tag = memo(function Tag() {\n  return <b />;\n});\n');
    const react = { include: ["src/**/*.{ts,tsx}"], exclude: ["**/*.test.ts"], adapters: ["react"] };
    expect((await checkChange(root, "HEAD", react)).findings).toMatchObject([{ kind: "untracked", message: expect.stringMatching(/^Tag has no unit/) }]);
    expect((await checkChange(root, "HEAD", { ...react, adapters: [] })).findings).toEqual([]);
  });

  it("rejects an edit to recorded prehistory, and accepts one that reaches further back", async () => {
    const root = await makeGitRepo(UID);
    const step = (hashChar: string, parent: string | null, change: "created" | "behaviour") => ({
      contentHash: `b3:${hashChar.repeat(64)}` as const,
      parent: parent as never,
      change,
      commit: "a".repeat(40),
      actor: { kind: "human" } as const,
      rationale: "From git.",
      inferred: { by: "poetics-backfill", confidence: "medium" as const, sources: ["commit" as const], drafted: false, reviewed: false },
    });
    await writeUnitFile(root, unitFor(UID, "a", FN_A, { prehistory: [step("7", null, "created")] }));
    runGit(root, "commit", "-q", "-am", "Prehistory");
    await writeUnitFile(root, unitFor(UID, "a", FN_A, { prehistory: [{ ...step("7", null, "created"), rationale: "Rewritten." }] }));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).toEqual(["error:rewritten-history"]);
    // Reaching further back: the old first entry gains a predecessor, and nothing else about it changes.
    await writeUnitFile(root, unitFor(UID, "a", FN_A, { prehistory: [step("6", null, "created"), step("7", `b3:${"6".repeat(64)}`, "behaviour")] }));
    expect(kinds(await checkChange(root, "HEAD", SCOPE))).not.toContain("error:rewritten-history");
  });
});
