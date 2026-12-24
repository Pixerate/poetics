import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMOVED_CONTENT_HASH } from "@poetics/core";
import type { Hash, Version } from "@poetics/core";
import { checkStore } from "./check.ts";
import { storePaths } from "./paths.ts";
import { createValidator, loadSchemaSet } from "./schemas.ts";
import { EVIDENCE_ID, NOTE_ID, REPO_SCHEMAS, UID_A, UID_B, UID_C, defaultConfig, hash, makeEvidence, makeNote, makeOpenItem, makeRepo, makeUnit, writeEvidence, writeNote, writeUnit } from "./test-helpers.ts";

const validator = createValidator(await loadSchemaSet(REPO_SCHEMAS));
const check = async (root: string) => checkStore(storePaths(root), validator);
const removedVersion = (parent: Hash): Version => ({
  contentHash: REMOVED_CONTENT_HASH,
  provisional: true,
  parent,
  change: "removed",
  actor: { kind: "human" },
  rationale: "Folded into formatRange.",
});
const messages = (result: Awaited<ReturnType<typeof check>>) => result.problems.map((p) => p.message);
const inferredVersion = (hash: Hash, parent: Hash | null, change: Version["change"]): Version => ({
  contentHash: hash,
  parent,
  change,
  commit: "a".repeat(40),
  actor: { kind: "human" },
  rationale: "From git.",
  inferred: { by: "poetics-backfill", confidence: "medium", sources: ["commit"], drafted: false, reviewed: false },
});


