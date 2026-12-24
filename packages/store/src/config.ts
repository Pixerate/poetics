import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AdapterEntry, Scope } from "./scope.ts";

export interface CoverageThresholds {
  tracked?: number;
  fresh?: number;
  linkedRationale?: number;
  reviewed?: number;
  tested?: number;
  documented?: number;
}

export interface PoeticsConfig extends Scope {
  /** Which adapters read the code: `typescript`, plus `react` and `svelte` for their components, and command adapters (ADR 0025). */
  adapters?: readonly AdapterEntry[];
  /** The tsconfig whose compiler options the indexer uses, relative to the root. */
  typescript?: { tsconfig?: string };
  store?: { layout?: "flat" | "sharded" };
  /** `backfill.draft.command`: what `poetics backfill --draft` runs to draft rationale; no model is named here (ADR 0017). */
  backfill?: { draft?: { command: readonly string[]; timeoutSeconds?: number } };
  /** `command` is what `poetics test` runs; a change to a file matching `ignore` needs no test (ADR 0042). */
  test?: { command?: readonly string[]; ignore?: readonly string[] };
  /** `requireEvidence`: `poetics verify` fails a changed unit with no fresh passing evidence (ADR 0040). `recheck`: how much of the recorded evidence CI runs again (ADR 0043). */
  policy?: { coverage?: CoverageThresholds; requireEvidence?: boolean; recheck?: { sample?: number; always?: readonly string[] } };
}

export async function readConfig(root: string): Promise<PoeticsConfig> {
  return JSON.parse(await readFile(join(root, ".poetics", "config.json"), "utf8")) as PoeticsConfig;
}
