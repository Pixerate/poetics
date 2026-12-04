import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adaptersFor, indexWith, readTextsWith } from "./adapters.ts";
import { withDocComment, writeDocs } from "./docs.ts";
import type { DocTarget } from "./docs.ts";
import { write } from "./test-helpers.ts";

const at = (text: string, name: string, file = "src/a.ts"): DocTarget => ({
  key: `${file}#${name}`,
  kind: "function",
  framework: "none",
  span: { file, start: text.indexOf("export"), end: text.length },
});

const CONFIG = { adapters: ["typescript", "svelte"] };
/** The docs the TypeScript adapter reads for `name` in `text`. */
const docsIn = (file: string, text: string, name: string) =>
  readTextsWith(adaptersFor("/repo", CONFIG), [{ path: file, text }])
    .get(file)
    ?.find((unit) => unit.name === name)?.docs;

describe("withDocComment", () => {
  it("adds a one-line TSDoc block above a declaration with none, keeping its indent", () => {
    const text = "import x from 'x';\n\nexport function a() {\n  return x;\n}\n";
    const next = withDocComment(text, at(text, "a"), "  Returns x.\n");
    expect(next).toBe("import x from 'x';\n\n/** Returns x. */\nexport function a() {\n  return x;\n}\n");
    expect(docsIn("src/a.ts", next, "a")).toBe("Returns x.");
    const indented = "<script lang=\"ts\">\n  export function a() {}\n</script>\n";
    expect(withDocComment(indented, at(indented, "a"), "One.\nTwo.")).toBe('<script lang="ts">\n  /**\n   * One.\n   * Two.\n   */\n  export function a() {}\n</script>\n');
  });

  it("replaces an existing doc comment, keeping its tags after the new text", () => {
    const text = "/**\n * Old words.\n *\n * @param n - the count\n * @returns twice n\n */\nexport const double = (n: number) => n * 2;\n";
    const next = withDocComment(text, at(text, "double"), "Doubles a count.");
    expect(next).toBe("/**\n * Doubles a count.\n *\n * @param n - the count\n * @returns twice n\n */\nexport const double = (n: number) => n * 2;\n");
    expect(docsIn("src/a.ts", next, "double")).toBe("Doubles a count.");
    const single = "/** Old. */\nexport type T = string;\n";
    expect(withDocComment(single, { ...at(single, "T"), kind: "type" }, "New.")).toBe("/** New. */\nexport type T = string;\n");
  });

  it("leaves a plain comment or a licence banner before the declaration alone", () => {
    const text = "/* licence */\n\n// helper\nexport function a() {}\n";
    expect(withDocComment(text, at(text, "a"), "Does a.")).toBe("/* licence */\n\n// helper\n/** Does a. */\nexport function a() {}\n");
  });

  it("writes a Svelte component's @component comment, replacing one it has", () => {
    const tag = (text: string): DocTarget => ({ key: "src/Tag.svelte#Tag", kind: "component", framework: "svelte", span: { file: "src/Tag.svelte", start: 0, end: text.length } });
    const bare = "<script lang=\"ts\">\n  let { label }: { label: string } = $props();\n</script>\n\n<b>{label}</b>\n";
    const added = withDocComment(bare, tag(bare), "Shows a label.");
    expect(added).toBe(`<!-- @component\nShows a label.\n-->\n${bare}`);
    expect(docsIn("src/Tag.svelte", added, "Tag")).toBe("Shows a label.");
    const replaced = withDocComment(added, tag(added), "Shows a label in bold.");
    expect(replaced).toBe(`<!-- @component\nShows a label in bold.\n-->\n${bare}`);
  });

  it("refuses empty docs and docs that would end the comment early", () => {
    const text = "export function a() {}\n";
    expect(() => withDocComment(text, at(text, "a"), " \n")).toThrow("docs must be a non-empty string");
    expect(() => withDocComment(text, at(text, "a"), "Ends */ here.")).toThrow("cannot contain */");
    const svelte = "<b>x</b>\n";
    expect(() => withDocComment(svelte, { key: "src/X.svelte#X", kind: "component", framework: "svelte", span: { file: "src/X.svelte", start: 0, end: 9 } }, "a --> b")).toThrow("cannot contain -->");
  });
});

describe("writeDocs", () => {
  it("writes the doc comment in place without changing the unit's content hash", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-docs-"));
    await write(root, "src/a.ts", "export function a(n: number) {\n  return n + 1;\n}\n");
    const adapters = adaptersFor(root, CONFIG);
    const [before] = indexWith(adapters, ["src/a.ts"]);
    await writeDocs(root, CONFIG, before!, "Adds one.");
    expect(await readFile(join(root, "src/a.ts"), "utf8")).toBe("/** Adds one. */\nexport function a(n: number) {\n  return n + 1;\n}\n");
    const [after] = indexWith(adapters, ["src/a.ts"]);
    expect(after).toMatchObject({ docs: "Adds one.", contentHash: before!.contentHash });
  });

  it("refuses a file the TypeScript adapter does not read, and writes nothing", async () => {
    const root = await mkdtemp(join(tmpdir(), "poetics-docs-"));
    await write(root, "src/A.swift", "public func a() {}\n");
    const target: DocTarget = { key: "src/A.swift#a", kind: "function", framework: "none", span: { file: "src/A.swift", start: 0, end: 18 } };
    await expect(writeDocs(root, { adapters: ["typescript"] }, target, "Does a.")).rejects.toThrow("only files the TypeScript adapter reads");
    expect(await readFile(join(root, "src/A.swift"), "utf8")).toBe("public func a() {}\n");
  });
});
