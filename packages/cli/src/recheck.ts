// Re-checks recorded test runs in CI (ADR 0040, ADR 0043). A recorded pass is a claim, so a random part of
// them is run again; every other test the change needs is simply run.
import { randomInt } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Evidence, EvidenceTestFile, TestOutcome } from "@poetics/core";
import { createMatcher } from "@poetics/store";
import type { PoeticsConfig } from "@poetics/store";
import { formatAdapterTests, hasTests, planTests, runPlan } from "./testing.ts";
import type { TestPlan } from "./testing.ts";
import { treeHash } from "./tree.ts";
import { readEvidenceRuns } from "./verification.ts";

const DEFAULT_SAMPLE = 0.25;

/** The tests a change needs, by whether a recorded run already shows that they pass. */
export interface RecheckPlan {
  tests: TestPlan;
  /** Test files with no recorded pass on exactly these files, so they are run. */
  unrecorded: string[];
  /** Test files with one that `policy.recheck.always` names, itself or for the changed code they test. */
  always: string[];
  /** The other test files with one. A random part of them is run again. */
  recorded: string[];
  /** How many of `recorded` to run again. */
  sample: number;
}

/** What a re-check ran, and where the results were not as recorded. */
export interface RecheckResult {
  /** Test files run again although a run had recorded them as passing. */
  rechecked: string[];
  /** Test files whose recorded pass was taken as it is. */
  trusted: string[];
  differences: string[];
  /** Whether the runner reported each test's result; it need not when nothing was compared. */
  reported: boolean;
  exitCode: number;
}

/** Sorts the tests a change since `since` needs by whether they must run. */
export async function planRecheck(root: string, since: string, config: PoeticsConfig): Promise<RecheckPlan> {
  const tests = await planTests(root, since, config);
  // Nothing records runs of an adapter's own command, so those tests always run.
  if (tests.files.length === 0) return { tests, unrecorded: [], always: [], recorded: [], sample: 0 };
  const passes = await recordedPasses(root, config);
  const sensitive = createMatcher(config.policy?.recheck?.always ?? []);
  const unrecorded: string[] = [];
  const always: string[] = [];
  const recorded: string[] = [];
  for (const file of tests.files) {
    if (!passes.has(file)) unrecorded.push(file);
    else if ([file, ...(tests.via[file] ?? [])].some((path) => sensitive(path))) always.push(file);
    else recorded.push(file);
  }
  return { tests, unrecorded, always, recorded, sample: Math.ceil(recorded.length * (config.policy?.recheck?.sample ?? DEFAULT_SAMPLE)) };
}

/**
 * The test files that passed in full in the newest run of them on exactly the files there are now. A
 * skipped test is no pass: evidence cannot tell one the file skips from one the run left out.
 */
async function recordedPasses(root: string, config: PoeticsConfig): Promise<Map<string, EvidenceTestFile>> {
  const runs = (await readEvidenceRuns(root)).runs.map((run) => run.evidence).filter((run) => run.tree !== undefined);
  if (runs.length === 0) return new Map();
  const now = await treeHash(root, config);
  const newest = new Map<string, EvidenceTestFile>();
  for (const run of runs) {
    if (run.tree !== now) continue;
    for (const ran of run.testFiles) if (!newest.has(ran.file)) newest.set(ran.file, ran);
  }
  return new Map([...newest].filter(([, ran]) => ran.tests.every((test) => test.outcome === "passed")));
}

/** Picks `count` of `items` at random, from a source nobody could predict before the re-check ran. */
export function pickRandom(items: readonly string[], count: number, random: (max: number) => number = randomInt): string[] {
  const left = [...items];
  const picked: string[] = [];
  while (picked.length < count && left.length > 0) picked.push(...left.splice(random(left.length), 1));
  return picked.sort();
}

/**
 * Runs what the plan needs and a random sample of the rest, and compares each test that
 * had a recorded pass. The run's own evidence goes to a temporary folder, not into the store.
 */
