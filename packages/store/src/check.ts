import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { isOpenItem, isProvisional, isRemoved } from "@poetics/core";
import type { Evidence, Note, Unit } from "@poetics/core";
import { readEvidenceFiles, readNoteFiles, readUnitFiles } from "./json-store.ts";
import type { StorePaths } from "./paths.ts";
import type { StoreValidator } from "./schemas.ts";

export interface Problem {
  severity: "error" | "warning";
  file: string;
  message: string;
}

export interface CheckResult {
  units: number;
  notes: number;
  evidence: number;
  problems: Problem[];
}

/**
 * Validates the whole store: config, lock, every unit file, note and
 * evidence file against their JSON Schemas, then the rules a schema cannot express (ids
 * match filenames, version chains are intact, references point at real units,
 * notes and files, and notes and evidence are flagged when their units have moved on).
 * Removed units keep their files but need not point at code that still exists.
 */
export async function checkStore(paths: StorePaths, validator: StoreValidator): Promise<CheckResult> {
  const problems: Problem[] = [];
  const error = (file: string, message: string) => problems.push({ severity: "error", file, message });
  const warning = (file: string, message: string) => problems.push({ severity: "warning", file, message });

  const config = await readJsonIfPresent(paths.config);
  if (config === undefined) {
    error(".poetics/config.json", "missing");
  } else if (config instanceof Error) {
    error(".poetics/config.json", config.message);
  } else {
    for (const message of validator.config(config).errors) error(".poetics/config.json", message);
  }
  const allowProvisional = (config as { policy?: { allowProvisionalHashes?: boolean } } | undefined)?.policy
    ?.allowProvisionalHashes;

  const lock = await readJsonIfPresent(paths.lock);
  if (lock instanceof Error) error(".poetics/poetics.lock", lock.message);
  else if (lock !== undefined) for (const message of validator.lock(lock).errors) error(".poetics/poetics.lock", message);

  const units = new Map<string, { unit: Unit; file: string }>();
  for (const file of await readUnitFiles(paths)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.raw);
    } catch (cause) {
      error(file.relativePath, `invalid JSON: ${(cause as Error).message}`);
      continue;
    }
    const result = validator.unit(parsed);
    if (!result.valid) {
      for (const message of result.errors) error(file.relativePath, message);
      continue;
    }
    const unit = parsed as Unit;
    if (basename(file.path, ".json") !== unit.uid) {
      error(file.relativePath, `filename does not match uid ${unit.uid}`);
    }
    if (units.has(unit.uid)) {
      error(file.relativePath, `duplicate uid, also in ${units.get(unit.uid)!.file}`);
      continue;
    }
    units.set(unit.uid, { unit, file: file.relativePath });
  }

  for (const { unit, file } of units.values()) {
    checkVersions(unit, file, error, allowProvisional);
    checkPrehistory(unit, file, error);
    const removed = isRemoved(unit);
    if (!removed && !(await exists(join(paths.root, unit.location.file)))) {
      error(file, `location.file ${unit.location.file} does not exist`);
    }
    if (unit.owner !== undefined && !units.has(unit.owner)) error(file, `owner ${unit.owner} is not a known unit`);
    for (const version of unit.versions) {
      for (const dep of Object.keys(version.deps ?? {})) {
        if (!units.has(dep)) error(file, `dependency ${dep} is not a known unit`);
      }
    }
    if (!removed) {
      for (const dep of Object.keys(unit.versions.at(-1)?.deps ?? {})) {
        const target = units.get(dep)?.unit;
        if (target && isRemoved(target)) warning(file, `depends on ${target.name} (${dep}), which has been removed; stop using it, or record a version that says why it stays`);
      }
    }
    for (const entry of unit.lineage ?? []) {
      for (const uid of entry.uids ?? []) if (!units.has(uid)) warning(file, `lineage refers to unknown unit ${uid}`);
    }
    if (unit.docsAgainst !== undefined && !unit.versions.some((version) => version.contentHash === unit.docsAgainst)) {
      error(file, `docsAgainst ${unit.docsAgainst} is not the contentHash of any of its versions`);
    }
    for (const test of removed ? [] : (unit.tests ?? [])) {
      if (!(await exists(join(paths.root, test.file)))) error(file, `linked test ${test.file} does not exist`);
    }
  }

  if (lock && !(lock instanceof Error)) {
    for (const uid of Object.keys((lock as { pins?: object }).pins ?? {})) {
      if (!units.has(uid)) error(".poetics/poetics.lock", `pin for unknown unit ${uid}`);
    }
  }

  const notes = await checkNotes(paths, validator, units, error, warning);

  const evidence = await checkEvidence(paths, validator, units, error, warning);

  return { units: units.size, notes, evidence, problems };
}

