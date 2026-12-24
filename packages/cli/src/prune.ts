// Deletes evidence that says nothing about the code any more (ADR 0040). Evidence is the one part of
// .poetics/ that is not history, so it may go.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { parseUnit, readUnitFiles, storePaths } from "@poetics/store";
import { codeView } from "./code.ts";
import { currentHashes, isStale, readEvidenceRuns } from "./verification.ts";

/** Which evidence files are stale. Paths are relative to the root, sorted. */
export interface PrunePlan {
  stale: string[];
  kept: number;
  /** Files that are not valid evidence. They are left for poetics verify to report, as nothing says what they were. */
  invalid: string[];
  /** Live units with no code where the store records it. While there are any, a run of moved code only looks stale. */
  unplaced: string[];
}

/** Finds the stale evidence, by the rule poetics verify warns with. */
export async function planPrune(root: string): Promise<PrunePlan> {
  const { runs, invalid } = await readEvidenceRuns(root);
  if (runs.length === 0) return { stale: [], kept: 0, invalid, unplaced: [] };
  const units = (await readUnitFiles(storePaths(root))).map(parseUnit);
  const view = await codeView(root, units);
  const now = currentHashes(root, view);
  const stale = runs.filter(({ evidence }) => isStale(evidence, now)).map(({ file }) => file);
  const missing = new Set(view.missing);
  return {
    stale: stale.sort(),
    kept: runs.length - stale.length,
    invalid,
    unplaced: units.filter((unit) => missing.has(unit.uid)).map((unit) => `${unit.location.file}#${unit.name}`).sort(),
  };
}

/** Deletes the plan's stale files, and returns how many. Refuses while any unit is unplaced. */
export async function applyPrune(root: string, plan: PrunePlan): Promise<number> {
  if (plan.stale.length > 0 && plan.unplaced.length > 0) throw new Error(unplacedMessage(plan));
  for (const file of plan.stale) await rm(join(root, file), { force: true });
  return plan.stale.length;
}

function unplacedMessage({ unplaced }: PrunePlan): string {
  const more = unplaced.length > 3 ? ` and ${unplaced.length - 3} more` : "";
  return `No evidence can be deleted yet: ${unplaced.slice(0, 3).join(", ")}${more} moved or went since the last poetics index, so runs that cover that code only look stale. Run poetics index --write first`;
}

export function formatPrune(plan: PrunePlan, deleted?: number): string {
  const lines = plan.stale.map((file) => `${deleted === undefined ? "would delete" : "deleted"}: ${file}`);
  for (const file of plan.invalid) lines.push(`left, not valid evidence (see poetics verify): ${file}`);
  if (deleted === undefined && plan.stale.length > 0 && plan.unplaced.length > 0) lines.push(unplacedMessage(plan));
  lines.push(`${deleted === undefined ? "Would delete" : "Deleted"} ${plan.stale.length} stale evidence file(s); ${plan.kept} still current.`);
  return lines.join("\n");
}
