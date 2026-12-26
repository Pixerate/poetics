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

/** What poetics init would write, and what it detected. */
export interface InitPlan {
  /** Set when the repository already has a config: init then changes nothing. */
  existing?: string;
  config: InitConfig;
  /** What decided the adapters, for people to check. */
  detected: { react: string[]; svelte: string[] };
  /** The Swift code found, when there is any. Without its adapter installed, the config leaves Swift out. */
  swift?: { files: number; include: string[]; installed: boolean; /** The repository has no code but Swift. */ only: boolean };
  /** Whether `.gitignore` needs `.poetics/cache/` added. */
  ignoreCache: boolean;
  /** The snapshot backfill the new config leads to. */
  backfill?: BackfillPlan;
}

const EXCLUDE = ["**/*.test.*", "**/*.spec.*", "**/__tests__/**", "**/*.d.ts", "**/dist/**", "**/build/**", "**/node_modules/**"];
// Swift packages' manifests and tests, and code that tools check out or generate beside the project's own.
const SWIFT_EXCLUDE = ["**/Package.swift", "**/Package@swift-*.swift", "**/Tests/**", "**/*Tests/**", "**/Pods/**", "**/Carthage/**", "**/DerivedData/**"];
const SWIFT_ADAPTER: CommandAdapterConfig = { name: "swift", command: ["poetics-swift"], include: ["**/*.swift"] };
// Optional, as it has no Windows build and npm would refuse to install anything there.
const SWIFT_INSTALL = "npm install --save-optional @poetics/adapter-swift";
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
  const plan: InitPlan = { config, detected, ignoreCache: !ignoresCache(root) };
  if (existsSync(paths.config)) {
    plan.existing = ".poetics/config.json";
    return plan;
  }

  const swift = await filesInScope(root, { include: ["**/*.swift"], exclude: [...EXCLUDE, ...SWIFT_EXCLUDE] });
  const swiftFiles = [...swift.parseable, ...swift.unsupported];
  if (swiftFiles.length > 0) {
    const scripts = await filesInScope(root, config);
    const only = scripts.parseable.length + scripts.unsupported.length === 0;
    plan.swift = { files: swiftFiles.length, include: swiftIncludes(swiftFiles), installed: adapterRuns(root, SWIFT_ADAPTER.command), only };
    if (plan.swift.installed) {
      config.adapters = [...(only ? [] : adapters), SWIFT_ADAPTER];
      config.include = [...(only ? [] : config.include), ...plan.swift.include];
      config.exclude = [...EXCLUDE, ...SWIFT_EXCLUDE];
    }
  }
  const tsconfig = config.adapters.includes("typescript") ? tsconfigOf(root) : undefined;
  if (tsconfig) config.typescript = { tsconfig };
  plan.backfill = await planBackfill(root, config);
  return plan;
}

/** Whether init has nothing to write until the Swift adapter is installed: a config without Swift would only stop init running again. */
export function needsSwiftAdapter(plan: InitPlan): boolean {
  return plan.swift !== undefined && plan.swift.only && !plan.swift.installed;
}

/** Writes the config, ignores the cache and runs the snapshot backfill. Refuses a repository that has a config, or whose only code is Swift that cannot be read yet. */
export async function applyInit(root: string, plan: InitPlan): Promise<number> {
  if (plan.existing) throw new Error(`${plan.existing} already exists; run poetics index or poetics backfill --snapshot instead`);
  if (needsSwiftAdapter(plan)) throw new Error(formatInitPlan(plan));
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
  if (needsSwiftAdapter(plan)) return `The code here is Swift (${plan.swift!.files} file(s)), and its adapter is not installed, so init changes nothing. Run ${SWIFT_INSTALL}, then poetics init again.`;
  const lines = [
    `Adapters: ${plan.config.adapters.map((adapter) => (typeof adapter === "string" ? adapter : adapter.name)).join(", ")}${plan.detected.react.length ? ` (React from ${plan.detected.react.join(", ")})` : ""}${plan.detected.svelte.length ? ` (Svelte from ${plan.detected.svelte.join(", ")})` : ""}${plan.swift?.installed ? ` (Swift from ${plan.swift.files} file(s))` : ""}`,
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
  if (plan.swift && !plan.swift.installed) lines.push(swiftLeftOut(plan.swift, written !== undefined));
  return lines.join("\n");
}

/** What to do about Swift code whose adapter is missing: easy before the config is written, by hand after it. */
function swiftLeftOut(swift: NonNullable<InitPlan["swift"]>, written: boolean): string {
  const found = `! ${swift.files} Swift file(s) ${written ? "were" : "would be"} left out, as their adapter is not installed.`;
  if (!written) return `${found} To record them too, run ${SWIFT_INSTALL}, then poetics init again before you add --write.`;
  return [
    `${found} To add them, run ${SWIFT_INSTALL}, then in .poetics/config.json add this to "adapters":`,
    `  ${JSON.stringify(SWIFT_ADAPTER)}`,
    `and ${swift.include.map((glob) => JSON.stringify(glob)).join(", ")} to "include", and ${SWIFT_EXCLUDE.map((glob) => JSON.stringify(glob)).join(", ")} to "exclude". Then run poetics backfill --snapshot --write.`,
  ].join("\n");
}

/** Globs for the folders that hold Swift code: each package's `Sources/`, or else the top folder, such as an Xcode target's. */
function swiftIncludes(files: readonly string[]): string[] {
  const roots = new Set(
    files.map((file) => {
      const folders = file.split("/").slice(0, -1);
      const sources = folders.indexOf("Sources");
      return folders.slice(0, sources === -1 ? 1 : sources + 1).join("/");
    }),
  );
  // Packages side by side share one glob, so a package added later is covered too.
  const siblings = new Map<string, string[]>();
  for (const root of roots) {
    const parts = root.split("/");
    const parent = parts.length >= 3 ? [...parts.slice(0, -2), "*", "Sources"].join("/") : root;
    siblings.set(parent, [...(siblings.get(parent) ?? []), root]);
  }
  return [...siblings]
    .map(([glob, covered]) => (covered.length > 1 ? glob : covered[0]!))
    .sort()
    .map((folder) => (folder === "" ? "*.swift" : `${folder}/**/*.swift`));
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
