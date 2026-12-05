import type { Unit } from "./types.ts";

/**
 * Whether a unit's interface changed after the version its docs were written
 * against (ADR 0035). Without `docsAgainst` the docs' version is unknown, so
 * they are not called outdated; nor are docs set at the latest version.
 */
export function docsOutdated(unit: Pick<Unit, "docs" | "docsAgainst" | "versions">): boolean {
  if (unit.docs === undefined || unit.docsAgainst === undefined) return false;
  // A revert can repeat a content hash (ADR 0032); the docs were written against the latest version carrying it.
  const at = unit.versions.findLastIndex((version) => version.contentHash === unit.docsAgainst);
  if (at < 0) return false;
  return unit.versions.slice(at + 1).some((version) => version.change === "interface");
}