describe("checkStore", () => {
  it("passes a consistent store", async () => {
    const root = await makeRepo([makeUnit(UID_A), makeUnit(UID_B, { versions: [{ ...makeUnit(UID_B).versions[0]!, deps: { [UID_A]: hash("1") } }] })]);
    expect(await check(root)).toEqual({ units: 2, notes: 0, evidence: 0, problems: [] });
  });

  it("reports a missing config", async () => {
    const root = await makeRepo([]);
    await rm(join(root, ".poetics", "config.json"));
    expect(messages(await check(root))).toContain("missing");
  });

  it("reports invalid JSON and schema errors per file", async () => {
    const root = await makeRepo([]);
    await writeFile(join(root, ".poetics", "units", `${UID_A}.json`), "{ nope");
    await writeUnit(root, { ...makeUnit(UID_B), kind: "widget" } as never);
    const result = await check(root);
    expect(result.problems.map((p) => p.file)).toEqual([`.poetics/units/${UID_A}.json`, `.poetics/units/${UID_B}.json`]);
    expect(messages(result)[0]).toMatch(/invalid JSON/);
  });

  it("requires the filename to match the uid", async () => {
    const root = await makeRepo([]);
    await writeUnit(root, makeUnit(UID_A), join(".poetics", "units", `${UID_B}.json`));
    expect(messages(await check(root))).toContain(`filename does not match uid ${UID_A}`);
  });

  it("checks the version chain", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push(
      { ...unit.versions[0]!, contentHash: hash("2"), parent: hash("9"), change: "behaviour" },
      { ...unit.versions[0]!, contentHash: hash("2"), parent: hash("2"), change: "created" },
    );
    const result = messages(await check(await makeRepo([unit])));
    expect(result).toContain(`versions[1].parent should be ${hash("1")}`);
    expect(result).toContain(`versions[2] repeats contentHash ${hash("2")}`);
    expect(result).toContain('versions[2].change cannot be "created"');
  });

  it("accepts a revert to earlier code, but not a version that repeats the one before it (ADR 0032)", async () => {
    const b3 = (n: string) => hash(n, "b3");
    const v = (n: string, parent: Hash | null, change: Version["change"]): Version => ({ contentHash: b3(n), interfaceHash: b3("a"), parent, change, actor: { kind: "human" }, rationale: "Edited." });
    const reverted = makeUnit(UID_A, { versions: [v("1", null, "created"), v("2", b3("1"), "behaviour"), v("1", b3("2"), "behaviour")] });
    expect(messages(await check(await makeRepo([reverted])))).toEqual([]);

    const stutter = makeUnit(UID_B, { versions: [v("1", null, "created"), v("2", b3("1"), "behaviour"), v("2", b3("2"), "behaviour")] });
    expect(messages(await check(await makeRepo([stutter])))).toEqual([`versions[2] repeats contentHash ${b3("2")}`]);
  });

  it("accepts a revert in reconstructed prehistory", async () => {
    const unit = makeUnit(UID_A, {
      prehistory: [inferredVersion(hash("7", "b3"), null, "created"), inferredVersion(hash("8", "b3"), hash("7", "b3"), "behaviour"), inferredVersion(hash("7", "b3"), hash("8", "b3"), "behaviour")],
    });
    expect(messages(await check(await makeRepo([unit])))).toEqual([]);
    unit.prehistory!.push(inferredVersion(hash("7", "b3"), hash("7", "b3"), "behaviour"));
    expect(messages(await check(await makeRepo([unit])))).toEqual([`prehistory[3] repeats contentHash ${hash("7", "b3")}`]);
  });

  it("keeps a note confirmed when the code is reverted to what it observed", async () => {
    const b3 = (n: string) => hash(n, "b3");
    const v = (n: string, parent: Hash | null, change: Version["change"]): Version => ({ contentHash: b3(n), interfaceHash: b3("a"), parent, change, actor: { kind: "human" }, rationale: "Edited." });
    const unit = makeUnit(UID_A, { versions: [v("1", null, "created"), v("2", b3("1"), "behaviour"), v("1", b3("2"), "behaviour")] });
    const root = await makeRepo([unit]);
    await writeNote(root, makeNote({ anchors: { units: [{ uid: UID_A, observedAt: b3("1") }] } }));
    expect(messages(await check(root))).toEqual([]);
  });

  it("only allows removed as the last version", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push(removedVersion(hash("1")), { ...unit.versions[0]!, contentHash: hash("2"), parent: REMOVED_CONTENT_HASH, change: "behaviour" });
    expect(messages(await check(await makeRepo([unit])))).toContain(
      'versions[1] is "removed" but versions follow it; a removed unit gets no more versions',
    );
  });

  it("does not require a removed unit's file or tests to exist", async () => {
    const unit = makeUnit(UID_A, { location: { file: "src/gone.ts" }, tests: [{ file: "src/gone.test.ts", via: "static" }] });
    unit.versions.push(removedVersion(hash("1")));
    expect(await check(await makeRepo([unit]))).toEqual({ units: 1, notes: 0, evidence: 0, problems: [] });
  });

  it("exempts the removed sentinel from the provisional-hash policy", async () => {
    const unit = makeUnit(UID_A);
    const { provisional: _, ...seed } = unit.versions[0]!;
    unit.versions[0] = { ...seed, contentHash: hash("1", "b3") };
    unit.versions.push(removedVersion(hash("1", "b3")));
    const root = await makeRepo([unit], { ...defaultConfig(), policy: { allowProvisionalHashes: false } });
    expect(messages(await check(root))).toEqual([]);
  });

  it("warns when a live unit still depends on a removed one", async () => {
    const gone = makeUnit(UID_A, { name: "formatRange" });
    gone.versions.push(removedVersion(hash("1")));
    const caller = makeUnit(UID_B, { versions: [{ ...makeUnit(UID_B).versions[0]!, deps: { [UID_A]: hash("1") } }] });
    const result = await check(await makeRepo([gone, caller]));
    expect(result.problems).toEqual([
      { severity: "warning", file: `.poetics/units/${UID_B}.json`, message: `depends on formatRange (${UID_A}), which has been removed; stop using it, or record a version that says why it stays` },
    ]);
  });

  it("ties the provisional flag to git: hashes", async () => {
    const unit = makeUnit(UID_A);
    unit.versions[0] = { ...unit.versions[0]!, provisional: false };
    const other = makeUnit(UID_B);
    other.versions[0] = { ...other.versions[0]!, contentHash: hash("a", "b3") };
    const result = messages(await check(await makeRepo([unit, other])));
    expect(result).toContain("versions[0] has git: hashes but is not marked provisional");
    expect(result).toContain("versions[0] is marked provisional but has no git: hashes");
  });

  it("enforces the provisional-hash policy", async () => {
    const root = await makeRepo([makeUnit(UID_A)], { ...defaultConfig(), policy: { allowProvisionalHashes: false } });
    expect(messages(await check(root))).toContain("versions[0] is provisional but policy forbids it");
  });

  it("keeps provisional history under the policy once the latest version is rehashed", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push({ contentHash: hash("1", "b3"), parent: hash("1"), change: "rehash", actor: { kind: "human" }, rationale: "Rehashed by the indexer." });
    const root = await makeRepo([unit], { ...defaultConfig(), policy: { allowProvisionalHashes: false } });
    expect(messages(await check(root))).toEqual([]);
  });

  it("keeps a note confirmed through a rehash, but not through a code change", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push({ contentHash: hash("1", "b3"), parent: hash("1"), change: "rehash", actor: { kind: "human" }, rationale: "Rehashed." });
    const note = makeNote({ anchors: { units: [{ uid: UID_A, observedAt: hash("1") }] } });
    const root = await makeRepo([unit]);
    await writeNote(root, note);
    expect(messages(await check(root))).toEqual([]);

    unit.versions.push({ contentHash: hash("2", "b3"), parent: hash("1", "b3"), change: "behaviour", actor: { kind: "human" }, rationale: "Changed." });
    await writeUnit(root, unit);
    expect(messages(await check(root))).toEqual(["fnA has changed since this note was confirmed; re-check it and update observedAt"]);
  });

  it("only allows a rehash with b3: hashes, straight after a git: version", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push(
      { contentHash: hash("1", "b3"), parent: hash("1"), change: "rehash", actor: { kind: "human" }, rationale: "Rehashed." },
      { contentHash: hash("2", "b3"), parent: hash("1", "b3"), change: "rehash", actor: { kind: "human" }, rationale: "Rehashed again." },
    );
    const other = makeUnit(UID_B);
    other.versions.push({ contentHash: hash("2"), provisional: true, parent: hash("1"), change: "rehash", actor: { kind: "human" }, rationale: "Not a rehash." });
    const result = messages(await check(await makeRepo([unit, other])));
    expect(result).toContain("versions[2] is a rehash but the version before it already has a b3: hash");
    expect(result).toContain("versions[1] is a rehash but its hashes are not all b3:");
  });

  it("allows a rehash of the same b3: code only when it changes the interface hash (ADR 0024)", async () => {
    const b3 = (n: string) => hash(n, "b3");
    const base = (): Version[] => [{ contentHash: b3("1"), interfaceHash: b3("a"), parent: null, change: "created", actor: { kind: "human" }, rationale: "Made." }];
    const good = makeUnit(UID_A, {
      versions: [...base(), { contentHash: b3("1"), interfaceHash: b3("b"), parent: b3("1"), change: "rehash", actor: { kind: "human" }, rationale: "Rules changed." }],
    });
    expect(messages(await check(await makeRepo([good])))).toEqual([]);

    const same = makeUnit(UID_B, {
      versions: [...base(), { contentHash: b3("1"), interfaceHash: b3("a"), parent: b3("1"), change: "rehash", actor: { kind: "human" }, rationale: "Nothing changed." }],
    });
    const repeat = makeUnit(UID_C, {
      versions: [...base(), { contentHash: b3("1"), interfaceHash: b3("b"), parent: b3("1"), change: "behaviour", actor: { kind: "human" }, rationale: "Not a rehash." }],
    });
    const result = messages(await check(await makeRepo([same, repeat])));
    expect(result).toContain("versions[1] is a rehash of the same contentHash but does not change the interfaceHash");
    expect(result).toContain(`versions[1] repeats contentHash ${b3("1")}`);
  });

  it("checks references to files and units", async () => {
    const unit = makeUnit(UID_A, {
      owner: UID_B,
      location: { file: "src/missing.ts" },
      tests: [{ file: "src/missing.test.ts", via: "explicit" }],
      lineage: [{ kind: "merge", uids: [UID_B] }],
      docs: "Docs.",
      docsAgainst: hash("9"),
    });
    unit.versions[0]!.deps = { [UID_B]: hash("1") };
    const result = await check(await makeRepo([unit]));
    expect(messages(result)).toEqual(
      expect.arrayContaining([
        "location.file src/missing.ts does not exist",
        `owner ${UID_B} is not a known unit`,
        `dependency ${UID_B} is not a known unit`,
        `lineage refers to unknown unit ${UID_B}`,
        "linked test src/missing.test.ts does not exist",
        `docsAgainst ${hash("9")} is not the contentHash of any of its versions`,
      ]),
    );
    expect(result.problems.find((p) => p.message.startsWith("lineage"))?.severity).toBe("warning");
  });

  it("validates poetics.lock and its pins", async () => {
    const root = await makeRepo([makeUnit(UID_A)]);
    await writeFile(
      join(root, ".poetics", "poetics.lock"),
      JSON.stringify({ version: 1, pins: { [UID_B]: { name: "Gone", closureHash: hash("a", "b3") } } }),
    );
    expect(messages(await check(root))).toContain(`pin for unknown unit ${UID_B}`);
  });

  it("reports duplicate uids across shard folders", async () => {
    const root = await makeRepo([makeUnit(UID_A)]);
    await writeUnit(root, makeUnit(UID_A), join(".poetics", "units", "01", `${UID_A}.json`));
    expect(messages(await check(root)).some((m) => m.startsWith("duplicate uid"))).toBe(true);
  });
});

