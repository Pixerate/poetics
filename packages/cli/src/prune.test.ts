import { readdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Unit } from "@poetics/core";
import { codeView } from "./code.ts";
import { applyPrune, formatPrune, planPrune } from "./prune.ts";
import { FN_A, SCOPE, makeGitRepo, unitFor, write } from "./test-helpers.ts";
import { currentHashes } from "./verification.ts";

const UID = "01JB8K0000000000000000000A";
const OLD = "01JB8K0000000000000000001A";
const NEW = "01JB8K0000000000000000002A";
const file = (id: string) => `.poetics/evidence/${id}.json`;

async function repo(): Promise<string> {
  const root = await makeGitRepo(UID);
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], ...SCOPE }));
  await write(root, "pnpm-lock.yaml", "lock\n");
  return root;
}

/** Records a run of a's linked test against the code as it is. */
async function record(root: string, id: string): Promise<void> {
  const units: Unit[] = [unitFor(UID, "a", FN_A)];
  const now = currentHashes(root, await codeView(root, units));
  const closureHash = now.closures.get(UID)!;
  await write(
    root,
    file(id),
    JSON.stringify({
      id,
      actor: { kind: "human" },
      runner: { name: "vitest", version: "5.0.0" },
      runtime: { name: "node", version: "24.15.0" },
      lockfile: { file: "pnpm-lock.yaml", hash: now.fileHashOf("pnpm-lock.yaml") },
      testFiles: [{ file: "src/a.test.ts", hash: now.fileHashOf("src/a.test.ts"), tests: [{ name: "works", outcome: "passed" }] }],
      units: { [UID]: { contentHash: closureHash, closureHash } },
    }),
  );
}
const left = (root: string) => readdir(join(root, ".poetics/evidence"));

describe("planPrune and applyPrune", () => {
  it("finds nothing in a store with no evidence", async () => {
    const plan = await planPrune(await repo());
    expect(plan).toEqual({ stale: [], kept: 0, invalid: [], unplaced: [] });
    expect(formatPrune(plan)).toBe("Would delete 0 stale evidence file(s); 0 still current.");
  });

  it("deletes the runs of code that has changed, and keeps current ones and invalid files", async () => {
    const root = await repo();
    await record(root, OLD);
    await write(root, "src/a.ts", FN_A.replace("1", "2"));
    await record(root, NEW);
    await write(root, ".poetics/evidence/broken.json", "{");
    const plan = await planPrune(root);
    expect(plan).toEqual({ stale: [file(OLD)], kept: 1, invalid: [".poetics/evidence/broken.json"], unplaced: [] });
    expect(await left(root)).toHaveLength(3);
    expect(formatPrune(plan)).toBe(
      `would delete: ${file(OLD)}\nleft, not valid evidence (see poetics verify): .poetics/evidence/broken.json\nWould delete 1 stale evidence file(s); 1 still current.`,
    );
    expect(await applyPrune(root, plan)).toBe(1);
    expect((await left(root)).sort()).toEqual([`${NEW}.json`, "broken.json"]);
  });

  it("deletes a run whose lockfile changed, by the file it is in even when that is not its id", async () => {
    const root = await repo();
    await record(root, OLD);
    await rename(join(root, file(OLD)), join(root, file("renamed")));
    await write(root, "pnpm-lock.yaml", "newer\n");
    const plan = await planPrune(root);
    expect(plan.stale).toEqual([file("renamed")]);
    await applyPrune(root, plan);
    expect(await left(root)).toEqual([]);
  });

  it("refuses while code has moved without being indexed, since its runs only look stale", async () => {
    const root = await repo();
    await record(root, OLD);
    await rename(join(root, "src/a.ts"), join(root, "src/moved.ts"));
    const plan = await planPrune(root);
    expect(plan).toMatchObject({ stale: [file(OLD)], unplaced: ["src/a.ts#a"] });
    expect(formatPrune(plan)).toContain("Run poetics index --write first");
    await expect(applyPrune(root, plan)).rejects.toThrow(/^No evidence can be deleted yet: src\/a\.ts#a moved or went/);
    expect(await left(root)).toEqual([`${OLD}.json`]);
  });
});
