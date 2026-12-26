// poetics init: adopt Poetics in a repository. Detect what it is written in,
// write a config whose scope covers its source, and capture the current state
// with a snapshot backfill (ADR 0011).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import ts from "typescript";
import { filesInScope, storePaths } from "@poetics/store";
import type { AdapterEntry, CommandAdapterConfig, CoverageThresholds, PoeticsConfig } from "@poetics/store";
import { applyBackfill, planBackfill } from "./backfill.ts";
import { adapterRuns } from "./command-adapter.ts";
import { notInstalledWarning } from "./indexing.ts";
import type { BackfillPlan } from "./backfill.ts";

/** The config `poetics init` writes, in the shape of `schemas/config.schema.json`. */
export interface InitConfig extends PoeticsConfig {
  version: 1;
  adapters: AdapterEntry[];
  policy: { requireRationale: boolean; agentRationaleNeedsReview: boolean; allowProvisionalHashes: boolean; coverage?: CoverageThresholds };
}

/** Code that `poetics init` found in a language with an adapter of its own, such as Swift or Rust. */
export interface FoundLanguage {
  name: string;
  files: number;
  include: string[];
  installed: boolean;
}

/** What poetics init would write, and what it detected. */
export interface InitPlan {
  /** Set when the repository already has a config: init then changes nothing. */
  existing?: string;
  config: InitConfig;
  /** What decided the adapters, for people to check. */
  detected: { react: string[]; svelte: string[] };
  /** The code found in languages that have an adapter of their own. The config leaves out one whose adapter is not installed. */
  languages: FoundLanguage[];
  /** All the code is in languages whose adapters are not installed: a config without them would only stop init running again. */
  needsAdapter?: boolean;
  /** Whether `.gitignore` needs `.poetics/cache/` added. */
  ignoreCache: boolean;
  /** The snapshot backfill the new config leads to. */
  backfill?: BackfillPlan;
}

const EXCLUDE = ["**/*.test.*", "**/*.spec.*", "**/__tests__/**", "**/*.d.ts", "**/dist/**", "**/build/**", "**/node_modules/**"];

interface Language {
  name: string;
  adapter: CommandAdapterConfig;
  /** Optional dependencies, as neither has a Windows build and npm would refuse to install anything there. */
  install: string;
  /** The folder a package keeps its code in. */
  sources: string;
  extension: string;
  exclude: string[];
}

const LANGUAGES: readonly Language[] = [
  {
    name: "Swift",
    adapter: { name: "swift", command: ["poetics-swift"], include: ["**/*.swift"] },
    install: "npm install --save-optional @poetics/adapter-swift",
    sources: "Sources",
    extension: "swift",
    // Packages' manifests and tests, and code that tools check out or generate beside the project's own.
    exclude: [...EXCLUDE, "**/Package.swift", "**/Package@swift-*.swift", "**/Tests/**", "**/*Tests/**", "**/Pods/**", "**/Carthage/**", "**/DerivedData/**"],
  },
  {
    name: "Rust",
    adapter: { name: "rust", command: ["poetics-rust"], include: ["**/*.rs"] },
    install: "npm install --save-optional @poetics/adapter-rust",
    sources: "src",
    extension: "rs",
    // Files of tests say so in the file that names them (`#[cfg(test)] mod tests;`), which the adapter does not see.
    // Not all of EXCLUDE: `build` and `dist` are ordinary names for a Rust module.
    exclude: ["**/node_modules/**", "**/build.rs", "**/tests/**", "**/tests.rs", "**/*_test.rs", "**/*_tests.rs", "**/benches/**", "**/examples/**", "**/target/**", "**/vendor/**"],
  },
];
const CACHE_LINE = ".poetics/cache/";

