// One hash of every file that may decide a test's result (ADR 0043). A unit's hashes leave out private
// code, constants and fixtures, so on their own they cannot show that a recorded pass still holds.
import { execFileSync } from "node:child_process";
import { lstat, readFile, readlink } from "node:fs/promises";
import { join } from "node:path";
import { fileHash } from "@poetics/core";
import type { Hash } from "@poetics/core";
import { createMatcher } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
// The folder counts too: `SpeedTest.swift` may be an app's own code, and a test target holds helpers beside its tests.
const SWIFT_TEST_FILE = /(^|\/)[^/]*Tests\/(.*\/)?[^/]*(Test|Spec)s?\.swift$/;
// Cargo builds each file in a `tests` folder, or its `main.rs`, as a test. The rest are modules of tests by convention.
const RUST_TEST_FILE = /(^|\/)(tests\/([^/]+\/main|[^/]+)|tests|[^/]+_tests?)\.rs$/;
const RUST_TEST_MODULE = /^[ \t]*#\[cfg\((all\()?test\b.*\n([ \t]*#\[.*\n)*[ \t]*(pub\S* )?mod \w+ *\{/m;
const DEFAULT_IGNORE = ["**/*.md"];
const AT_ONCE = 64;

/** Whether a file is a test by its name, and for Swift and Rust by its folder. */
export function isTestFile(path: string): boolean {
  return TEST_FILE.test(path) || SWIFT_TEST_FILE.test(path) || RUST_TEST_FILE.test(path);
}

/** Whether a file may hold tests beside its code, as Rust's do. Its adapter says whether it does (ADR 0058). */
export function mayHoldTests(path: string, text: string): boolean {
  return path.endsWith(".rs") && /#\[[^\]]*test/.test(text);
}

/** Whether the tests in a file changed between two texts of it. Only a Rust test module can be told from the code around it. */
export function testsChanged(path: string, before: string | undefined, after: string | undefined): boolean {
  if (!path.endsWith(".rs") || before === undefined || after === undefined) return true;
  const [was, is] = [before, after].map((text) => {
    const at = text.search(RUST_TEST_MODULE);
    return at === -1 ? undefined : text.slice(at);
  });
  return was === undefined || was !== is;
}

/** Whether a file affects no test: what `test.ignore` names, and the store's own records, but not its config. */
export function affectsNoTest(config: PoeticsConfig): (path: string) => boolean {
  const ignored = createMatcher(config.test?.ignore ?? DEFAULT_IGNORE);
  const inScope = createMatcher(config.include, config.exclude ?? []);
  return (path) => {
    if (inScope(path) || isTestFile(path)) return false;
    return path.startsWith(".poetics/") ? path !== ".poetics/config.json" : ignored(path);
  };
}

/**
 * Hashes the names and contents of every file git tracks or would add, except those that affect no test.
 * Undefined when that cannot be known: outside a git repository, or with a submodule.
 */
export async function treeHash(root: string, config: PoeticsConfig): Promise<Hash | undefined> {
  let listed: string;
  try {
    // Its stderr is dropped: a project outside git is no error here.
    listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return undefined;
  }
  const skip = affectsNoTest(config);
  const files = [...new Set(listed.split("\0"))].filter((path) => path !== "" && !skip(path)).sort();
  const lines: string[] = [];
  for (let i = 0; i < files.length; i += AT_ONCE) {
    const batch = await Promise.all(files.slice(i, i + AT_ONCE).map((path) => entryOf(root, path)));
    if (batch.includes(undefined)) return undefined;
    lines.push(...batch.filter((line): line is string => line !== undefined && line !== ""));
  }
  return fileHash(lines.join("\n"));
}

/** A file's line in the tree: empty when it was deleted, undefined when it is not a file. */
async function entryOf(root: string, path: string): Promise<string | undefined> {
  const at = join(root, path);
  try {
    const stat = await lstat(at);
    if (stat.isDirectory()) return undefined;
    // latin1 keeps every byte, where utf8 would read different binary files as the same text.
    const [type, text] = stat.isSymbolicLink() ? ["link", await readlink(at)] : [stat.mode & 0o100 ? "exec" : "file", await readFile(at, "latin1")];
    return JSON.stringify([path, type, fileHash(text!)]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}
