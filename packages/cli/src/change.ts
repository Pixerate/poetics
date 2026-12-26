// The per-change check: did this commit, branch or working tree record its
// code changes in .poetics/ properly? A day-one stand-in for the part of
// `poetics verify` and the GitHub Action that review a diff.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createMatcher, extendsPrehistory, isParseable, parseNote, parseUnit, readUnitFiles, storePaths } from "@poetics/store";
import type { PoeticsConfig, Scope } from "@poetics/store";
import { isProvisional, isRemoved } from "@poetics/core";
import type { Unit } from "@poetics/core";
import { codeView } from "./code.ts";
import { declarationsOf } from "./declarations.ts";
import type { Declaration } from "./declarations.ts";
import { DRIFT_SEVERITY, compareCodeWithStore } from "./drift.ts";
import { changesSince, showAt } from "./git.ts";
import { addedUnreferencedTodos } from "./open-items.ts";
import { testsChanged } from "./tree.ts";
import { currentHashes, isStale, readEvidence, verificationOf } from "./verification.ts";
import type { Verification } from "./verification.ts";

export type ChangeFindingKind =
  | "store"
  | "outdated-skills"
  | "untracked"
  | "stale"
  | "orphaned"
  | "duplicate"
  | "rewritten-history"
  | "changed-rehash"
  | "deleted-unit"
  | "missing-lineage"
  | "lone-match"
  | "no-links"
  | "unverified"
  | "stale-evidence"
  | "stale-docs"
  | "callers-not-updated"
  | "repeated-rationale"
  | "unreferenced-todo"
  | "unchecked-assumption";

export interface ChangeFinding {
  severity: "error" | "warning";
  kind: ChangeFindingKind;
  file: string;
  message: string;
}

export interface ChangeReport {
  base: string;
  changedCodeFiles: string[];
  changedUnits: number;
  findings: ChangeFinding[];
}

