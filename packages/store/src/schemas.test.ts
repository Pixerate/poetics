import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMOVED_CONTENT_HASH, adapterResponseProblems } from "@poetics/core";
import { SCHEMA_FILES, bundledSchemaDir, createValidator, loadBundledSchemaSet, loadSchemaSet } from "./schemas.ts";
import { REPO_SCHEMAS, UID_A, defaultConfig, hash, makeEvidence, makeNote, makeOpenItem, makeUnit } from "./test-helpers.ts";

const validator = createValidator(await loadSchemaSet(REPO_SCHEMAS));

describe("unit schema", () => {
  it("accepts a minimal hand-written unit", () => {
    expect(validator.unit(makeUnit(UID_A))).toEqual({ valid: true, errors: [] });
  });

  it("accepts the plan's example shape", () => {
    const unit = makeUnit(UID_A, {
      kind: "component",
      framework: "svelte",
      lineage: [{ kind: "move", from: "src/components/PriceTag.svelte", commit: "9e8d7c6" }],
      docs: "Displays a price.",
      tests: [{ file: "src/lib/PriceTag.test.ts", name: "shows sale price", via: "coverage" }],
    });
    unit.versions.push({
      contentHash: hash("2", "b3"),
      interfaceHash: hash("3", "b3"),
      closureHash: hash("4", "b3"),
      parent: hash("1"),
      change: "behaviour",
      commit: "a1b2c3d",
      actor: { kind: "agent", tool: "claude-code", model: "m", session: "ses_8f", reviewed: false },
      rationale: "Show strikethrough price during sales",
      links: ["https://tracker.example/SHOP-412", { kind: "github-issue", ref: "#12" }],
      deps: { "01JB7Z00000000000000000000": hash("5", "b3") },
    });
    expect(validator.unit(unit).errors).toEqual([]);
  });

  it("rejects unknown fields, bad uids and bad hashes", () => {
    const bad = { ...makeUnit("not-a-ulid"), extra: true } as Record<string, unknown>;
    (bad["versions"] as Array<Record<string, unknown>>)[0]!["contentHash"] = "sha1:abc";
    const result = validator.unit(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.join("\n")).toMatch(/uid/);
    expect(result.errors.join("\n")).toMatch(/contentHash/);
    expect(result.errors.join("\n")).toMatch(/additional properties/);
  });

  it("accepts a removed version only with the empty-blob hash and no other hashes", () => {
    const removed = () => {
      const unit = makeUnit(UID_A);
      unit.versions.push({
        contentHash: REMOVED_CONTENT_HASH,
        provisional: true,
        parent: hash("1"),
        change: "removed",
        actor: { kind: "human" },
        rationale: "Folded into formatRange.",
      });
      return unit;
    };
    expect(validator.unit(removed()).errors).toEqual([]);

    const wrongHash = removed();
    wrongHash.versions[1]!.contentHash = hash("2");
    expect(validator.unit(wrongHash).valid).toBe(false);

    const withInterface = removed();
    withInterface.versions[1]!.interfaceHash = hash("3");
    expect(validator.unit(withInterface).valid).toBe(false);

    const notProvisional = removed();
    delete notProvisional.versions[1]!.provisional;
    expect(validator.unit(notProvisional).valid).toBe(false);
  });

  it("accepts how an inferred lineage entry was found, and a score only with it (ADR 0029)", () => {
    const entry = (extra: Record<string, unknown>) => makeUnit(UID_A, { lineage: [{ kind: "rename", from: "old", ...extra }] as never });
    expect(validator.unit(entry({ via: "lone", score: 0.43 })).errors).toEqual([]);
    expect(validator.unit(entry({ via: "similarity" })).errors).toEqual([]);
    expect(validator.unit(entry({ score: 0.43 })).valid).toBe(false);
    expect(validator.unit(entry({ via: "guess", score: 0.43 })).valid).toBe(false);
    expect(validator.unit(entry({ via: "lone", score: 1.5 })).valid).toBe(false);
  });

  it("requires agents to carry a reviewed flag", () => {
    const unit = makeUnit(UID_A);
    unit.versions[0]!.actor = { kind: "agent", tool: "claude-code" } as never;
    expect(validator.unit(unit).valid).toBe(false);
  });
});

