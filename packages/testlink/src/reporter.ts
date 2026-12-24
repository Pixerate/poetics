import { resolve } from "node:path";
import type { Actor } from "@poetics/core";
import type { Reporter, SerializedError, TestModule, TestRunEndReason, TestSpecification, Vitest } from "vitest/node";
import { outcomesOf, repoPath } from "./outcomes.ts";
import { NotRecorded, findLockfile, findRoot, recordRun, takeSnapshot } from "./record.ts";
import type { Snapshot } from "./record.ts";

export interface EvidenceReporterOptions {
  /** The folder holding `.poetics/`. By default, the nearest at or above Vitest's root. */
  root?: string;
  /** The dependency lockfile, relative to `root`. By default, the one a known package manager wrote there. */
  lockfile?: string;
  /** The agent tool running the tests; without one, the run is a person's. `POETICS_AGENT` overrides it. */
  agent?: string;
  /** The agent's model id. `POETICS_MODEL` overrides it. */
  model?: string;
}

/** Who a run is attributed to. An agent's runs are unreviewed, as its versions are. */
export function actorFrom(options: Pick<EvidenceReporterOptions, "agent" | "model">, env: NodeJS.ProcessEnv): Actor {
  const tool = env["POETICS_AGENT"] || options.agent;
  const model = env["POETICS_MODEL"] || options.model;
  return tool ? { kind: "agent", tool, ...(model ? { model } : {}), reviewed: false } : { kind: "human" };
}

/**
 * Records each `vitest run` as an evidence file in `.poetics/evidence/` (ADR 0040). It only
 * observes: whatever goes wrong here is printed, and the run's own result stands.
 */
export class EvidenceReporter implements Reporter {
  readonly #options: EvidenceReporterOptions;
  #vitest: Vitest | undefined;
  #root: string | undefined;
  #before: Snapshot | undefined;
  #problem: string | undefined;

  constructor(options: EvidenceReporterOptions = {}) {
    this.#options = options;
  }

  onInit(vitest: Vitest): void {
    this.#vitest = vitest;
  }

  /** Vitest waits for this before it loads any test file, so the snapshot is of the code the tests see. */
  async onTestRunStart(specifications: ReadonlyArray<TestSpecification>): Promise<void> {
    this.#before = undefined;
    this.#problem = undefined;
    // Watch mode reruns on every save; a file for each would bury the runs that matter.
    if (this.#vitest!.config.watch) return;
    try {
      const from = this.#vitest!.config.root;
      const root = this.#options.root === undefined ? await findRoot(from) : resolve(from, this.#options.root);
      if (root === undefined) throw new NotRecorded(`no .poetics/config.json at or above ${from}`);
      const lockfile = this.#options.lockfile ?? (await findLockfile(root));
      if (lockfile === undefined) throw new NotRecorded(`no lockfile in ${root}; name it with the lockfile option`);
      this.#root = root;
      this.#before = await takeSnapshot(root, [...new Set(specifications.map((spec) => repoPath(root, spec.moduleId)))], lockfile);
    } catch (error) {
      this.#problem = messageOf(error);
    }
  }

  async onTestRunEnd(modules: ReadonlyArray<TestModule>, unhandledErrors: ReadonlyArray<SerializedError>, reason: TestRunEndReason): Promise<void> {
    const vitest = this.#vitest!;
    if (vitest.config.watch) return;
    try {
      if (this.#problem !== undefined) throw new NotRecorded(this.#problem);
      // Merged reports of earlier runs end without starting.
      if (this.#before === undefined) throw new NotRecorded("the run did not start here, so the code it ran on is unknown");
      if (reason === "interrupted") throw new NotRecorded("the run was interrupted");
      // Vitest fails such a run without saying which test is to blame, so no pass in it can be trusted.
      if (unhandledErrors.length > 0) throw new NotRecorded(`the run had ${unhandledErrors.length} unhandled error(s)`);
      const evidenceDir = process.env["POETICS_EVIDENCE_DIR"];
      const evidence = await recordRun({
        root: this.#root!,
        before: this.#before,
        files: outcomesOf(this.#root!, modules),
        actor: actorFrom(this.#options, process.env),
        runner: { name: "vitest", version: vitest.version },
        runtime: { name: "node", version: process.versions.node },
        ...(evidenceDir ? { evidenceDir } : {}),
      });
      vitest.logger.log(`Poetics: recorded ${evidenceDir || ".poetics/evidence"}/${evidence.id}.json: ${evidence.testFiles.length} test file(s), ${Object.keys(evidence.units).length} unit(s)`);
    } catch (error) {
      vitest.logger.log(`Poetics: evidence not recorded: ${messageOf(error)}`);
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