export async function recheck(root: string, plan: RecheckPlan, config: PoeticsConfig, options: { quiet?: boolean; onSample?: (files: string[]) => void } = {}): Promise<RecheckResult> {
  const sampled = pickRandom(plan.recorded, plan.sample);
  options.onSample?.(sampled);
  const rechecked = [...plan.always, ...sampled].sort();
  // Read before the tests run, so that nothing they do can change what was recorded.
  const passes = rechecked.length > 0 ? await recordedPasses(root, config) : new Map<string, EvidenceTestFile>();
  const dir = await mkdtemp(join(tmpdir(), "poetics-recheck-"));
  try {
    const files = plan.tests.whole.length > 0 ? [] : [...plan.unrecorded, ...rechecked].sort();
    const exitCode = await runPlan(root, config, { files, whole: plan.tests.whole, adapters: plan.tests.adapters }, { quiet: options.quiet ?? false, env: { POETICS_EVIDENCE_DIR: dir } });
    const reports = rechecked.length > 0 ? (await readEvidenceRuns(root, dir)).runs.map((run) => run.evidence) : [];
    return {
      rechecked,
      trusted: plan.recorded.filter((file) => !sampled.includes(file)),
      differences: reports.length > 0 ? rechecked.flatMap((file) => differencesIn(passes.get(file)!, reports)) : [],
      reported: rechecked.length === 0 || reports.length > 0,
      exitCode,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Where a test file's results are not the pass that was recorded, one line each. */
export function differencesIn(recorded: EvidenceTestFile, reports: readonly Evidence[]): string[] {
  const now = new Map<string, Set<TestOutcome>>();
  for (const { name, outcome } of reports.flatMap((run) => run.testFiles.filter((ran) => ran.file === recorded.file).flatMap((ran) => ran.tests))) {
    now.set(name, (now.get(name) ?? new Set()).add(outcome));
  }
  const names = new Set([...recorded.tests.map((test) => test.name), ...now.keys()]);
  const claimed = new Set(recorded.tests.map((test) => test.name));
  return [...names].flatMap((name) => {
    const outcomes = now.get(name);
    const was = claimed.has(name) ? "recorded as passed" : "not in the recorded run";
    if (outcomes === undefined) return [`${recorded.file}: ${name}: ${was}, but did not run`];
    const bad = (["failed", "skipped"] as const).find((outcome) => outcomes.has(outcome));
    return bad ? [`${recorded.file}: ${name}: ${was}, but ${bad} here`] : [];
  });
}

/** Whether the plan leaves anything to run. */
export function needsRun(plan: RecheckPlan): boolean {
  return plan.tests.whole.length + plan.tests.adapters.length + plan.unrecorded.length + plan.always.length + plan.sample > 0;
}

export function formatRecheckPlan(plan: RecheckPlan, since: string): string {
  const { tests, unrecorded, always, recorded, sample } = plan;
  const head = `Poetics evidence recheck since ${since} (${tests.base.slice(0, 7)})`;
  const adapters = formatAdapterTests(tests.adapters);
  if (tests.whole.length > 0) return [`${head}. The whole suite is needed:`, ...tests.whole.map((reason) => `  ${reason}`), ...adapters].join("\n");
  if (!hasTests(tests)) return `${head}. No tests to run.`;
  if (tests.files.length === 0) return [`${head}.`, ...adapters].join("\n");
  const list = (title: string, files: readonly string[]) => (files.length > 0 ? [title, ...files.map((file) => `  ${file}`)] : []);
  return [
    `${head}: the change needs ${tests.files.length} test file(s).`,
    ...list(`${unrecorded.length} with no recorded pass on exactly these files, to run:`, unrecorded),
    ...list(`${always.length} recorded as passing that policy.recheck.always names, to run again:`, always),
    ...list(`${recorded.length} recorded as passing, ${sample} of them to run again, chosen at random:`, recorded),
    ...(tests.unresolvedElsewhere > 0 ? [`${tests.unresolvedElsewhere} other unit(s) have uses the indexer could not resolve; any that call this code are not covered.`] : []),
    ...adapters,
  ].join("\n");
}

export function formatRecheckResult({ rechecked, trusted, differences, exitCode }: RecheckResult): string {
  const lines = differences.length > 0 ? ["Results that are not as recorded:", ...differences.map((line) => `  ${line}`)] : [];
  if (exitCode !== 0) lines.push(`The tests failed (exit code ${exitCode}).`);
  if (lines.length === 0) lines.push(`Passed. ${rechecked.length} recorded test file(s) run again with the same results; ${trusted.length} taken as recorded.`);
  return lines.join("\n");
}