describe("config and lock schemas", () => {
  it("accepts the default config", () => {
    expect(validator.config(defaultConfig()).valid).toBe(true);
  });

  it("accepts an adapter's own test command, and not an empty one", () => {
    const config = (command: string[]) => ({ version: 1, adapters: [{ name: "swift", command: ["poetics-swift"], include: ["**/*.swift"], test: { command } }], include: ["Sources/**"] });
    expect(validator.config(config(["swift", "test"])).valid).toBe(true);
    expect(validator.config(config([])).valid).toBe(false);
  });

  it("rejects a config with no adapters", () => {
    expect(validator.config({ version: 1, adapters: [], include: ["src"] }).valid).toBe(false);
  });

  it("accepts a lock with pins keyed by uid", () => {
    expect(validator.lock({ version: 1, pins: { [UID_A]: { name: "PriceTag", closureHash: hash("a", "b3") } } }).valid).toBe(true);
    expect(validator.lock({ version: 1, pins: { nope: { name: "X", closureHash: hash("a", "b3") } } }).valid).toBe(false);
  });
});

describe("note schema", () => {
  it("accepts a minimal note and a fully anchored one", () => {
    expect(validator.note(makeNote()).errors).toEqual([]);
    const full = makeNote({
      kind: "workaround",
      anchors: {
        units: [{ uid: UID_A, observedAt: hash("1") }],
        paths: ["package.json"],
        dependencies: [{ name: "typescript", range: "^6" }],
        commands: ["pnpm ci"],
      },
      check: { kind: "test", ref: "scripts/scripts.test.ts", name: "x" },
      links: [{ kind: "decision", ref: "docs/decisions/0003-typescript-compiler-api.md" }],
      actor: { kind: "agent", tool: "claude-code", reviewed: false },
    });
    expect(validator.note(full).errors).toEqual([]);
  });

  it("requires resolvedBy on resolved notes and supersededBy on superseded ones", () => {
    expect(validator.note(makeNote({ status: "resolved" })).valid).toBe(false);
    expect(validator.note(makeNote({ status: "resolved", resolvedBy: { kind: "commit", ref: "abc1234" } })).valid).toBe(true);
    expect(validator.note(makeNote({ status: "superseded" })).valid).toBe(false);
  });

  it("rejects bad areas, kinds and anchor fields", () => {
    expect(validator.note(makeNote({ area: "Tooling" })).valid).toBe(false);
    expect(validator.note({ ...makeNote(), kind: "tip" }).valid).toBe(false);
    expect(validator.note(makeNote({ anchors: { units: [{ uid: "nope" }] } })).valid).toBe(false);
    expect(validator.note({ ...makeNote(), anchors: { files: [] } }).valid).toBe(false);
  });

  it("accepts assumptions, considerations and planned work with a statement (ADR 0012)", () => {
    expect(validator.note(makeOpenItem()).errors).toEqual([]);
    expect(validator.note(makeOpenItem({ kind: "consideration", trigger: "More than 10,000 units." })).errors).toEqual([]);
    expect(validator.note(makeOpenItem({ kind: "planned", links: [{ kind: "github-issue", ref: "#25" }] })).errors).toEqual([]);
  });

  it("asks each kind for its own fields and refuses the other shape's", () => {
    const { symptoms, cause, fix, ...problemless } = makeNote();
    expect(validator.note(problemless).valid).toBe(false);
    expect(validator.note({ ...makeNote(), statement: "Also this." }).valid).toBe(false);
    const { statement: _, ...statementless } = makeOpenItem();
    expect(validator.note(statementless).valid).toBe(false);
    expect(validator.note({ ...makeOpenItem(), symptoms, cause, fix }).valid).toBe(false);
    const { consequence, ...unconsequential } = makeOpenItem();
    expect(validator.note(unconsequential).valid).toBe(false);
    expect(validator.note({ ...makeOpenItem({ kind: "planned" }), consequence }).valid).toBe(false);
    expect(validator.note(makeOpenItem({ trigger: "Later." })).valid).toBe(false);
  });

  it("records whether a resolved assumption held, and only then", () => {
    const resolved = makeOpenItem({ status: "resolved", resolvedBy: { kind: "commit", ref: "abc1234" } });
    expect(validator.note(resolved).valid).toBe(false);
    expect(validator.note({ ...resolved, outcome: "refuted" }).errors).toEqual([]);
    expect(validator.note({ ...resolved, outcome: "maybe" }).valid).toBe(false);
    expect(validator.note(makeOpenItem({ outcome: "confirmed" })).valid).toBe(false);
  });
});