/** What `poetics init` would write. Nothing is written until `applyInit`. */
export async function planInit(root: string): Promise<InitPlan> {
  const paths = storePaths(root);
  const packages = packageDirs(root);
  const detected = { react: [] as string[], svelte: [] as string[] };
  for (const dir of packages) {
    const deps = dependenciesOf(root, dir);
    const where = dir === "." ? "package.json" : `${dir}/package.json`;
    if (deps.has("react") || deps.has("next") || deps.has("react-dom")) detected.react.push(where);
    if (deps.has("svelte") || deps.has("@sveltejs/kit")) detected.svelte.push(where);
  }
  const roots = sourceRoots(root, packages);
  const probe = await filesInScope(root, { include: roots.map((r) => `${r}**/*.{tsx,svelte}`), exclude: EXCLUDE });
  const files = [...probe.parseable, ...probe.unsupported];
  if (detected.react.length === 0 && files.some((f) => f.endsWith(".tsx"))) detected.react.push("*.tsx files");
  if (detected.svelte.length === 0 && files.some((f) => f.endsWith(".svelte"))) detected.svelte.push("*.svelte files");

  const adapters: AdapterEntry[] = ["typescript"];
  const extensions = ["ts"];
  if (detected.react.length > 0) {
    adapters.push("react");
    extensions.push("tsx");
  }
  if (detected.svelte.length > 0) {
    adapters.push("svelte");
    extensions.push("svelte");
  }
  const glob = extensions.length === 1 ? "ts" : `{${extensions.join(",")}}`;
  const config: InitConfig = {
    version: 1,
    adapters,
    include: roots.map((r) => `${r}**/*.${glob}`),
    exclude: EXCLUDE,
    policy: { requireRationale: true, agentRationaleNeedsReview: true, allowProvisionalHashes: false },
  };
  const plan: InitPlan = { config, detected, languages: [], ignoreCache: !ignoresCache(root) };
  if (existsSync(paths.config)) {
    plan.existing = ".poetics/config.json";
    return plan;
  }

  for (const language of LANGUAGES) {
    const found = await filesInScope(root, { include: language.adapter.include, exclude: language.exclude });
    const files = [...found.parseable, ...found.unsupported];
    if (files.length > 0) {
      plan.languages.push({ name: language.name, files: files.length, include: includesFor(language, files), installed: adapterRuns(root, language.adapter.command) });
    }
  }
  const read = plan.languages.filter((language) => language.installed);
  if (plan.languages.length > 0) {
    const scripts = await filesInScope(root, config);
    const only = scripts.parseable.length + scripts.unsupported.length === 0;
    plan.needsAdapter = only && read.length === 0;
    if (read.length > 0) {
      const languages = read.map(({ name }) => languageOf(name));
      config.adapters = [...(only ? [] : adapters), ...languages.map((language) => language.adapter)];
      config.include = [...(only ? [] : config.include), ...read.flatMap((language) => language.include)];
      config.exclude = [...new Set([...(only ? [] : EXCLUDE), ...languages.flatMap((language) => language.exclude)])];
    }
  }
  const tsconfig = config.adapters.includes("typescript") ? tsconfigOf(root) : undefined;
  if (tsconfig) config.typescript = { tsconfig };
  plan.backfill = await planBackfill(root, config);
  return plan;
}

function languageOf(name: string): Language {
  return LANGUAGES.find((language) => language.name === name)!;
}

/** Writes the config, ignores the cache and runs the snapshot backfill. Refuses a repository that has a config, or whose code cannot be read until an adapter is installed. */
export async function applyInit(root: string, plan: InitPlan): Promise<number> {
  if (plan.existing) throw new Error(`${plan.existing} already exists; run poetics index or poetics backfill --snapshot instead`);
  if (plan.needsAdapter) throw new Error(formatInitPlan(plan));
  const paths = storePaths(root);
  await mkdir(paths.units, { recursive: true });
  await writeFile(paths.config, `${JSON.stringify({ $schema: "https://raw.githubusercontent.com/Pixerate/poetics/main/schemas/config.schema.json", ...plan.config }, null, 2)}\n`);
  if (plan.ignoreCache) {
    const gitignore = join(root, ".gitignore");
    const before = existsSync(gitignore) ? readFileSync(gitignore, "utf8") : "";
    await appendFile(gitignore, `${before === "" || before.endsWith("\n") ? "" : "\n"}${CACHE_LINE}\n`);
  }
  return plan.backfill ? applyBackfill(root, plan.backfill) : 0;
}