/**
 * Evidence is not history (ADR 0040), so a record that matches no current code, its units changed,
 * removed or unknown here, is stale and safe to delete, never an error. Only content hashes are
 * compared: closure, test file and lockfile hashes need the code itself, which the store does not read.
 */
async function checkEvidence(
  paths: StorePaths,
  validator: StoreValidator,
  units: ReadonlyMap<string, { unit: Unit }>,
  error: (file: string, message: string) => void,
  warning: (file: string, message: string) => void,
): Promise<number> {
  const seen = new Map<string, string>();
  for (const file of await readEvidenceFiles(paths)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.raw);
    } catch (cause) {
      error(file.relativePath, `invalid JSON: ${(cause as Error).message}`);
      continue;
    }
    const result = validator.evidence(parsed);
    if (!result.valid) {
      for (const message of result.errors) error(file.relativePath, message);
      continue;
    }
    const evidence = parsed as Evidence;
    if (basename(file.path, ".json") !== evidence.id) error(file.relativePath, `filename does not match id ${evidence.id}`);
    if (seen.has(evidence.id)) {
      error(file.relativePath, `duplicate evidence id, also in ${seen.get(evidence.id)!}`);
      continue;
    }
    seen.set(evidence.id, file.relativePath);

    const testFiles = evidence.testFiles.map((test) => test.file);
    for (const repeated of new Set(testFiles.filter((name, i) => testFiles.indexOf(name) !== i))) {
      error(file.relativePath, `lists test file ${repeated} more than once`);
    }
    const current = Object.entries(evidence.units).some(([uid, ran]) => units.get(uid)?.unit.versions.at(-1)?.contentHash === ran.contentHash);
    if (!current) warning(file.relativePath, "stale: every unit it covers has changed since, or is not in the store; delete it with poetics evidence prune --write, or run the tests again");
  }
  return seen.size;
}

async function checkNotes(
  paths: StorePaths,
  validator: StoreValidator,
  units: ReadonlyMap<string, { unit: Unit }>,
  error: (file: string, message: string) => void,
  warning: (file: string, message: string) => void,
): Promise<number> {
  const notes = new Map<string, { note: Note; file: string }>();
  for (const file of await readNoteFiles(paths)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.raw);
    } catch (cause) {
      error(file.relativePath, `invalid JSON: ${(cause as Error).message}`);
      continue;
    }
    const result = validator.note(parsed);
    if (!result.valid) {
      for (const message of result.errors) error(file.relativePath, message);
      continue;
    }
    const note = parsed as Note;
    if (basename(file.path, ".json") !== note.id) error(file.relativePath, `filename does not match id ${note.id}`);
    if (notes.has(note.id)) {
      error(file.relativePath, `duplicate note id, also in ${notes.get(note.id)!.file}`);
      continue;
    }
    notes.set(note.id, { note, file: file.relativePath });
  }

  for (const { note, file } of notes.values()) {
    // An open item that is about no unit, path, dependency or command belongs in an issue, not the store (ADR 0012).
    const anchors = note.anchors;
    const anchored = [anchors.units, anchors.paths, anchors.dependencies, anchors.commands].some((list) => (list?.length ?? 0) > 0);
    if (isOpenItem(note) && !anchored) error(file, `a ${note.kind} note needs at least one anchor; one about nothing in the code belongs in an issue`);
    for (const anchor of note.anchors.units ?? []) {
      const unit = units.get(anchor.uid)?.unit;
      if (!unit) {
        error(file, `anchored unit ${anchor.uid} is not a known unit`);
        continue;
      }
      if (note.status === "active" && anchor.observedAt !== undefined && changedSince(unit, anchor.observedAt)) {
        warning(file, `${unit.name} has changed since this note was confirmed; re-check it and update observedAt`);
      }
    }
    for (const path of note.anchors.paths ?? []) {
      if (!(await exists(join(paths.root, path)))) error(file, `anchored path ${path} does not exist`);
    }
    if (note.check?.kind === "test" || note.check?.kind === "config") {
      if (!(await exists(join(paths.root, note.check.ref)))) error(file, `check file ${note.check.ref} does not exist`);
    }
    if (note.supersededBy !== undefined) {
      if (!notes.has(note.supersededBy)) error(file, `supersededBy ${note.supersededBy} is not a known note`);
      else if (note.supersededBy === note.id) error(file, "a note cannot supersede itself");
    }
  }
  return notes.size;
}

/**
 * Whether the unit has a version after `hash` that changed code. A rehash re-records the same code (ADR 0014),
 * and the latest version with that hash counts, since code reverted to it is that code again (ADR 0032).
 */