describe("config test settings", () => {
  it("takes a command of at least one part and globs to ignore, and nothing else", () => {
    const withTest = (test: object) => validator.config({ ...defaultConfig(), test }).valid;
    expect(withTest({ command: ["pnpm", "test"], ignore: ["**/*.md"] })).toBe(true);
    expect(withTest({ command: [] })).toBe(false);
    expect(withTest({ command: "pnpm test" })).toBe(false);
    expect(withTest({ runner: "vitest" })).toBe(false);
  });
});

describe("config policy", () => {
  it("accepts a recheck that always runs something, and paths to run in full (ADR 0043)", () => {
    const withRecheck = (recheck: object) => validator.config({ ...defaultConfig(), policy: { recheck } }).valid;
    expect([{}, { sample: 0.1 }, { sample: 1, always: ["src/auth/**"] }].map(withRecheck)).toEqual([true, true, true]);
    expect([{ sample: 0 }, { sample: 1.5 }, { always: "src" }, { never: [] }].map(withRecheck)).toEqual([false, false, false, false]);
  });

  it("accepts requireEvidence as a boolean only", () => {
    const withPolicy = (requireEvidence: unknown) => ({ ...defaultConfig(), policy: { requireEvidence } });
    expect(validator.config(withPolicy(true)).valid).toBe(true);
    expect(validator.config(withPolicy("yes")).valid).toBe(false);
  });

  it("accepts ratios between 0 and 1 and rejects others", () => {
    const withCoverage = (coverage: object) => ({ ...defaultConfig(), policy: { coverage } });
    expect(validator.config(withCoverage({ tracked: 1, tested: 0.75 })).valid).toBe(true);
    expect(validator.config(withCoverage({ tracked: 1.5 })).valid).toBe(false);
    expect(validator.config(withCoverage({ lines: 0.5 })).valid).toBe(false);
  });
});

describe("adapter protocol schemas", () => {
  const fixture = async (file: string) => JSON.parse(await readFile(join(REPO_SCHEMAS, "fixtures/adapter/swift-basic", file), "utf8")) as Record<string, unknown>;
  const B3 = `b3:${"a".repeat(64)}`;
  const unit = (extra: Record<string, unknown> = {}) => ({
    key: "a.swift#f()",
    name: "f()",
    kind: "function",
    framework: "none",
    startLine: 1,
    endLine: 2,
    contentHash: B3,
    interfaceHash: B3,
    fingerprint: [],
    signatureText: "func f()",
    edges: [],
    unresolved: [],
    ...extra,
  });
  const response = (files: unknown[]) => ({ protocol: 1, adapter: { name: "swift", version: "0.1.0", rules: 1 }, files });

  it("accepts the swift-basic fixture", async () => {
    expect(validator.adapterRequest(await fixture("request.json"))).toEqual({ valid: true, errors: [] });
    expect(validator.adapterResponse(await fixture("response.json"))).toEqual({ valid: true, errors: [] });
  });

  it("rejects request paths that are absolute, leave the root or use backslashes", () => {
    for (const path of ["/abs.swift", "../out.swift", "a/../../out.swift", "a\\b.swift", ""]) {
      expect(validator.adapterRequest({ protocol: 1, root: "/r", files: [{ path }] }).valid, path).toBe(false);
    }
    expect(validator.adapterRequest({ protocol: 1, root: "/r", files: [{ path: "a/..b/c.swift" }] }).valid).toBe(true);
  });

  it("rejects another protocol version", () => {
    expect(validator.adapterRequest({ protocol: 2, root: "/r", files: [] }).valid).toBe(false);
    expect([true, false].map((tests) => validator.adapterRequest({ protocol: 1, root: "/r", files: [], tests }).valid)).toEqual([true, false]);
    expect(validator.adapterResponse({ ...response([]), protocol: 2 }).valid).toBe(false);
  });

  it("needs exactly one of units and error for each file", () => {
    expect(validator.adapterResponse(response([{ path: "a.swift" }])).valid).toBe(false);
    expect(validator.adapterResponse(response([{ path: "a.swift", units: [], error: "x" }])).valid).toBe(false);
    expect(validator.adapterResponse(response([{ path: "a.swift", error: "x" }])).valid).toBe(true);
  });

  it("rejects git: hashes, keys without a file, unknown resolutions and unknown fields", () => {
    for (const bad of [
      unit({ contentHash: `git:${"a".repeat(40)}` }),
      unit({ key: "f()" }),
      unit({ edges: [{ to: "a.swift#g()", kind: "calls", resolution: "guessed" }] }),
      unit({ extra: true }),
    ]) {
      expect(validator.adapterResponse(response([{ path: "a.swift", units: [bad] }])).valid).toBe(false);
    }
  });

  it("takes kinds and frameworks from the unit schema, so a framework the store does not know is refused", () => {
    expect(validator.adapterResponse(response([{ path: "a.swift", units: [unit({ kind: "component", framework: "react" })] }])).valid).toBe(true);
    // swiftui joined the unit schema with the first consumed Swift output (ADR 0026).
    expect(validator.adapterResponse(response([{ path: "a.swift", units: [unit({ kind: "component", framework: "swiftui" })] }])).valid).toBe(true);
    expect(validator.adapterResponse(response([{ path: "a.swift", units: [unit({ framework: "uikit" })] }])).valid).toBe(false);
    expect(validator.unit({ ...unit(), framework: "uikit" }).valid).toBe(false);
  });

  it("accepts conforms-to edges (ADR 0026)", () => {
    expect(validator.adapterResponse(response([{ path: "a.swift", units: [unit({ edges: [{ to: "a.swift#P", kind: "conforms-to", resolution: "name" }] })] }])).valid).toBe(true);
  });
});