describe("checkStore notes", () => {
  it("counts valid notes", async () => {
    const root = await makeRepo([makeUnit(UID_A)]);
    await writeNote(root, makeNote({ anchors: { units: [{ uid: UID_A, observedAt: hash("1") }], paths: ["src/lib.ts"] } }));
    expect(await check(root)).toEqual({ units: 1, notes: 1, evidence: 0, problems: [] });
  });

  it("reports schema errors and filename mismatches", async () => {
    const root = await makeRepo([]);
    await writeNote(root, { ...makeNote(), status: "resolved" } as never);
    await writeNote(root, makeNote({ id: UID_B }), join(".poetics", "notes", `${UID_A}.json`));
    const result = messages(await check(root));
    expect(result.some((m) => m.includes("resolvedBy"))).toBe(true);
    expect(result).toContain(`filename does not match id ${UID_B}`);
  });

  it("checks anchors, check files and supersession", async () => {
    const root = await makeRepo([]);
    await writeNote(
      root,
      makeNote({
        status: "superseded",
        supersededBy: UID_B,
        anchors: { units: [{ uid: UID_A }], paths: ["src/gone.ts"] },
        check: { kind: "test", ref: "src/gone.test.ts" },
      }),
    );
    expect(messages(await check(root))).toEqual([
      `anchored unit ${UID_A} is not a known unit`,
      "anchored path src/gone.ts does not exist",
      "check file src/gone.test.ts does not exist",
      `supersededBy ${UID_B} is not a known note`,
    ]);
  });

  it("warns when an anchored unit has changed since the note was confirmed", async () => {
    const unit = makeUnit(UID_A, { name: "formatPrice" });
    unit.versions.push({ ...unit.versions[0]!, contentHash: hash("2"), parent: hash("1"), change: "behaviour" });
    const root = await makeRepo([unit]);
    await writeNote(root, makeNote({ anchors: { units: [{ uid: UID_A, observedAt: hash("1") }] } }));
    const result = await check(root);
    expect(result.problems).toEqual([
      {
        severity: "warning",
        file: `.poetics/notes/${NOTE_ID}.json`,
        message: "formatPrice has changed since this note was confirmed; re-check it and update observedAt",
      },
    ]);
  });

  it("refuses an assumption, consideration or planned work anchored to nothing (ADR 0012)", async () => {
    const root = await makeRepo([]);
    await writeNote(root, makeOpenItem({ kind: "planned", anchors: { paths: [] } }));
    expect(messages(await check(root))).toEqual(["a planned note needs at least one anchor; one about nothing in the code belongs in an issue"]);
    await writeNote(root, makeOpenItem({ kind: "planned", anchors: { commands: ["pnpm gate"] } }));
    expect(messages(await check(root))).toEqual([]);
  });

  it("does not ask problem notes for an anchor", async () => {
    const root = await makeRepo([]);
    await writeNote(root, makeNote());
    expect(messages(await check(root))).toEqual([]);
  });

  it("does not ask for re-checks on resolved notes", async () => {
    const unit = makeUnit(UID_A);
    unit.versions.push({ ...unit.versions[0]!, contentHash: hash("2"), parent: hash("1"), change: "behaviour" });
    const root = await makeRepo([unit]);
    await writeNote(
      root,
      makeNote({ status: "resolved", resolvedBy: { kind: "commit", ref: "abc1234" }, anchors: { units: [{ uid: UID_A, observedAt: hash("1") }] } }),
    );
    expect((await check(root)).problems).toEqual([]);
  });

  it("accepts reconstructed prehistory, and checks it is a created-first chain of inferred, committed changes", async () => {
    const good = makeUnit(UID_A, { prehistory: [inferredVersion(hash("7", "b3"), null, "created"), inferredVersion(hash("8", "b3"), hash("7", "b3"), "behaviour")] });
    expect(messages(await check(await makeRepo([good])))).toEqual([]);

    const { inferred: _, ...recorded } = inferredVersion(hash("8", "b3"), hash("9", "b3"), "created");
    const bad = makeUnit(UID_B, { prehistory: [inferredVersion(hash("7", "b3"), null, "behaviour"), recorded] });
    // A well-formed removal, so the schema passes and the prehistory rule is what refuses it.
    const removal = { ...inferredVersion(REMOVED_CONTENT_HASH, hash("7", "b3"), "removed"), provisional: true };
    const removed = makeUnit(UID_C, { prehistory: [inferredVersion(hash("7", "b3"), null, "created"), removal] });
    expect(messages(await check(await makeRepo([bad, removed])))).toEqual([
      'prehistory[0].change must be "created"',
      `prehistory[1].parent should be ${hash("7", "b3")}`,
      'prehistory[1].change cannot be "created"',
      "prehistory[1] has no inferred record; prehistory is always reconstructed",
      'prehistory[1] cannot be "removed"; prehistory only reconstructs changes to code',
    ]);
  });
});