/** The plan for people: what was detected, the config, and the backfill summary. */
export function formatInitPlan(plan: InitPlan, written?: number): string {
  if (plan.existing) return `${plan.existing} already exists, so init changes nothing. Run poetics index to record changes, or poetics backfill --snapshot for exports with no unit.`;
  if (plan.needsAdapter) {
    const found = plan.languages.map(({ name, files }) => `${name} (${files} file(s))`).join(" and ");
    const adapters = plan.languages.length === 1 ? "its adapter is" : "their adapters are";
    return `The code here is ${found}, and ${adapters} not installed, so init changes nothing. Run ${plan.languages.map(({ name }) => languageOf(name).install).join(" and ")}, then poetics init again.`;
  }
  const lines = [
    `Adapters: ${plan.config.adapters.map((adapter) => (typeof adapter === "string" ? adapter : adapter.name)).join(", ")}${plan.detected.react.length ? ` (React from ${plan.detected.react.join(", ")})` : ""}${plan.detected.svelte.length ? ` (Svelte from ${plan.detected.svelte.join(", ")})` : ""}${plan.languages.map((language) => (language.installed ? ` (${language.name} from ${language.files} file(s))` : "")).join("")}`,
    `Include: ${plan.config.include.join(", ")}`,
    ...(plan.config.typescript?.tsconfig ? [`Compiler options from ${plan.config.typescript.tsconfig}`] : []),
    ...(plan.ignoreCache ? [`Adds ${CACHE_LINE} to .gitignore`] : []),
  ];
  const created = plan.backfill?.created.length ?? 0;
  const { high = 0, medium = 0, low = 0 } = plan.backfill?.byConfidence ?? {};
  const backfill = `${created} unit(s) from a snapshot backfill (${high} high, ${medium} medium, ${low} low confidence)`;
  lines.push(
    written === undefined
      ? `Would write .poetics/config.json and ${backfill}. Run with --write to write them; review them with the poetics-backfill skill.`
      : `Wrote .poetics/config.json and ${backfill}.`,
  );
  if (plan.backfill?.notInstalled) lines.push(notInstalledWarning(plan.backfill.notInstalled, Boolean(written)));
  for (const language of plan.languages) if (!language.installed) lines.push(leftOut(language, written !== undefined));
  return lines.join("\n");
}

/** What to do about code whose adapter is missing: easy before the config is written, by hand after it. */
function leftOut(found: FoundLanguage, written: boolean): string {
  const { install, adapter, exclude } = languageOf(found.name);
  const quoted = (globs: readonly string[]) => globs.map((glob) => JSON.stringify(glob)).join(", ");
  const left = `! ${found.files} ${found.name} file(s) ${written ? "were" : "would be"} left out, as their adapter is not installed.`;
  if (!written) return `${left} To record them too, run ${install}, then poetics init again before you add --write.`;
  return [
    `${left} To add them, run ${install}, then in .poetics/config.json add this to "adapters":`,
    `  ${JSON.stringify(adapter)}`,
    `and ${quoted(found.include)} to "include", and ${quoted(exclude.filter((glob) => !EXCLUDE.includes(glob)))} to "exclude". Then run poetics backfill --snapshot --write.`,
  ].join("\n");
}

/** Globs for the folders that hold a language's code: each package's `Sources/` or `src/`, or else the top folder, such as an Xcode target's. */
function includesFor({ sources: folder, extension }: Language, files: readonly string[]): string[] {
  const roots = new Set(
    files.map((file) => {
      const folders = file.split("/").slice(0, -1);
      const sources = folders.indexOf(folder);
      return folders.slice(0, sources === -1 ? 1 : sources + 1).join("/");
    }),
  );
  // A folder without one of its own covers any package inside it.
  for (const root of roots) if ([...roots].some((other) => other !== "" && root.startsWith(`${other}/`))) roots.delete(root);
  // Packages side by side share one glob, so a package added later is covered too.
  const siblings = new Map<string, string[]>();
  for (const root of roots) {
    const parts = root.split("/");
    const parent = parts.length >= 3 ? [...parts.slice(0, -2), "*", folder].join("/") : root;
    siblings.set(parent, [...(siblings.get(parent) ?? []), root]);
  }
  return [...siblings]
    .map(([glob, covered]) => (covered.length > 1 ? glob : covered[0]!))
    .sort()
    .map((path) => (path === "" ? `*.${extension}` : `${path}/**/*.${extension}`));
}