describe("adapterResponseProblems", () => {
  const B3 = `b3:${"a".repeat(64)}`;
  const unit = (extra: Record<string, unknown> = {}) => ({
    key: "a.swift#f()",
    name: "f()",
    kind: "function",
    framework: "none",
    startLine: 1,
    endLine: 2,
    contentHash: B3,
    interfaceHash: B3,
    fingerprint: [],
    signatureText: "func f()",
    edges: [],
    unresolved: [],
    ...extra,
  });
  const response = (files: unknown[], extra: Record<string, unknown> = {}) => ({ protocol: 1, adapter: { name: "swift", version: "0.1.0", rules: 1 }, files, ...extra });
  const withUnit = (extra: Record<string, unknown>) => response([{ path: "a.swift", units: [unit(extra)] }]);

  it("agrees with adapter-response.schema.json on every case", async () => {
    const fixture = JSON.parse(await readFile(join(REPO_SCHEMAS, "fixtures/adapter/swift-basic/response.json"), "utf8")) as unknown;
    const cases: Array<[string, unknown]> = [
      ["the fixture", fixture],
      ["a minimal response", response([])],
      ["an error entry", response([{ path: "a.swift", error: "unreadable" }])],
      ["a full unit", withUnit({ owner: "a.swift#T", docs: "d", runtimeHash: B3, edges: [{ to: "a.swift#g()", kind: "conforms-to", resolution: "name" }], unresolved: [{ kind: "calls", line: 3, name: "g", reason: "ambiguous" }] })],
      ["not an object", []],
      ["protocol 2", response([], { protocol: 2 })],
      ["an unknown top-level field", response([], { extra: 1 })],
      ["no adapter", { protocol: 1, files: [] }],
      ["an adapter name with capitals", response([], { adapter: { name: "Swift", version: "1", rules: 1 } })],
      ["rules of 0", response([], { adapter: { name: "swift", version: "1", rules: 0 } })],
      ["an empty version", response([], { adapter: { name: "swift", version: "", rules: 1 } })],
      ["files not an array", response({} as unknown as unknown[])],
      ["neither units nor error", response([{ path: "a.swift" }])],
      ["both units and error", response([{ path: "a.swift", units: [], error: "x" }])],
      ["an empty error", response([{ path: "a.swift", error: "" }])],
      ["an absolute path", response([{ path: "/a.swift", units: [] }])],
      ["a path leaving the root", response([{ path: "a/../../b.swift", units: [] }])],
      ["a backslash path", response([{ path: "a\\b.swift", units: [] }])],
      ["a path with dots in a name", response([{ path: "a/..b/c.swift", units: [] }])],
      ["a unit missing its key", withUnit({ key: undefined })],
      ["a key without a file", withUnit({ key: "f()" })],
      ["an unknown kind", withUnit({ kind: "struct" })],
      ["an unknown framework", withUnit({ framework: "uikit" })],
      ["swiftui", withUnit({ framework: "swiftui" })],
      ["line 0", withUnit({ startLine: 0 })],
      ["a fractional line", withUnit({ endLine: 1.5 })],
      ["a git: hash", withUnit({ contentHash: `git:${"a".repeat(40)}` })],
      ["an empty fingerprint entry", withUnit({ fingerprint: [""] })],
      ["an unknown unit field", withUnit({ extra: true })],
      ["an edge without resolution", withUnit({ edges: [{ to: "a.swift#g()", kind: "calls" }] })],
      ["an unknown edge kind", withUnit({ edges: [{ to: "a.swift#g()", kind: "inherits", resolution: "name" }] })],
      ["an unresolved use with an empty reason", withUnit({ unresolved: [{ kind: "calls", line: 1, name: "g", reason: "" }] })],
      ["an empty name", withUnit({ name: "" })],
      ["what a file's tests use", response([{ path: "a.rs", units: [], testUses: ["a.rs#f"] }])],
      ["a test's use with no file", response([{ path: "a.rs", units: [], testUses: ["f"] }])],
      ["tests' uses that are no list", response([{ path: "a.rs", units: [], testUses: "a.rs#f" }])],
      ["tests' uses in a file not read", response([{ path: "a.rs", error: "x", testUses: [] }])],
    ];
    for (const [label, value] of cases) {
      const clean = JSON.parse(JSON.stringify(value)) as unknown;
      expect(adapterResponseProblems(clean).length === 0, label).toBe(validator.adapterResponse(clean).valid);
    }
  });

  it("says where a response breaks the protocol", () => {
    expect(adapterResponseProblems(withUnit({ kind: "struct", startLine: 0 }))).toEqual([
      "/files/0/units/0/kind must be one of function, hook, component, context, type",
      "/files/0/units/0/startLine must be an integer of at least 1",
    ]);
    expect(adapterResponseProblems("x")).toEqual(["/ must be an object"]);
  });
});

