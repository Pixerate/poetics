import { describe, expect, it } from "vitest";
import { addedUnreferencedTodos, countStubs, todoComments } from "./open-items.ts";

describe("todoComments", () => {
  it("finds TODO, FIXME and HACK in line, block and markup comments, with their references", () => {
    const text = [
      "// TODO(#23): round once",
      "const x = 1; /* FIXME(owner/repo#4) wrong for negatives */",
      " * HACK(note:01JB8K0000000000000000000A) until svelte2tsx is fixed",
      "<!-- TODO(https://example.test/t/1) restyle -->",
      "// TODO: no reference",
      "// TODO(jack) a name is not a reference",
    ].join("\n");
    expect(todoComments(text)).toEqual([
      { line: 1, marker: "TODO", text: "TODO(#23): round once", reference: "#23" },
      { line: 2, marker: "FIXME", text: "FIXME(owner/repo#4) wrong for negatives", reference: "owner/repo#4" },
      { line: 3, marker: "HACK", text: "HACK(note:01JB8K0000000000000000000A) until svelte2tsx is fixed", reference: "note:01JB8K0000000000000000000A" },
      { line: 4, marker: "TODO", text: "TODO(https://example.test/t/1) restyle", reference: "https://example.test/t/1" },
      { line: 5, marker: "TODO", text: "TODO: no reference" },
      { line: 6, marker: "TODO", text: "TODO(jack) a name is not a reference" },
    ]);
  });

  it("ignores markers outside comments, in lower case, inside other words, or mentioned mid-comment", () => {
    expect(todoComments(['const TODO = "TODO";', "// todo later", "// TODOS and HACKY", "let fix = 1; // not a FIXMEx", "// A TODO should say what tracks it."].join("\n"))).toEqual([]);
  });
});

describe("addedUnreferencedTodos", () => {
  it("reports only unreferenced comments the earlier text did not have, counting repeats", () => {
    const before = "// TODO: tidy\nconst a = 1;\n";
    const after = "// TODO: tidy\n// TODO: tidy\n// TODO(#3): linked\n// FIXME: new\n";
    expect(addedUnreferencedTodos(before, after).map((todo) => [todo.line, todo.text])).toEqual([
      [2, "TODO: tidy"],
      [4, "FIXME: new"],
    ]);
  });

  it("treats a new file as having had none", () => {
    expect(addedUnreferencedTodos(undefined, "// HACK: x\n")).toHaveLength(1);
  });
});

describe("countStubs", () => {
  it("counts notImplemented() calls, not the import or other names", () => {
    expect(countStubs('import { notImplemented } from "@poetics/core";\nexport function a() {\n  return notImplemented("a");\n}\nexport const b = () => notImplemented("b");\nmyNotImplemented();\n')).toBe(2);
  });
});
