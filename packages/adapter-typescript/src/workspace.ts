// Packages of the same repository import each other by name, and the name leads
// to the built files. Their units are in the source, so this finds the source
// file a built one was made from (ADR 0047).
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

/** A package of the repository: its name, its directory from the root, and what its package.json says it exports. */
export interface WorkspacePackage {
  name: string;
  /** Repo-relative POSIX path; empty for the root itself. */
  dir: string;
  manifest: Record<string, unknown>;
}

/** The named packages that hold `files`, by name: those of the nearest package.json files up to the root. */
export function workspacePackages(root: string, files: readonly string[]): Map<string, WorkspacePackage> {
  const out = new Map<string, WorkspacePackage>();
  const seen = new Set<string>();
  for (const file of files) {
    for (let dir = posix.dirname(file); !seen.has(dir); dir = posix.dirname(dir)) {
      seen.add(dir);
      const manifest = readManifest(join(root, dir, "package.json"));
      const name = manifest?.["name"];
      if (manifest && typeof name === "string" && !out.has(name)) out.set(name, { name, dir: dir === "." ? "" : dir, manifest });
    }
  }
  return out;
}

/**
 * Tells which package an import that resolved to nothing should have come
 * from: one that a package.json above the file lists and no node_modules above
 * it holds. An alias or a bundler's virtual module is listed nowhere, so it is
 * never one.
 */
export function missingPackages(root: string): (specifier: string, file: string) => string | undefined {
  const listed = new Map<string, ReadonlySet<string>>();
  const listedIn = (dir: string) => {
    if (!listed.has(dir)) {
      const manifest = readManifest(join(root, dir, "package.json"));
      const fields = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].map((field) => manifest?.[field]);
      listed.set(dir, new Set(fields.flatMap((field) => (typeof field === "object" && field !== null ? Object.keys(field) : []))));
    }
    return listed.get(dir)!;
  };
  return (specifier, file) => {
    if (/^[./#]/.test(specifier)) return undefined;
    const name = specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");
    let wanted = false;
    for (let dir = posix.dirname(file); ; dir = posix.dirname(dir)) {
      if (existsSync(join(root, dir, "node_modules", name))) return undefined;
      wanted ||= listedIn(dir).has(name);
      if (dir === ".") return wanted ? name : undefined;
    }
  };
}

/** The package an import names and the subpath it asks for (`.` for the package itself), when it is one of `packages`. */
export function workspaceImport(specifier: string, packages: ReadonlyMap<string, WorkspacePackage>): { pkg: WorkspacePackage; subpath: string } | undefined {
  const [first, second] = specifier.split("/");
  const name = specifier.startsWith("@") ? `${first}/${second}` : first!;
  const pkg = packages.get(name);
  return pkg ? { pkg, subpath: `.${specifier.slice(name.length)}` } : undefined;
}

/**
 * The source file, from the root, that `subpath` of `pkg` is built from, or
 * undefined when none is found. `built` is the file the import resolved to,
 * when it did; without it (a package not built yet) package.json says where it would be.
 */
export function sourceOf(root: string, pkg: WorkspacePackage, subpath: string, built?: string): string | undefined {
  const targets = [...(built === undefined ? [] : [posix.relative(pkg.dir, built)]), ...exportTargets(pkg.manifest, subpath)];
  // A bundle can have any name, but a package's own entry is by convention its index.
  if (subpath === ".") targets.push("index.js");
  for (const target of targets) {
    const found = sourceCandidates(target, subpath === ".").map((path) => posix.join(pkg.dir, path)).find((path) => isFile(join(root, path)));
    if (found) return found;
  }
  return undefined;
}

const SOURCE_ROOTS = ["src", "src/lib", "lib", ""];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"];
// Folders a build adds inside its output, one per module format.
const FORMATS = new Set(["cjs", "esm", "es", "mjs", "modern", "legacy", "types"]);

/** Where the source of a built file may be, likeliest first: `dist/esm/a.d.ts` may come from `src/a.ts`. */
function sourceCandidates(target: string, entry: boolean): string[] {
  const path = posix.normalize(target);
  if (path.startsWith("..")) return [];
  // `Button.svelte.d.ts` types `Button.svelte`, and a `.svelte` file is copied as it is.
  const stem = path.replace(/(\.d)?\.[cm]?[jt]sx?$/, "");
  const extensions = stem.endsWith(".svelte") ? ["", ...SOURCE_EXTENSIONS] : stem === path ? [] : SOURCE_EXTENSIONS;
  const [output, ...inside] = stem.split("/");
  const tails = [inside.length === 0 ? output! : inside.join("/")];
  if (inside.length > 1 && FORMATS.has(inside[0]!)) {
    // `dist/types/index.d.ts` is the package's index when the package itself is asked for, and `src/types/index.ts` for its `./types`.
    const unformatted = inside.slice(1).join("/");
    if (entry) tails.unshift(unformatted);
    else tails.push(unformatted);
  }
  // An export can also name its source outright.
  const itself = /\.svelte$|(?<!\.d)\.[cm]?tsx?$/.test(path) ? [path] : [];
  return [...itself, ...tails.flatMap((tail) => SOURCE_ROOTS.flatMap((source) => extensions.map((extension) => posix.join(source, `${tail}${extension}`))))];
}

/** Every file package.json gives for `subpath`, whatever the condition: all are built from the same source. */
function exportTargets(manifest: Record<string, unknown>, subpath: string): string[] {
  const out: string[] = [];
  const collect = (value: unknown, star: string) => {
    if (typeof value === "string") out.push(value.replaceAll("*", star));
    else if (Array.isArray(value)) for (const entry of value) collect(entry, star);
    else if (typeof value === "object" && value !== null) for (const entry of Object.values(value)) collect(entry, star);
  };
  const exports = manifest["exports"];
  const bySubpath = typeof exports === "object" && exports !== null && !Array.isArray(exports) && Object.keys(exports).some((key) => key.startsWith("."));
  if (bySubpath) {
    const map = exports as Record<string, unknown>;
    if (Object.hasOwn(map, subpath)) collect(map[subpath], "");
    else {
      for (const [pattern, value] of Object.entries(map).sort(([a], [b]) => b.length - a.length)) {
        const [before, after] = pattern.split("*");
        if (after === undefined || !subpath.startsWith(before!) || !subpath.endsWith(after) || subpath.length < pattern.length) continue;
        collect(value, subpath.slice(before!.length, subpath.length - after.length));
        break;
      }
    }
  } else if (subpath === ".") collect(exports, "");
  if (subpath === ".") for (const field of ["types", "typings", "svelte", "module", "main"]) if (typeof manifest[field] === "string") out.push(manifest[field]);
  // With no exports, a subpath is a path in the package.
  if (exports === undefined && subpath !== ".") out.push(/\.\w+$/.test(subpath) ? subpath : `${subpath}.js`);
  return out;
}

function readManifest(path: string): Record<string, unknown> | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    // Not for the indexer to report: the package manager will.
    return undefined;
  }
}

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}
