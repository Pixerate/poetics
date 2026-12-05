import { describe, expect, it } from "vitest";
import { docsOutdated } from "./docs.ts";
import type { Hash, Unit, Version } from "./types.ts";

const h = (n: string) => `b3:${n.repeat(64)}` as Hash;
const version = (n: string, change: Version["change"], parent: string | null): Version => ({
  contentHash: h(n),
  parent: parent === null ? null : h(parent),
  change,
  actor: { kind: "human" },
  rationale: "Why",
});
const unit = (versions: Version[], docs: Partial<Pick<Unit, "docs" | "docsAgainst">>) => ({ versions, ...docs });

describe("docsOutdated", () => {
  const history = [version("1", "created", null), version("2", "behaviour", "1"), version("3", "interface", "2"), version("4", "cosmetic", "3")];

  it("is true once an interface version follows the version the docs were written against", () => {
    expect(docsOutdated(unit(history, { docs: "Docs.", docsAgainst: h("2") }))).toBe(true);
    expect(docsOutdated(unit(history, { docs: "Docs.", docsAgainst: h("1") }))).toBe(true);
  });

  it("is false when only behaviour or cosmetic versions follow, or the docs are at the latest version", () => {
    expect(docsOutdated(unit(history, { docs: "Docs.", docsAgainst: h("3") }))).toBe(false);
    expect(docsOutdated(unit(history, { docs: "Docs.", docsAgainst: h("4") }))).toBe(false);
  });

  it("is false when the docs' version is unknown: no docs, no docsAgainst, or a hash no version has", () => {
    expect(docsOutdated(unit(history, { docsAgainst: h("1") }))).toBe(false);
    expect(docsOutdated(unit(history, { docs: "Docs." }))).toBe(false);
    expect(docsOutdated(unit(history, { docs: "Docs.", docsAgainst: h("9") }))).toBe(false);
  });

  it("counts from the latest version a revert repeated the hash of", () => {
    const reverted = [version("1", "created", null), version("2", "interface", "1"), version("1", "interface", "2")];
    expect(docsOutdated(unit(reverted, { docs: "Docs.", docsAgainst: h("1") }))).toBe(false);
  });
});