describe("checkStore evidence (ADR 0040)", () => {
  const at = (uid: string, char: string) => {
    const unit = makeUnit(uid);
    return { ...unit, versions: [{ ...unit.versions[0]!, contentHash: hash(char, "b3"), provisional: false }] };
  };
  const ran = (char: string) => ({ contentHash: hash(char, "b3"), closureHash: hash("c", "b3") });
  const file = `.poetics/evidence/${EVIDENCE_ID}.json`;
  const stale = "stale: every unit it covers has changed since, or is not in the store; delete it with poetics evidence prune --write, or run the tests again";

  it("counts evidence that matches the code, failures included", async () => {
    const root = await makeRepo([at(UID_A, "1")]);
    await writeEvidence(root, makeEvidence({ testFiles: [{ file: "src/lib.test.ts", hash: hash("b", "b3"), tests: [{ name: "works", outcome: "failed" }] }] }));
    expect(await check(root)).toEqual({ units: 1, notes: 0, evidence: 1, problems: [] });
  });

  it("warns, never errors, once no unit it covers is as it ran", async () => {
    const root = await makeRepo([at(UID_A, "2"), at(UID_B, "1")]);
    await writeEvidence(root, makeEvidence());
    expect((await check(root)).problems).toEqual([{ severity: "warning", file, message: stale }]);

    // Still says something about B, so it is worth keeping.
    await writeEvidence(root, makeEvidence({ units: { [UID_A]: ran("1"), [UID_B]: ran("1") } }));
    expect((await check(root)).problems).toEqual([]);
  });

  it("calls evidence for unknown or removed units stale", async () => {
    const removed = at(UID_A, "1");
    const root = await makeRepo([{ ...removed, versions: [...removed.versions, removedVersion(hash("1", "b3"))] }]);
    await writeEvidence(root, makeEvidence({ units: { [UID_A]: ran("1"), [UID_C]: ran("1") } }));
    expect((await check(root)).problems).toEqual([{ severity: "warning", file, message: stale }]);
  });

  it("reports invalid files, ids that do not match and repeated test files", async () => {
    const root = await makeRepo([at(UID_A, "1")]);
    await writeEvidence(root, { ...makeEvidence(), runner: undefined } as never);
    expect(messages(await check(root))).toEqual(["/ must have required property 'runner'"]);

    await writeFile(join(root, file), "{ nope");
    expect(messages(await check(root))[0]).toMatch(/invalid JSON/);

    await writeEvidence(root, makeEvidence());
    await writeEvidence(root, makeEvidence(), join(".poetics", "evidence", `${UID_B}.json`));
    expect((await check(root)).problems.map((p) => [p.severity, p.message])).toEqual([
      ["error", `filename does not match id ${EVIDENCE_ID}`],
      ["error", `duplicate evidence id, also in ${file}`],
    ]);
    await rm(join(root, ".poetics", "evidence", `${UID_B}.json`));

    const [testFile] = makeEvidence().testFiles;
    await writeEvidence(root, makeEvidence({ testFiles: [testFile!, testFile!] }));
    expect(messages(await check(root))).toEqual(["lists test file src/lib.test.ts more than once"]);
  });
});
