import { describe, expect, it } from "vitest";
import { NOTE_KINDS, OPEN_ITEM_KINDS, isOpenItem, isProblemNote } from "./notes.ts";

describe("isOpenItem and isProblemNote", () => {
  it("split every note kind between problems met and open items (ADR 0012)", () => {
    expect(NOTE_KINDS.filter((kind) => isOpenItem({ kind }))).toEqual([...OPEN_ITEM_KINDS]);
    expect(NOTE_KINDS.filter((kind) => isProblemNote({ kind }))).toEqual(["gotcha", "workaround", "invariant"]);
  });
});
