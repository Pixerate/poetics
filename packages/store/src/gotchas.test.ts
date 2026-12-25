import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderGotchas, syncGotchas } from "./gotchas.ts";
import { NOTE_ID, UID_A, UID_B, makeNote, makeOpenItem } from "./test-helpers.ts";

describe("renderGotchas", () => {
  it("renders a header even with no notes", () => {
    const out = renderGotchas([]);
    expect(out.startsWith("# GOTCHAS\n")).toBe(true);
    expect(out).toContain("Generated from .poetics/notes/");
    expect(out.endsWith("\n")).toBe(true);
  });

  it("renders one note with symptoms, anchors, check and links", () => {
    const out = renderGotchas(
      [
        makeNote({
          title: "`pnpm ci` wipes node_modules",
          symptoms: ["Removing node_modules"],
          anchors: {
            commands: ["pnpm ci"],
            dependencies: [{ name: "pnpm", range: ">=10" }],
            paths: ["package.json"],
            units: [{ uid: UID_A }],
          },
          check: { kind: "test", ref: "scripts/scripts.test.ts", name: "preflight" },
          links: [{ kind: "decision", ref: "docs/decisions/0005-node-24-type-stripping.md" }, "https://example.com/x"],
        }),
      ],
      { unitNames: new Map([[UID_A, "formatPrice"]]) },
    );
    expect(out).toContain(
      [
        "## Tooling",
        "",
        "### `pnpm ci` wipes node_modules",
        "",
        "- **Symptom:** `Removing node_modules`",
        "- **Cause:** Because.",
        "- **Fix:** Do the other thing.",
        "- **Applies to:** `pnpm ci`, `pnpm@>=10`, `package.json`, `formatPrice`",
        "- **Caught by:** test `scripts/scripts.test.ts` (preflight)",
        "- **See:** [docs/decisions/0005-node-24-type-stripping.md](docs/decisions/0005-node-24-type-stripping.md), <https://example.com/x>",
        `- **Note:** \`${NOTE_ID}\``,
      ].join("\n"),
    );
  });

  it("orders known areas first, then others alphabetically, and notes by id", () => {
    const out = renderGotchas([
      makeNote({ id: UID_B, area: "zeta-area", title: "Z" }),
      makeNote({ id: UID_A, area: "releases", title: "R" }),
      makeNote({ id: NOTE_ID, area: "tooling", title: "T2" }),
      makeNote({ id: "01JB8K00000000000000000001", area: "tooling", title: "T1" }),
    ]);
    const headings = out.split("\n").filter((line) => line.startsWith("#"));
    expect(headings).toEqual(["# GOTCHAS", "## Tooling", "### T1", "### T2", "## Releases", "### R", "## Zeta area", "### Z"]);
  });

  it("labels workarounds and invariants", () => {
    expect(renderGotchas([makeNote({ kind: "invariant" })])).toContain("*Invariant.*");
    expect(renderGotchas([makeNote()])).not.toContain("*Gotcha.*");
  });

  it("lists resolved and superseded notes in a table instead of in full", () => {
    const out = renderGotchas([
      makeNote({ id: UID_A, title: "Old | thing", status: "resolved", resolvedBy: { kind: "commit", ref: "abc1234" } }),
      makeNote({ id: UID_B, title: "Older", status: "superseded", supersededBy: UID_A }),
    ]);
    expect(out).not.toContain("### Old");
    expect(out).toContain(`| Old \\| thing (\`${UID_A}\`) | Resolved by commit \`abc1234\` |`);
    expect(out).toContain(`| Older (\`${UID_B}\`) | Superseded by \`${UID_A}\` |`);
  });

  it("leaves out assumptions, considerations and planned work, active or retired (ADR 0012)", () => {
    const open = [
      makeOpenItem({ id: UID_A, title: "Assumed thing" }),
      makeOpenItem({ id: UID_B, title: "Refuted thing", status: "resolved", resolvedBy: { kind: "commit", ref: "abc1234" }, outcome: "refuted" }),
    ];
    expect(renderGotchas(open)).toBe(renderGotchas([]));
    expect(renderGotchas([makeNote(), ...open])).toBe(renderGotchas([makeNote()]));
  });

  it("is deterministic regardless of input order", () => {
    const a = makeNote({ id: UID_A, title: "A" });
    const b = makeNote({ id: UID_B, title: "B" });
    expect(renderGotchas([a, b])).toBe(renderGotchas([b, a]));
  });

  it("keeps symptoms containing backticks readable", () => {
    expect(renderGotchas([makeNote({ symptoms: ["run `x`"] })])).toContain("`` run `x` ``");
  });
});

describe("syncGotchas", () => {
  const WRITE = { write: true, create: true };
  const repo = async (gotchas?: string) => {
    const root = await mkdtemp(join(tmpdir(), "poetics-gotchas-"));
    await mkdir(join(root, ".poetics/notes"), { recursive: true });
    await writeFile(join(root, ".poetics/notes", `${NOTE_ID}.json`), JSON.stringify(makeNote()));
    if (gotchas !== undefined) await writeFile(join(root, "GOTCHAS.md"), gotchas);
    return root;
  };
  const read = (root: string) => readFile(join(root, "GOTCHAS.md"), "utf8");

  it("never overwrites a file it did not generate", async () => {
    for (const own of [
      "# Gotchas, Pitfalls, and Workarounds\n\nOurs.\n",
      "# GOTCHAS\n\nOurs, under the same heading.\n",
      // Quoting the header is not being generated.
      "# Ours\n\n<!-- Generated from .poetics/notes/ by `pnpm gotchas`. -->\n",
    ]) {
      const root = await repo(own);
      expect(await syncGotchas(root, WRITE)).toBe("not-generated");
      expect(await syncGotchas(root, { write: false, create: true })).toBe("not-generated");
      expect(await read(root)).toBe(own);
    }
  });

  it("rewrites one it generated, also with Windows line endings, and one that is empty", async () => {
    const old = renderGotchas([]);
    for (const text of [old, old.replaceAll("\n", "\r\n"), "", "\n"]) {
      const root = await repo(text);
      expect(await syncGotchas(root, { write: false, create: true })).toBe("out-of-date");
      expect(await read(root)).toBe(text);
      expect(await syncGotchas(root, WRITE)).toBe("written");
      expect(await read(root)).toBe(renderGotchas([makeNote()]));
      expect(await syncGotchas(root, WRITE)).toBe("up-to-date");
    }
  });

  it("creates a missing file only when asked", async () => {
    const root = await repo();
    expect(await syncGotchas(root, { write: true, create: false })).toBe("missing");
    expect(await syncGotchas(root, { write: false, create: true })).toBe("missing");
    await expect(read(root)).rejects.toThrow("ENOENT");
    expect(await syncGotchas(root, WRITE)).toBe("written");
  });

  it("fails rather than writes when the file cannot be read", async () => {
    const root = await repo();
    await mkdir(join(root, "GOTCHAS.md"));
    await expect(syncGotchas(root, WRITE)).rejects.toThrow("EISDIR");
  });
});