export async function checkChange(root: string, since: string, scope: Scope & Pick<PoeticsConfig, "policy">): Promise<ChangeReport> {
  const { base, changes } = changesSince(root, since);
  const inScope = createMatcher(scope.include, scope.exclude ?? []);
  const changedPaths = new Set(changes.flatMap((c) => (c.from ? [c.path, c.from] : [c.path])));
  const findings: ChangeFinding[] = [];

  // A file can hold its own tests, so that it changed does not mean that they did.
  const changedTests = new Set<string>();
  for (const { status, path, from } of changes) {
    const held = path.endsWith(".rs") && status !== "D" ? await readFile(join(root, path), "utf8").catch(() => undefined) : undefined;
    if (held !== undefined && !testsChanged(path, showAt(root, base, from ?? path), held)) continue;
    changedTests.add(path);
    if (from) changedTests.add(from);
  }

  // 1. Code that changed must match the store.
  const codeFiles = [...changedPaths].filter((path) => inScope(path) && isParseable(path, scope.adapters)).sort();
  const texts = await Promise.all(codeFiles.map(async (path) => ({ path, text: await readFile(join(root, path), "utf8").catch(() => undefined) })));
  const declarations = declarationsOf(root, scope, texts.filter((file): file is { path: string; text: string } => file.text !== undefined));
  const paths = storePaths(root);
  const units = (await readUnitFiles(paths)).map(parseUnit);
  const covered = new Set(codeFiles);
  for (const finding of compareCodeWithStore(declarations, units, (file) => covered.has(file)).findings) {
    findings.push({ severity: DRIFT_SEVERITY[finding.kind], kind: finding.kind, file: finding.file, message: finding.message });
  }

  // 2. Unit files that changed must only append, and say why.
  const unitChanges = changes.filter((c) => c.path.startsWith(".poetics/units/") && c.path.endsWith(".json"));
  const newVersions: Array<{ unit: Unit; file: string; version: Unit["versions"][number] }> = [];
  for (const change of unitChanges) {
    if (change.status === "D") {
      findings.push({
        severity: "error",
        kind: "deleted-unit",
        file: change.path,
        message: `unit files are never deleted; restore it and append a "removed" version saying why the code went (ADR 0010)`,
      });
      continue;
    }
    const head = parseUnit({ path: join(root, change.path), relativePath: change.path, raw: await readFile(join(root, change.path), "utf8") });
    const baseRaw = change.status === "A" ? undefined : showAt(root, base, change.from ?? change.path);
    const before = baseRaw === undefined ? undefined : (JSON.parse(baseRaw) as Unit);

    if (before) {
      const kept = head.versions.slice(0, before.versions.length);
      if (head.versions.length < before.versions.length || !isDeepStrictEqual(kept, before.versions)) {
        findings.push({
          severity: "error",
          kind: "rewritten-history",
          file: change.path,
          message: `${head.name}: earlier versions were edited or removed; versions are append-only`,
        });
      }
      // Prehistory is write-once: a later backfill may only reach further back, so what was there stays its tail.
      const was = before.prehistory ?? [];
      const now = head.prehistory ?? [];
      if (!extendsPrehistory(was, now)) {
        findings.push({
          severity: "error",
          kind: "rewritten-history",
          file: change.path,
          message: `${head.name}: recorded prehistory was edited or removed; it may only be extended further back`,
        });
      }
      const moved = before.location.file !== head.location.file || before.name !== head.name;
      if (moved && (head.lineage?.length ?? 0) <= (before.lineage?.length ?? 0)) {
        findings.push({
          severity: "error",
          kind: "missing-lineage",
          file: change.path,
          message: `${head.name}: name or location changed (${before.name} in ${before.location.file}) without a lineage entry`,
        });
      }
    }
    // A lone pair is the weakest evidence identity matching accepts (ADR 0028): ask a person to look (ADR 0029).
    for (const entry of (head.lineage ?? []).slice(before?.lineage?.length ?? 0)) {
      if (entry.via !== "lone") continue;
      findings.push({
        severity: "warning",
        kind: "lone-match",
        file: change.path,
        message: `${head.name}: ${entry.kind} from ${entry.from} was inferred only because it was the one unit left in its file${entry.score !== undefined ? ` (similarity ${entry.score})` : ""}; check it is the same unit, or declare which is which with lineage (poetics-refactor)`,
      });
    }
    for (const version of head.versions.slice(before?.versions.length ?? 0)) newVersions.push({ unit: head, file: change.path, version });
  }

  const rationaleCounts = new Map<string, number>();
  // Backfill infers one rationale for all that a commit added, and says so in the version (ADR 0011). Nobody wrote
  // it, so there is no one to ask for a better one or a link: adopting Poetics would warn about nearly every unit.
  // An edit to a member is an edit to its owner too, so an owner that gives its member's reason has said all there is to say.
  const memberReasons = new Set(newVersions.flatMap(({ unit, version }) => (unit.owner ? [`${unit.owner} ${version.rationale}`] : [])));
  const countsAsReason = ({ unit, version }: (typeof newVersions)[number]) => !version.inferred && !memberReasons.has(`${unit.uid} ${version.rationale}`);
  for (const added of newVersions) if (countsAsReason(added)) rationaleCounts.set(added.version.rationale, (rationaleCounts.get(added.version.rationale) ?? 0) + 1);
  const dependents = (uid: string) => units.filter((u) => Object.hasOwn(u.versions.at(-1)?.deps ?? {}, uid));
  const versioned = new Set(newVersions.map(({ unit }) => unit.uid));

  // Declarations of the files new rehash versions sit in, which need not be among the changed code files.
  const declarationCache = new Map<string, Declaration[]>();
  const declarationsIn = async (file: string) => {
    if (!declarationCache.has(file)) {
      const text = await readFile(join(root, file), "utf8").catch(() => undefined);
      declarationCache.set(file, text === undefined ? [] : declarationsOf(root, scope, [{ path: file, text }]));
    }
    return declarationCache.get(file)!;
  };

  // Closures need all the code indexed, not only what changed, so only a store with evidence pays for it.
  const evidence = await readEvidence(root);
  const now = evidence.length > 0 ? currentHashes(root, await codeView(root, units)) : undefined;
  const verification = (unit: Unit): Verification => (now ? verificationOf(unit, evidence, now) : { state: "none" });

  const testsChecked = new Set<string>();
  const docsChecked = new Set<string>();
  for (const { unit, file, version } of newVersions) {
    // A rehash claims the code did not change: it must sit on the code's own provisional hash (ADR 0014), or on
    // the code's own b3: hash when the adapters' rules changed its interface hash (ADR 0024).
    if (version.change === "rehash" && version === unit.versions.at(-1)) {
      const name = unit.location.export ?? unit.name;
      const decl = (await declarationsIn(unit.location.file)).find((d) => d.name === name && (d.kind === "type") === (unit.kind === "type"));
      const parentIsCode = decl !== undefined && version.parent != null && (isProvisional(version.parent) ? decl.hash : decl.contentHash) === version.parent;
      if (decl && (!parentIsCode || decl.contentHash !== version.contentHash)) {
        findings.push({
          severity: "error",
          kind: "changed-rehash",
          file,
          message:
            !parentIsCode
              ? `${unit.name}: rehash recorded, but the code changed since ${version.parent ?? "its parent"}; record a behaviour, interface or cosmetic version instead`
              : `${unit.name}: rehash contentHash ${version.contentHash} is not the code's ${decl.contentHash}`,
        });
      }
    }
    if (!version.inferred && (!version.links || version.links.length === 0)) {
      findings.push({
        severity: "warning",
        kind: "no-links",
        file,
        message: `${unit.name}: new version cites no issue, task, decision or plan section; add the one it came from to the version's links, e.g. {"kind":"github-issue","ref":"#123"} (poetics_record_rationale takes links), or leave it if nothing tracked asked for the change`,
      });
    }
    // Rehash rationale is the same for every unit by design.
    if (version.change !== "rehash" && countsAsReason({ unit, file, version }) && (rationaleCounts.get(version.rationale) ?? 0) >= 3) {
      findings.push({
        severity: "warning",
        kind: "repeated-rationale",
        file,
        message: `${unit.name}: the same rationale is used for ${rationaleCounts.get(version.rationale)} units; say what changed for this one in its version's rationale (poetics_record_rationale)`,
      });
    }
    // Evidence is about the code as it is now, so a unit is asked for it once, and not after its code has gone.
    if ((version.change === "behaviour" || version.change === "interface") && !isRemoved(unit) && !testsChecked.has(unit.uid)) {
      testsChecked.add(unit.uid);
      const message = unverifiedMessage(unit, version.change, verification(unit), changedTests, scope.policy?.requireEvidence === true);
      if (message !== undefined) findings.push({ severity: scope.policy?.requireEvidence ? "error" : "warning", kind: "unverified", file, message });
    }
    // Docs written before an interface change in the range may no longer hold (ADR 0035). Without docsAgainst they
    // are as old as the unit's first version, as far as anyone can tell.
    if (version.change === "interface" && unit.docs !== undefined && !docsChecked.has(unit.uid)) {
      const docsAt = unit.docsAgainst === undefined ? -1 : unit.versions.findLastIndex((v) => v.contentHash === unit.docsAgainst);
      if (docsAt < unit.versions.indexOf(version)) {
        docsChecked.add(unit.uid);
        findings.push({
          severity: "warning",
          kind: "stale-docs",
          file,
          message: `${unit.name}: interface changed but its docs were written against an earlier version; rewrite them with poetics_set_docs (by hand: the doc comment and the unit's docs, to the same text), or leave it if they still hold`,
        });
      }
    }
    // A removal breaks callers at least as surely as an interface change.
    if (version.change === "interface" || version.change === "removed") {
      for (const caller of dependents(unit.uid)) {
        if (versioned.has(caller.uid)) continue;
        findings.push({
          severity: "warning",
          kind: "callers-not-updated",
          file,
          message: `${unit.name}: ${version.change === "removed" ? "removed" : "interface changed"} but its dependent ${caller.name} got no version; check ${caller.name} still works with it, or leave it if it needed no change`,
        });
      }
    }
  }

  // 3. Evidence that no longer says anything. checkStore reports a run whose units have all changed; this adds
  // what only the code can show: a changed dependency, test file or lockfile.
  if (now) {
    const latest = new Map(units.map((unit) => [unit.uid, unit.versions.at(-1)?.contentHash]));
    for (const run of evidence) {
      if (!isStale(run, now) || !Object.entries(run.units).some(([uid, ran]) => latest.get(uid) === ran.contentHash)) continue;
      findings.push({
        severity: "warning",
        kind: "stale-evidence",
        file: `.poetics/evidence/${run.id}.json`,
        message: "matches no current code: what its units depend on, its test files or the lockfile changed since; delete it with poetics evidence prune --write, or run the tests again",
      });
    }
  }

  // 4. Open items the change adds (ADR 0012): a TODO should say what tracks it, and an assumption how it is checked.
  for (const { path, text } of texts) {
    if (text === undefined) continue;
    const change = changes.find((c) => c.path === path);
    const before = change?.status === "A" ? undefined : showAt(root, base, change?.from ?? path);
    for (const todo of addedUnreferencedTodos(before, text)) {
      findings.push({
        severity: "warning",
        kind: "unreferenced-todo",
        file: path,
        message: `line ${todo.line}: ${todo.marker} with no reference; write ${todo.marker}(#123) for a tracker item or ${todo.marker}(note:<id>) for a note`,
      });
    }
  }
  for (const change of changes.filter((c) => c.status !== "D" && c.path.startsWith(".poetics/notes/") && c.path.endsWith(".json"))) {
    const raw = await readFile(join(root, change.path), "utf8").catch(() => undefined);
    if (raw === undefined) continue;
    const note = parseNote({ path: join(root, change.path), relativePath: change.path, raw });
    if (note.kind === "assumption" && note.status === "active" && note.check === undefined) {
      findings.push({ severity: "warning", kind: "unchecked-assumption", file: change.path, message: `${note.title}: an active assumption with no check; add a test, validator rule or command that would confirm or refute it` });
    }
  }

  return { base, changedCodeFiles: codeFiles, changedUnits: unitChanges.length, findings };
}

