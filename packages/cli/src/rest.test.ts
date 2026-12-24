import { describe, expect, it } from "vitest";
import { hasModuleScript, restOf, scriptsOf } from "./rest.ts";

describe("restOf", () => {
  it("leaves out units, comments and re-exports, and gives imports apart", () => {
    const text = 'import { b } from "./b.ts";\nexport { c } from "./c.ts";\n// why\nconst n = 1;\nexport function a() {}\n';
    expect(restOf("a.ts", text, new Set(["a"]))).toEqual({ text: "const n = 1;", imports: 'import { b } from "./b.ts";', exported: [], reexports: true });
  });

  it("names exports that are not units, however they are exported", () => {
    expect(restOf("a.ts", "export const N = 1;\nclass C {}\nexport { C as D };\n", new Set()).exported).toEqual(["N", "C"]);
  });
});

describe("hasModuleScript", () => {
  it("tells a module script from an instance script", () => {
    expect(hasModuleScript('<script module lang="ts">')).toBe(true);
    expect(hasModuleScript('<script lang="ts" context="module">')).toBe(true);
    expect(hasModuleScript('<script lang="ts">\nlet module = 1;\n</script>')).toBe(false);
  });
});

describe("scriptsOf", () => {
  it("joins every script block and leaves the markup out", () => {
    expect(scriptsOf('<script module>\nlet a;\n</script>\n<p>x</p>\n<script lang="ts">\nlet b;\n</script>')).toBe("\nlet a;\n\n\nlet b;\n");
    expect(scriptsOf("<p>x</p>")).toBe("");
  });
});
