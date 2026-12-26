import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PoeticsConfig } from "@poetics/store";
import { FN_A, SCOPE, makeGitRepo, runGit, write } from "./test-helpers.ts";
import { affectsNoTest, isTestFile, mayHoldTests, testsChanged, treeHash } from "./tree.ts";

const UID = "01JB8K0000000000000000000A";
const CONFIG: PoeticsConfig = { ...SCOPE, adapters: ["typescript"] };

describe("isTestFile and affectsNoTest", () => {
  it("know a test by its name, and what no test can depend on", () => {
    expect(["a.test.ts", "a.spec.mjs", "a.ts", "test.ts"].map(isTestFile)).toEqual([true, true, false, false]);
    expect(["Tests/CartTests.swift", "AppTests/Cart/CartSpec.swift", "Packages/A/Tests/ATests/CartTest.swift"].map(isTestFile)).toEqual([true, true, true]);
    // An app's own code, and a helper that holds no tests.
    expect(["App/SpeedTest.swift", "Tests/ATests/MockCart.swift", "Contests/Test.txt"].map(isTestFile)).toEqual([false, false, false]);
    expect(["tests/cart.rs", "crates/a/tests/cart/main.rs", "src/cart/tests.rs", "src/cart_test.rs"].map(isTestFile)).toEqual([true, true, true, true]);
    // A module the tests share, and code that only sounds like a test.
    expect(["tests/common/mod.rs", "src/contests.rs", "src/latest.rs"].map(isTestFile)).toEqual([false, false, false]);
    const skip = affectsNoTest(CONFIG);
    expect(["README.md", ".poetics/units/x.json", ".poetics/config.json", "src/a.ts", "fixtures/a.json"].map(skip)).toEqual([true, true, false, false, false]);
    const custom = affectsNoTest({ ...CONFIG, test: { ignore: ["fixtures/**", "src/**"] } });
    expect(["README.md", "fixtures/a.json", "src/a.ts", "src/a.test.ts"].map(custom)).toEqual([false, true, false, false]);
  });
});

describe("tests in a file of code", () => {
  it("may be in a Rust file that has a test attribute, and in no other language's", () => {
    expect([["a.rs", "#[tokio::test]"], ["a.rs", "#[cfg(test)]"], ["a.rs", "fn test() {}"], ["a.ts", "#[test]"]].map(([path, text]) => mayHoldTests(path!, text!))).toEqual([true, true, false, false]);
  });

  it("changed only when their module did", () => {
    const file = (code: string, test: string) => `${code}\n#[cfg(test)]\nmod tests {\n    ${test}\n}\n`;
    expect(testsChanged("a.rs", file("fn a() {}", "x"), file("fn a() { b() }", "x"))).toBe(false);
    expect(testsChanged("a.rs", file("fn a() {}", "x"), file("fn a() {}", "y"))).toBe(true);
    expect(testsChanged("a.rs", "fn a() {}", file("fn a() {}", "x"))).toBe(true);
    expect(testsChanged("a.rs", file("fn a() {}", "x").replace("mod", "#[allow(dead_code)]\npub(crate) mod"), file("", "x").replace("mod", "#[allow(dead_code)]\npub(crate) mod"))).toBe(false);
    // Tests outside a module cannot be told apart, a new file has only new tests, and other languages' files hold nothing else.
    expect(testsChanged("a.rs", "#[test]\nfn a() {}", "#[test]\nfn a() {}\n")).toBe(true);
    expect(testsChanged("a.rs", undefined, "")).toBe(true);
    expect(testsChanged("a.test.ts", "", "")).toBe(true);
  });
});

describe("treeHash", () => {
  it("changes with any file that may affect a test, committed or not, and with nothing else", async () => {
    const root = await makeGitRepo(UID);
    const first = await treeHash(root, CONFIG);
    expect(first).toMatch(/^b3:/);
    await write(root, "README.md", "x\n");
    await write(root, ".poetics/evidence/x.json", "{}\n");
    expect(await treeHash(root, CONFIG)).toBe(first);

    const seen = new Set([first]);
    const differs = async () => {
      const hash = await treeHash(root, CONFIG);
      expect(seen.has(hash)).toBe(false);
      seen.add(hash);
    };
    // Private code is in no unit's hash.
    await write(root, "src/a.ts", `const hidden = 1;\n${FN_A}\n`);
    await differs();
    await write(root, "fixtures/new.json", "{}\n");
    await differs();
    const before = await treeHash(root, CONFIG);
    runGit(root, "add", "-A");
    runGit(root, "commit", "-q", "-m", "same files");
    expect(await treeHash(root, CONFIG)).toBe(before);
    await rm(join(root, "src/a.test.ts"));
    await differs();
  });

  it("tells binary files, links and executables apart", async () => {
    const root = await makeGitRepo(UID);
    await writeFile(join(root, "data.bin"), Buffer.from([0xff]));
    const one = await treeHash(root, CONFIG);
    await writeFile(join(root, "data.bin"), Buffer.from([0xfe]));
    const two = await treeHash(root, CONFIG);
    await chmod(join(root, "data.bin"), 0o755);
    const three = await treeHash(root, CONFIG);
    await rm(join(root, "data.bin"));
    await symlink("src", join(root, "data.bin"));
    expect(new Set([one, two, three, await treeHash(root, CONFIG)]).size).toBe(4);
  });

  it("is unknown outside a git repository, or with a repository inside", async () => {
    expect(await treeHash(await mkdtemp(join(tmpdir(), "poetics-nogit-")), CONFIG)).toBeUndefined();
    const root = await makeGitRepo(UID);
    runGit(root, "clone", "-q", ".", "inner");
    expect(await treeHash(root, CONFIG)).toBeUndefined();
  });
});