function changedSince(unit: Unit, hash: string): boolean {
  const at = unit.versions.findLastIndex((version) => version.contentHash === hash);
  return at === -1 || unit.versions.slice(at + 1).some((version) => version.change !== "rehash");
}

/**
 * Prehistory is reconstructed, so every entry says it was inferred. It is a
 * chain of its own: `created` first and only first (ADR 0011 amends ADR 0010),
 * each parent the one before, and never a removal, which belongs to `versions`.
 */
function checkPrehistory(unit: Unit, file: string, error: (file: string, message: string) => void): void {
  const prehistory = unit.prehistory ?? [];
  prehistory.forEach((version, i) => {
    const at = `prehistory[${i}]`;
    // A revert to earlier code repeats an earlier hash; only the one straight before it means no change (ADR 0032).
    if (i > 0 && version.contentHash === prehistory[i - 1]!.contentHash) error(file, `${at} repeats contentHash ${version.contentHash}`);
    const expectedParent = i === 0 ? null : prehistory[i - 1]!.contentHash;
    if ((version.parent ?? null) !== expectedParent) error(file, `${at}.parent should be ${expectedParent ?? "null"}`);
    if ((i === 0) !== (version.change === "created")) error(file, i === 0 ? `${at}.change must be "created"` : `${at}.change cannot be "created"`);
    if (version.change === "removed" || version.change === "rehash") error(file, `${at} cannot be "${version.change}"; prehistory only reconstructs changes to code`);
    if (version.inferred === undefined) error(file, `${at} has no inferred record; prehistory is always reconstructed`);
    if (version.commit === undefined) error(file, `${at} has no commit; prehistory is joined to versions by commit`);
  });
}

function checkVersions(
  unit: Unit,
  file: string,
  error: (file: string, message: string) => void,
  allowProvisional: boolean | undefined,
): void {
  unit.versions.forEach((version, i) => {
    const at = `versions[${i}]`;
    const previous = i > 0 ? unit.versions[i - 1]! : undefined;
    // A rehash after an adapter rule change re-records its parent's code, so it repeats that one hash (ADR 0024).
    const rulesRehash = version.change === "rehash" && previous !== undefined && version.contentHash === previous.contentHash;
    // A revert to earlier code repeats an earlier hash, which is a real change; repeating the version before is not (ADR 0032).
    if (previous !== undefined && version.contentHash === previous.contentHash && !rulesRehash) error(file, `${at} repeats contentHash ${version.contentHash}`);

    const expectedParent = i === 0 ? null : unit.versions[i - 1]!.contentHash;
    if ((version.parent ?? null) !== expectedParent) {
      error(file, `${at}.parent should be ${expectedParent ?? "null"}`);
    }
    if ((i === 0) !== (version.change === "created")) {
      error(file, i === 0 ? `${at}.change must be "created"` : `${at}.change cannot be "created"`);
    }
    if (version.change === "removed" && i !== unit.versions.length - 1) {
      error(file, `${at} is "removed" but versions follow it; a removed unit gets no more versions`);
    }

    const hashes = [version.contentHash, version.interfaceHash, version.closureHash].filter((h) => h !== undefined);
    const provisional = hashes.some(isProvisional);
    if (provisional && version.provisional !== true) error(file, `${at} has git: hashes but is not marked provisional`);
    if (!provisional && version.provisional === true) error(file, `${at} is marked provisional but has no git: hashes`);
    // A rehash replaces a provisional hash with the indexer's, so it needs one before it and none of its own (ADR 0014),
    // or re-records the same b3: content hash with the interface hash the adapters' rules now compute (ADR 0024).
    if (version.change === "rehash") {
      if (provisional) error(file, `${at} is a rehash but its hashes are not all b3:`);
      if (rulesRehash) {
        if (version.interfaceHash === undefined || version.interfaceHash === previous.interfaceHash) {
          error(file, `${at} is a rehash of the same contentHash but does not change the interfaceHash`);
        }
      } else if (previous && !isProvisional(previous.contentHash)) {
        error(file, `${at} is a rehash but the version before it already has a b3: hash`);
      }
    }
  });
  // History keeps the hashes it was recorded with; the policy is about where each live unit stands now.
  // The removed sentinel is a git: hash by definition, not a placeholder awaiting the indexer.
  const latest = unit.versions.at(-1);
  if (allowProvisional === false && latest && latest.change !== "removed" && isProvisional(latest.contentHash)) {
    error(file, `versions[${unit.versions.length - 1}] is provisional but policy forbids it`);
  }
}

async function readJsonIfPresent(path: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw cause;
  }
  try {
    return JSON.parse(raw);
  } catch (cause) {
    return new Error(`invalid JSON: ${(cause as Error).message}`);
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