describe("bundled schemas", () => {
  it("are found beside the package, or in the repository when run from source, and match the repository's", async () => {
    const dir = await bundledSchemaDir();
    for (const name of SCHEMA_FILES) {
      // The copy beside the package is made by the build, so a schema change pulled since then leaves it stale.
      const stale = `${join(dir, name)} differs from schemas/${name}; if it is the build's copy, run pnpm build`;
      expect(await readFile(join(dir, name), "utf8"), stale).toBe(await readFile(join(REPO_SCHEMAS, name), "utf8"));
    }
    expect(await loadBundledSchemaSet()).toEqual(await loadSchemaSet(REPO_SCHEMAS));
  });
});

describe("evidence schema (ADR 0040)", () => {
  it("accepts a run by an agent or a person, whatever its tests did", () => {
    expect(validator.evidence(makeEvidence()).errors).toEqual([]);
    expect(validator.evidence(makeEvidence({ tree: hash("d", "b3") })).errors).toEqual([]);
    const tests = (["passed", "failed", "skipped"] as const).map((outcome) => ({ name: `is ${outcome}`, outcome }));
    expect(validator.evidence(makeEvidence({ actor: { kind: "human" }, testFiles: [{ file: "a.test.ts", hash: hash("b", "b3"), tests }] })).errors).toEqual([]);
  });

  it("rejects provisional hashes, unknown outcomes and runs that show nothing", () => {
    const testFile = makeEvidence().testFiles[0]!;
    const bad = [
      { units: { [UID_A]: { contentHash: hash("1"), closureHash: hash("c", "b3") } } },
      { units: { [UID_A]: { contentHash: hash("1", "b3") } } },
      { units: { nope: { contentHash: hash("1", "b3"), closureHash: hash("c", "b3") } } },
      { units: {} },
      { testFiles: [] },
      { testFiles: [{ ...testFile, tests: [] }] },
      { testFiles: [{ ...testFile, tests: [{ name: "x", outcome: "flaky" }] }] },
      { verified: true },
      { tree: hash("1") },
    ];
    for (const extra of bad) expect(validator.evidence({ ...makeEvidence(), ...extra }).valid, JSON.stringify(extra)).toBe(false);
  });

  it("requires everything that decides whether the evidence is fresh", () => {
    for (const field of ["actor", "runner", "runtime", "lockfile", "testFiles", "units"]) {
      expect(validator.evidence({ ...makeEvidence(), [field]: undefined }).valid, field).toBe(false);
    }
  });
});
