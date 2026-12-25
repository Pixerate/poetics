import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SCHEMA_FILES } from "@poetics/store";
import { bundleSchemas } from "./bundle-schemas.ts";
import { bundleSkills } from "./bundle-skills.ts";
import { reindex } from "./reindex.ts";
import { main } from "./validate.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const UID = "01JB8K0000000000000000000A";

async function repoWith(unit: object): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "poetics-scripts-"));
  await mkdir(join(root, ".poetics", "units"), { recursive: true });
  await writeFile(join(root, "a.ts"), "export {};\n");
  await writeFile(
    join(root, ".poetics", "config.json"),
    JSON.stringify({ version: 1, adapters: ["typescript"], include: ["**/*.ts"] }),
  );
  await writeFile(join(root, ".poetics", "units", `${UID}.json`), JSON.stringify(unit));
  return root;
}

const goodUnit = {
  uid: UID,
  kind: "function",
  framework: "none",
  name: "a",
  location: { file: "a.ts" },
  versions: [
    {
      contentHash: `git:${"1".repeat(40)}`,
      provisional: true,
      parent: null,
      change: "created",
      actor: { kind: "human" },
      rationale: "Seed",
    },
  ],
};

async function validate(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { out: (t) => out.push(t), err: (t) => err.push(t) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("scripts/validate.ts", () => {
  it("passes a valid store", async () => {
    const result = await validate("--root", await repoWith(goodUnit));
    expect(result).toMatchObject({ code: 0, out: "Checked 1 unit(s), 0 note(s) and 0 evidence file(s): 0 error(s), 0 warning(s)." });
  });

  it("exits 1 and reports problems", async () => {
    const result = await validate("--root", await repoWith({ ...goodUnit, location: { file: "missing.ts" } }));
    expect(result.code).toBe(1);
    expect(result.err).toContain("location.file missing.ts does not exist");
  });

  it("emits JSON for agents", async () => {
    const result = await validate("--json", "--root", await repoWith(goodUnit));
    expect(JSON.parse(result.out)).toEqual({ units: 1, notes: 0, evidence: 0, problems: [] });
  });

  it("validates this repository's own store", async () => {
    expect((await validate()).err).toBe("");
  });

  it("runs directly under Node with type stripping", () => {
    const output = execFileSync(process.execPath, ["--conditions=poetics-source", "scripts/validate.ts", "--json"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    expect(JSON.parse(output).problems).toEqual([]);
  });
});

describe("scripts/reindex.ts", () => {
  it("builds the index and is incremental on the second run", async () => {
    const root = await repoWith(goodUnit);
    expect(await reindex(root, false)).toEqual({ added: 1, updated: 0, removed: 0, unchanged: 0 });
    expect(await reindex(root, false)).toEqual({ added: 0, updated: 0, removed: 0, unchanged: 1 });
    expect(await reindex(root, true)).toEqual({ added: 1, updated: 0, removed: 0, unchanged: 0 });
  });
});

describe("scripts/bundle-schemas.ts", () => {
  it("replaces the target with a copy of exactly the store's schema files", async () => {
    const target = await mkdtemp(join(tmpdir(), "poetics-bundle-"));
    await writeFile(join(target, "stale.json"), "{}");
    await bundleSchemas(join(REPO_ROOT, "schemas"), target);
    expect((await readdir(target)).sort()).toEqual([...SCHEMA_FILES].sort());
    for (const name of SCHEMA_FILES) {
      expect(await readFile(join(target, name), "utf8")).toBe(await readFile(join(REPO_ROOT, "schemas", name), "utf8"));
    }
  });

  it("is run by the store's build, and the store publishes what it writes", async () => {
    const pkg = JSON.parse(await readFile(join(REPO_ROOT, "packages", "store", "package.json"), "utf8")) as { files: string[]; scripts: Record<string, string> };
    expect(pkg.scripts["build"]).toContain("scripts/bundle-schemas.ts");
    expect(pkg.files).toContain("schemas");
  });
});

describe("scripts/bundle-skills.ts", () => {
  it("replaces the target with a copy of the skills, references included", async () => {
    const target = await mkdtemp(join(tmpdir(), "poetics-bundle-"));
    await writeFile(join(target, "stale.md"), "");
    await bundleSkills(join(REPO_ROOT, ".agents", "skills"), target);
    expect((await readdir(target, { recursive: true })).sort()).toEqual((await readdir(join(REPO_ROOT, ".agents", "skills"), { recursive: true })).sort());
    expect(await readFile(join(target, "poetics-orient", "SKILL.md"), "utf8")).toBe(await readFile(join(REPO_ROOT, ".agents", "skills", "poetics-orient", "SKILL.md"), "utf8"));
  });

  it("is run by the CLI's build, and the CLI publishes what it writes", async () => {
    const pkg = JSON.parse(await readFile(join(REPO_ROOT, "packages", "cli", "package.json"), "utf8")) as { files: string[]; scripts: Record<string, string> };
    expect(pkg.scripts["build"]).toContain("scripts/bundle-skills.ts");
    expect(pkg.files).toContain("skills");
  });
});

describe("package.json scripts", () => {
  it("has no script named ci, which pnpm would shadow with its clean-install command", async () => {
    const pkg = JSON.parse(await readFile(join(REPO_ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts).not.toHaveProperty("ci");
    expect(pkg.scripts["preflight"]).toBeDefined();
    expect(pkg.scripts["release"]).toBe("changeset publish");
  });
});

describe("Node version alignment", () => {
  it("keeps @types/node on the same major as engines and .nvmrc", async () => {
    const pkg = JSON.parse(await readFile(join(REPO_ROOT, "package.json"), "utf8")) as {
      engines: { node: string };
      devDependencies: Record<string, string>;
    };
    const major = (range: string) => Number(/(\d+)/.exec(range)?.[1]);
    const runtime = major(pkg.engines.node);
    expect(major(pkg.devDependencies["@types/node"]!)).toBe(runtime);
    expect(major(await readFile(join(REPO_ROOT, ".nvmrc"), "utf8"))).toBe(runtime);
  });
});

describe("published package manifests", () => {
  interface Manifest {
    name: string;
    files: string[];
    bin?: Record<string, string>;
    exports: Record<string, Record<string, string>>;
    publishConfig?: { exports?: Record<string, Record<string, string>> };
  }

  async function manifests(): Promise<Manifest[]> {
    const dirs = await readdir(join(REPO_ROOT, "packages"));
    return Promise.all(
      dirs
        .filter((d) => !d.startsWith("."))
        .map(async (d) => JSON.parse(await readFile(join(REPO_ROOT, "packages", d, "package.json"), "utf8")) as Manifest),
    );
  }

  // Only `files` entries ship, so a published path outside them fails to resolve for consumers.
  const shipped = (pkg: Manifest, target: string) =>
    pkg.files.some((f) => !f.startsWith("!") && target.replace(/^\.\//, "").startsWith(`${f}/`));

  it("publishes exports without the poetics-source condition, which points at unshipped src/", async () => {
    for (const pkg of await manifests()) {
      const local = Object.fromEntries(
        Object.entries(pkg.exports).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([c]) => c !== "poetics-source"))]),
      );
      expect(pkg.publishConfig?.exports, pkg.name).toEqual(local);
    }
  });

  it("points every published export and bin at a shipped file", async () => {
    for (const pkg of await manifests()) {
      const targets = [
        ...Object.values(pkg.publishConfig?.exports ?? pkg.exports).flatMap((c) => Object.values(c)),
        ...Object.values(pkg.bin ?? {}),
      ];
      for (const target of targets) expect(shipped(pkg, target), `${pkg.name}: ${target}`).toBe(true);
    }
  });
});