/** The repository root, or each workspace package when it has workspaces. */
function packageDirs(root: string): string[] {
  const patterns = workspacePatterns(root);
  if (patterns.length === 0) return ["."];
  const dirs = new Set<string>(["."]);
  for (const pattern of patterns) for (const dir of expand(root, pattern)) dirs.add(dir);
  return [...dirs];
}

/** Where each package keeps its source: its `src/` when it has one, else the package itself. */
function sourceRoots(root: string, packages: readonly string[]): string[] {
  const patterns = workspacePatterns(root);
  if (patterns.length > 0) {
    return patterns.map((pattern) => {
      const dirs = expand(root, pattern);
      return dirs.length > 0 && dirs.every((dir) => existsSync(join(root, dir, "src"))) ? `${pattern}/src/` : `${pattern}/`;
    });
  }
  return packages.includes(".") && existsSync(join(root, "src")) ? ["src/"] : [""];
}

/** Workspace globs from pnpm-workspace.yaml or package.json `workspaces`. Only literal paths and trailing `/*` are expanded. */
function workspacePatterns(root: string): string[] {
  const pnpm = join(root, "pnpm-workspace.yaml");
  if (existsSync(pnpm)) {
    const lines = readFileSync(pnpm, "utf8").split("\n");
    const start = lines.findIndex((line) => /^packages:\s*$/.test(line));
    const out: string[] = [];
    for (const line of start === -1 ? [] : lines.slice(start + 1)) {
      const item = /^\s+-\s+["']?([^"'#\s]+)["']?/.exec(line);
      if (!item) {
        if (/^\S/.test(line)) break;
        continue;
      }
      if (!item[1]!.startsWith("!")) out.push(item[1]!.replace(/\/$/, ""));
    }
    return out;
  }
  const pkg = readJson(join(root, "package.json")) as { workspaces?: string[] | { packages?: string[] } } | undefined;
  const workspaces = Array.isArray(pkg?.workspaces) ? pkg.workspaces : (pkg?.workspaces?.packages ?? []);
  return workspaces.filter((w) => !w.startsWith("!")).map((w) => w.replace(/\/$/, ""));
}

function expand(root: string, pattern: string): string[] {
  if (!pattern.includes("*")) return existsSync(join(root, pattern, "package.json")) ? [pattern] : [];
  if (!pattern.endsWith("/*") || pattern.slice(0, -2).includes("*")) return [];
  const parent = pattern.slice(0, -2);
  if (!existsSync(join(root, parent))) return [];
  return readdirSync(join(root, parent), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, parent, entry.name, "package.json")))
    .map((entry) => `${parent}/${entry.name}`)
    .sort();
}

function dependenciesOf(root: string, dir: string): Set<string> {
  const pkg = readJson(join(root, dir, "package.json")) as Record<string, Record<string, string> | undefined> | undefined;
  return new Set(["dependencies", "devDependencies", "peerDependencies"].flatMap((field) => Object.keys(pkg?.[field] ?? {})));
}

/** A tsconfig whose compiler options apply to the source: one that is only project references would give none. */
function tsconfigOf(root: string): string | undefined {
  for (const name of ["tsconfig.json", "tsconfig.base.json"]) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    // TypeScript's own reader: comments, trailing commas, and `/*` inside strings such as `"@/*"`.
    const config = ts.parseConfigFileTextToJson(path, readFileSync(path, "utf8")).config as { compilerOptions?: object } | undefined;
    if (config?.compilerOptions && Object.keys(config.compilerOptions).length > 0) return name;
  }
  return undefined;
}

function ignoresCache(root: string): boolean {
  const gitignore = join(root, ".gitignore");
  if (!existsSync(gitignore)) return false;
  return readFileSync(gitignore, "utf8")
    .split("\n")
    .some((line) => [".poetics/cache", ".poetics/cache/", "/.poetics/cache/", ".poetics/"].includes(line.trim()));
}

function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}