const RECORD = "record a passing run (vitest run --reporter=default --reporter=@poetics/testlink)";

/** Why a changed unit is unverified and what would clear it, or undefined when it is verified (ADR 0040, ADR 0041). */
function unverifiedMessage(unit: Unit, change: string, verification: Verification, changedTests: ReadonlySet<string>, requireEvidence: boolean): string | undefined {
  if (verification.state === "verified") return undefined;
  const tests = unit.tests ?? [];
  if (tests.length === 0) {
    // Swift's tests are a target of their own, whose name only the package knows.
    const beside = unit.location.file.endsWith(".swift") ? "one in the package's Tests folder" : unit.location.file.endsWith(".rs") ? "one in its file's tests module" : unit.location.file.replace(/\.(svelte|tsx?|mts|cts)$/, (ext) => (ext === ".svelte" ? ".test.ts" : `.test${ext}`));
    return (
      `${unit.name}: ${change} change but the unit has no linked tests; write a test that uses it, such as ${beside}, and run poetics index --write to link it, ` +
      `or link the test that covers it with poetics_link_test (by hand: the unit's tests, "via": "explicit")${requireEvidence ? `; then ${RECORD}` : ""}`
    );
  }
  if (verification.state === "failing") {
    const what = verification.test === verification.file ? `${verification.file} failed` : `"${verification.test}" in ${verification.file} failed`;
    return `${unit.name}: ${change} change, but ${what} against this code (.poetics/evidence/${verification.evidence}.json); fix it, then ${RECORD}`;
  }
  const stale = verification.state === "stale" ? `the last recorded run is out of date (${verification.changed.join(", ")} changed since)` : undefined;
  if (requireEvidence) return `${unit.name}: ${change} change but ${stale ?? "no recorded run covers it"}, and policy.requireEvidence is set; ${RECORD}`;
  if (tests.some((test) => changedTests.has(test.file))) return undefined;
  return (
    `${unit.name}: ${change} change but none of its linked tests changed (${tests.map((t) => t.file).join(", ")})${stale ? ` and ${stale}` : ""}; ` +
    `add a test for the change there, or link the test that covers it with poetics_link_test (by hand: the unit's tests, "via": "explicit")${stale ? `, or ${RECORD}` : ""}`
  );
}
