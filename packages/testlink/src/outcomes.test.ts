import { describe, expect, it } from "vitest";
import { REMOVED_CONTENT_HASH } from "@poetics/core";
import type { TestLink, Unit } from "@poetics/core";
import { outcomesOf, repoPath, unitsCovered } from "./outcomes.ts";
import type { ReportedModule, ReportedTest } from "./outcomes.ts";

type State = ReturnType<ReportedTest["result"]>["state"];

const reported = (moduleId: string, state: string, tests: Array<[string, State, boolean?]>): ReportedModule => ({
  moduleId,
  state: () => state,
  children: { allTests: () => tests.map(([fullName, result, flaky = false]) => ({ fullName, result: () => ({ state: result }), diagnostic: () => ({ flaky }) })) },
});

describe("repoPath", () => {
  it("is relative to the root, with POSIX separators", () => {
    expect(repoPath("/repo", "/repo/src/a.test.ts")).toBe("src/a.test.ts");
  });
});

describe("outcomesOf", () => {
  it("lists every outcome, sorted by file, and counts an unfinished test as skipped", () => {
    const modules = [
      reported("/repo/b.test.ts", "failed", [["b > fails", "failed"], ["b > hangs", "pending"]]),
      reported("/repo/a.test.ts", "passed", [["a > works", "passed"], ["a > later", "skipped"]]),
    ];
    expect(outcomesOf("/repo", modules)).toEqual([
      { file: "a.test.ts", tests: [{ name: "a > works", outcome: "passed" }, { name: "a > later", outcome: "skipped" }] },
      { file: "b.test.ts", tests: [{ name: "b > fails", outcome: "failed" }, { name: "b > hangs", outcome: "skipped" }] },
    ]);
  });

  it("shows a test that passed on a retry as failed and passed", () => {
    expect(outcomesOf("/repo", [reported("/repo/a.test.ts", "passed", [["flaky", "passed", true]])])[0]!.tests).toEqual([
      { name: "flaky", outcome: "failed" },
      { name: "flaky", outcome: "passed" },
    ]);
  });

  it("never hides a file that failed without a failing test, and leaves out one with no tests", () => {
    const modules = [
      reported("/repo/broken.test.ts", "failed", []),
      reported("/repo/hook.test.ts", "failed", [["works", "passed"]]),
      reported("/repo/empty.test.ts", "skipped", []),
    ];
    expect(outcomesOf("/repo", modules)).toEqual([
      { file: "broken.test.ts", tests: [{ name: "broken.test.ts", outcome: "failed" }] },
      { file: "hook.test.ts", tests: [{ name: "works", outcome: "passed" }, { name: "hook.test.ts", outcome: "failed" }] },
    ]);
  });

  it("lists a file run by two projects once, with the tests of both", () => {
    const modules = [reported("/repo/a.test.ts", "passed", [["a", "passed"]]), reported("/repo/a.test.ts", "failed", [["a", "failed"]])];
    expect(outcomesOf("/repo", modules)).toEqual([{ file: "a.test.ts", tests: [{ name: "a", outcome: "passed" }, { name: "a", outcome: "failed" }] }]);
  });
});

describe("unitsCovered", () => {
  const unit = (name: string, tests: TestLink[], removed = false): Unit => ({
    uid: name,
    kind: "function",
    framework: "none",
    name,
    location: { file: "src/a.ts" },
    versions: [{ contentHash: removed ? REMOVED_CONTENT_HASH : `b3:${"1".repeat(64)}`, change: removed ? "removed" : "created", actor: { kind: "human" }, rationale: "x" }],
    tests,
  });
  const names = (units: Unit[], tests: Array<{ name: string; outcome: "passed" | "failed" | "skipped" }>) =>
    unitsCovered(units, [{ file: "a.test.ts", tests }]).map((u) => u.name);

  it("takes live units linked to a file that ran", () => {
    const link: TestLink = { file: "a.test.ts", via: "static" };
    const units = [unit("linked", [link]), unit("elsewhere", [{ file: "b.test.ts", via: "static" }]), unit("unlinked", []), unit("gone", [link], true)];
    expect(names(units, [{ name: "works", outcome: "failed" }])).toEqual(["linked"]);
    expect(names(units, [{ name: "works", outcome: "skipped" }])).toEqual([]);
  });

  it("needs the named test to have run when the link names one, with or without its describe blocks", () => {
    const units = ["price > on sale", "on sale", "sale"].map((name) => unit(name, [{ file: "a.test.ts", name, via: "explicit" }]));
    expect(names(units, [{ name: "price > on sale", outcome: "passed" }])).toEqual(["price > on sale", "on sale"]);
    expect(names(units, [{ name: "price > on sale", outcome: "skipped" }, { name: "other", outcome: "passed" }])).toEqual([]);
  });

  it("covers a named test's unit when the file did not load, so the failure is recorded against it", () => {
    const units = [unit("price", [{ file: "a.test.ts", name: "on sale", via: "explicit" }])];
    expect(names(units, [{ name: "a.test.ts", outcome: "failed" }])).toEqual(["price"]);
  });
});
