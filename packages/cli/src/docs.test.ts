import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gitBlobHash } from "@poetics/core";
import type { Unit } from "@poetics/core";
import { adaptersFor, indexWith, readTextsWith } from "./adapters.ts";
import { applyDocsSync, formatDocsSync, planDocsSync, withDocComment, writeDocs } from "./docs.ts";
import type { DocTarget } from "./docs.ts";
import { unitFor, write, writeUnitFile } from "./test-helpers.ts";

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

describe("planDocsSync and applyDocsSync", () => {
  const SYNC = { adapters: ["typescript", "svelte"], include: ["src/**/*.ts", "src/**/*.svelte"], exclude: ["**/*.test.ts"] };
  const uid = (letter: string) => `01JB8K000000000000000000${letter}0`;
  const SOURCE = [
    "export function a() {}",
    "",
    "export function b() {}",
    "",
    "/** Code c. */",
    "export function c() {}",
    "",
    "/** Same d. */",
    "export function d() {}",
    "",
    "export function f() {}",
    "",
    "export function g() {}",
    "",
    "export function h() {}",
    "",
  ].join("\n");

  async function repo(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "poetics-docs-sync-"));
    await write(root, "src/a.ts", SOURCE);
    await write(root, "src/Tag.svelte", "<b>tag</b>\n");
    const units: Unit[] = [
      unitFor(uid("A"), "a", "", { docs: "Adds." }),
      unitFor(uid("B"), "b", "", { docs: "Bees,\nover two lines." }),
      unitFor(uid("C"), "c", "", { docs: "Stored c." }),
      unitFor(uid("D"), "d", "", { docs: "Same  d." }),
      unitFor(uid("E"), "e", "", { docs: "Gone.", location: { file: "src/e.ts" } }),
      unitFor(uid("F"), "f", "", { docs: "Ends */ early." }),
      unitFor(uid("G"), "g", "", { docs: "Old shape.", docsAgainst: gitBlobHash("v1") }),
      unitFor(uid("H"), "h", ""),
      unitFor(uid("J"), "Tag", "", { kind: "component", framework: "svelte", location: { file: "src/Tag.svelte" }, docs: "Shows a tag." }),
    ];
    // g's interface changed after the version its docs were written against.
    units[6]!.versions = [
      { ...units[6]!.versions[0]!, contentHash: gitBlobHash("v1") },
      { ...units[6]!.versions[0]!, contentHash: gitBlobHash("v2"), parent: gitBlobHash("v1"), change: "interface", rationale: "Change g." },
    ];
    const removed = unitFor(uid("K"), "k", "", { docs: "Removed." });
    removed.versions.push({ ...removed.versions[0]!, contentHash: gitBlobHash("k"), parent: removed.versions[0]!.contentHash, change: "removed", rationale: "Remove k." });
    for (const unit of [...units, removed]) await writeUnitFile(root, unit);
    return root;
  }

  it("plans comments only where the code has none, and lists what differs or cannot be written", async () => {
    const root = await repo();
    const plan = await planDocsSync(root, SYNC);
    expect(plan.write).toEqual([
      { uid: uid("A"), name: "a", file: "src/a.ts", docs: "Adds." },
      { uid: uid("B"), name: "b", file: "src/a.ts", docs: "Bees,\nover two lines." },
      { uid: uid("J"), name: "Tag", file: "src/Tag.svelte", docs: "Shows a tag." },
    ]);
    expect(plan.differs).toEqual([{ uid: uid("C"), name: "c", file: "src/a.ts", stored: "Stored c.", code: "Code c." }]);
    expect(plan.skipped).toEqual([
      { uid: uid("E"), name: "e", file: "src/e.ts", reason: "no function e in src/e.ts that the indexer can read" },
      { uid: uid("F"), name: "f", file: "src/a.ts", reason: expect.stringContaining("cannot contain */") },
      { uid: uid("G"), name: "g", file: "src/a.ts", reason: "its docs were written against an earlier interface; rewrite them with poetics_set_docs" },
    ]);
    expect(plan.inSync).toBe(1);
    expect(formatDocsSync(plan).split("\n").at(-1)).toBe("Would write 3 doc comment(s); 1 differ; 3 skipped; 1 in sync.");
    // A dry run writes nothing.
    expect(await readFile(join(root, "src/a.ts"), "utf8")).toBe(SOURCE);
  });

  it("writes every planned comment, several to a file, never touching a comment the code has", async () => {
    const root = await repo();
    const plan = await planDocsSync(root, SYNC);
    expect(await applyDocsSync(root, SYNC, plan)).toBe(3);
    const text = await readFile(join(root, "src/a.ts"), "utf8");
    expect(text.startsWith("/** Adds. */\nexport function a() {}\n\n/**\n * Bees,\n * over two lines.\n */\nexport function b() {}\n\n/** Code c. */\n")).toBe(true);
    expect(text).toContain("\nexport function f() {}\n\nexport function g() {}\n");
    expect(await readFile(join(root, "src/Tag.svelte"), "utf8")).toBe("<!-- @component\nShows a tag.\n-->\n<b>tag</b>\n");

    const again = await planDocsSync(root, SYNC);
    expect([again.write, again.inSync]).toEqual([[], 4]);
    expect(formatDocsSync(plan, 3).split("\n")[0]).toBe("wrote: src/a.ts#a (01JB8K000000000000000000A0)");
  });

  it("writes only the units the plan lists", async () => {
    const root = await repo();
    const plan = await planDocsSync(root, SYNC);
    expect(await applyDocsSync(root, SYNC, { ...plan, write: plan.write.filter((entry) => entry.name === "b") })).toBe(1);
    const text = await readFile(join(root, "src/a.ts"), "utf8");
    expect(text.startsWith("export function a() {}\n\n/**\n * Bees,")).toBe(true);
    expect(await readFile(join(root, "src/Tag.svelte"), "utf8")).toBe("<b>tag</b>\n");
  });
});
