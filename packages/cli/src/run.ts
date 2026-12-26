import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NotImplementedError, mintUid } from "@poetics/core";
import type { Actor, Unit } from "@poetics/core";
import { GOTCHAS_KEPT, changesBetween, checkStore, createValidator, loadBundledSchemaSet, openIndex, readConfig, rebuildIndex, resolveUnit, storePaths, syncGotchas } from "@poetics/store";
import type { ChangeSet, PoeticsConfig } from "@poetics/store";
import { checkChange } from "./change.ts";
import type { ChangeReport } from "./change.ts";
import { formatChanges } from "./changes.ts";
import { COMMANDS } from "./commands.ts";
import { coverageFor, formatCoverage } from "./coverage.ts";
import { formatLog, formatWhy } from "./history.ts";
import { connectGitHub } from "./github.ts";
import { commandDrafter } from "./draft.ts";
import { applyBackfill, applyPrehistory, formatBackfillPlan, formatPrehistoryPlan, planBackfill, planPrehistory } from "./backfill.ts";
import { applyIndex, formatIndexPlan, needsRationale, planIndex } from "./indexing.ts";
import { AGENT_SKILLS_DIR, applyAgents, formatAgentsPlan, mirrorDir, outdatedSkills, planAgents } from "./agents.ts";
import { applyInit, formatInitPlan, needsSwiftAdapter, planInit } from "./init.ts";
import type { IndexPlan } from "./indexing.ts";
import { applyRehash, planRehash, unitHashes } from "./rehash.ts";
import { AdapterError } from "./command-adapter.ts";
import { applyPrune, formatPrune, planPrune } from "./prune.ts";
import { applyHook, formatHookPlan, leaveHookEnvironment, planHook, planPush, rememberPass, testsForPush, uncommittedEvidence } from "./prepush.ts";
import type { PushTests } from "./prepush.ts";
import { treeHash } from "./tree.ts";
import { formatRecheckPlan, formatRecheckResult, needsRun, planRecheck, recheck } from "./recheck.ts";
import type { RecheckPlan, RecheckResult } from "./recheck.ts";
import { formatTestPlan, hasTests, lacksCommand, planTests, runPlan } from "./testing.ts";
import type { TestPlan } from "./testing.ts";
import { applyDocsSync, formatDocsSync, planDocsSync } from "./docs.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Everything on standard input, or undefined when it is a terminal. */
  in?(): Promise<string | undefined>;
}

// src/ and dist/ both sit one level below package.json.
export const VERSION: string = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }
).version;

/** Exit codes: 0 ok, 1 findings (e.g. verify), 2 usage or not-implemented. `root` is the repository root. */
export async function run(argv: readonly string[], io: Io, root: string = process.cwd()): Promise<number> {
  const json = argv.includes("--json");
  const args = argv.filter((arg) => arg !== "--json");
  const [name] = args;

  const asksHelp = (arg: string) => arg === "--help" || arg === "-h";
  // `poetics help <command>` and `poetics <command> --help` show that command's help, and run nothing.
  const helpFor = name === "help" && args[1] !== undefined ? args[1] : name !== undefined && args.slice(1).some(asksHelp) ? name : undefined;
  if (helpFor !== undefined) {
    const command = COMMANDS.find((spec) => spec.name === helpFor);
    if (!command) {
      report(io, json, { error: "unknown-command", message: `Unknown command: ${helpFor}. Run poetics help.` });
      return 2;
    }
    io.out(json ? JSON.stringify(command) : `Usage: ${command.usage}\n\n${command.summary}`);
    return 0;
  }
  if (name === undefined || name === "help" || asksHelp(name)) {
    io.out(json ? JSON.stringify({ version: VERSION, commands: COMMANDS }) : helpText());
    return 0;
  }
  if (name === "--version" || name === "-v") {
    io.out(json ? JSON.stringify({ version: VERSION }) : VERSION);
    return 0;
  }

  const command = COMMANDS.find((spec) => spec.name === name);
  if (!command) {
    report(io, json, { error: "unknown-command", message: `Unknown command: ${name}. Run poetics help.` });
    return 2;
  }

  try {
    if (command.name === "changes") return await changes(args.slice(1), io, json, root);
    if (command.name === "log" || command.name === "why") return await history(command.name, args.slice(1), io, json, root);
    if (command.name === "verify") return await verify(args.slice(1), io, json, root);
    if (command.name === "test") return await test(args.slice(1), io, json, root);
    if (command.name === "coverage") return await coverage(args.slice(1), io, json, root);
    if (command.name === "hash") return await hash(args.slice(1), io, json, root);
    if (command.name === "rehash") return await rehash(args.slice(1), io, json, root);
    if (command.name === "index") return await index(args.slice(1), io, json, root);
    if (command.name === "backfill") return await backfill(args.slice(1), io, json, root);
    if (command.name === "init") return await init(args.slice(1), io, json, root);
    if (command.name === "uid") return uid(args.slice(1), io, json);
    if (command.name === "gotchas") return await gotchas(args.slice(1), io, json, root);
    if (command.name === "hook") return await hook(args.slice(1), io, json, root);
    if (command.name === "evidence") return await evidence(args.slice(1), io, json, root);
    if (command.name === "docs") return await docs(args.slice(1), io, json, root);
    throw new NotImplementedError(`poetics ${command.name}`);
  } catch (error) {
    if (error instanceof NotImplementedError) {
      report(io, json, { error: "not-implemented", command: command.name, message: error.message });
      return 2;
    }
    // A command adapter that cannot answer stops the run before anything is written (ADR 0025).
    if (error instanceof AdapterError) {
      report(io, json, { error: "adapter-failed", adapter: error.adapter, message: error.message });
      return 1;
    }
    throw error;
  }
}

async function changes(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  // --impact needs the composition graph, which arrives with the indexer.
  if (args.includes("--impact")) throw new NotImplementedError("poetics changes --impact");
  const [from, to, ...extra] = args;
  if (extra.length > 0 || args.some((arg) => arg.startsWith("-"))) {
    report(io, json, { error: "usage", command: "changes", message: "Usage: poetics changes [from] [to]" });
    return 2;
  }
  let set: ChangeSet;
  try {
    set = await changesBetween(storePaths(root), { ...(from ? { from } : {}), ...(to ? { to } : {}) });
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "invalid-argument", command: "changes", message: (error as Error).message });
    return 2;
  }
  io.out(json ? JSON.stringify(set) : formatChanges(set));
  return 0;
}

async function history(name: "log" | "why", args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [ref, ...extra] = args;
  if (ref === undefined || ref.startsWith("-") || extra.length > 0) {
    report(io, json, { error: "usage", command: name, message: `Usage: poetics ${name} <unit>` });
    return 2;
  }
  const paths = storePaths(root);
  const db = openIndex(paths.indexDb);
  let unit: Unit;
  try {
    await rebuildIndex(paths, db);
    unit = await resolveUnit(paths, db, ref);
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "invalid-argument", command: name, message: (error as Error).message });
    return 2;
  } finally {
    db.close();
  }
  if (!json) {
    io.out(name === "log" ? formatLog(unit) : formatWhy(unit));
  } else if (name === "log") {
    const versions = unit.versions.map((version, seq) => ({ seq, ...version })).reverse();
    io.out(JSON.stringify({ uid: unit.uid, name: unit.name, location: unit.location, versions, lineage: unit.lineage ?? [] }));
  } else {
    const chain = unit.versions.map(({ change, rationale, links, commit }, seq) => ({ seq, change, rationale, links: links ?? [], ...(commit ? { commit } : {}) }));
    io.out(JSON.stringify({ uid: unit.uid, name: unit.name, location: unit.location, chain, lineage: unit.lineage ?? [] }));
  }
  return 0;
}

// The change check (ADR 0007): code against the store since a ref, and changed units against the
// recorded test runs (ADR 0040). Unresolved edges join it later.
async function verify(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [flag, since = "HEAD", ...extra] = args;
  if ((flag !== undefined && flag !== "--since") || (flag === "--since" && args[1] === undefined) || extra.length > 0) {
    report(io, json, { error: "usage", command: "verify", message: "Usage: poetics verify [--since <ref>]" });
    return 2;
  }
  let result: ChangeReport;
  try {
    result = await changeReport(root, since, await readConfig(root));
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "invalid-argument", command: "verify", message: (error as Error).message });
    return 2;
  }
  const errors = result.findings.filter((finding) => finding.severity === "error").length;
  if (json) {
    io.out(JSON.stringify(result));
  } else {
    for (const finding of result.findings) io.err(`${finding.severity}: ${finding.kind}: ${finding.file}: ${finding.message}`);
    io.out(
      `Poetics verify since ${since} (${result.base.slice(0, 7)}): ${result.changedCodeFiles.length} code file(s), ` +
        `${result.changedUnits} unit file(s) changed; ${errors} error(s), ${result.findings.length - errors} warning(s).` +
        (result.findings.length > errors ? " Warnings do not fail verify; each says what would clear it, and some may be left as they are." : ""),
    );
  }
  return errors > 0 ? 1 : 0;
}

/** What poetics verify reports: the change since a ref, and first the store itself, which a recorded change can still leave invalid (ADR 0033). */
async function changeReport(root: string, since: string, config: PoeticsConfig): Promise<ChangeReport> {
  const result = await checkChange(root, since, config);
  const store = await checkStore(storePaths(root), createValidator(await loadBundledSchemaSet()));
  result.findings.unshift(...store.problems.map((problem) => ({ ...problem, kind: "store" as const })));
  const outdated = await outdatedSkills(root);
  if (outdated.length > 0) {
    result.findings.push({
      severity: "warning",
      kind: "outdated-skills",
      file: outdated[0]!.startsWith(`${AGENT_SKILLS_DIR}/`) ? AGENT_SKILLS_DIR : outdated[0]!,
      message: `${outdated.length} skill file(s) are from an earlier version of Poetics and unedited; run poetics init --agents --write to update them`,
    });
  }
  return result;
}

const NO_TEST_COMMAND =
  'Set the command that runs your tests in .poetics/config.json, e.g. "test": { "command": ["npx", "vitest", "run"] }; test files are added as its last arguments. Or use --list.';

async function test(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const parsed = parseFlags(args, ["--list"], ["--since"]);
  if (!parsed) {
    report(io, json, { error: "usage", command: "test", message: "Usage: poetics test [--since <ref>] [--list]" });
    return 2;
  }
  const since = parsed.values.get("--since") ?? "HEAD";
  const list = parsed.flags.has("--list");
  let plan: TestPlan;
  let config: PoeticsConfig;
  try {
    config = await readConfig(root);
    plan = await planTests(root, since, config);
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "invalid-argument", command: "test", message: (error as Error).message });
    return 2;
  }
  if (!json) io.out(formatTestPlan(plan, since));
  if (list || !hasTests(plan)) {
    if (json) io.out(JSON.stringify(plan));
    return 0;
  }
  if (lacksCommand(plan, config)) {
    report(io, json, { error: "no-test-command", command: "test", message: NO_TEST_COMMAND });
    return 2;
  }
  let exitCode: number;
  try {
    exitCode = await runPlan(root, config, plan, { quiet: json });
  } catch (error) {
    report(io, json, { error: "test-command-failed", command: "test", message: (error as Error).message });
    return 2;
  }
  if (json) io.out(JSON.stringify({ ...plan, exitCode }));
  return exitCode === 0 ? 0 : 1;
}

function uid(args: readonly string[], io: Io, json: boolean): number {
  const [count = "1", ...extra] = args;
  const n = Number(count);
  if (extra.length > 0 || !Number.isInteger(n) || n < 1) {
    report(io, json, { error: "usage", command: "uid", message: "Usage: poetics uid [count], count a positive integer" });
    return 2;
  }
  const uids = Array.from({ length: n }, () => mintUid());
  io.out(json ? JSON.stringify({ uids }) : uids.join("\n"));
  return 0;
}

async function gotchas(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const check = args.includes("--check");
  if (args.some((arg) => arg !== "--check")) {
    report(io, json, { error: "usage", command: "gotchas", message: "Usage: poetics gotchas [--check]" });
    return 2;
  }
  const found = await syncGotchas(root, { write: !check, create: true });
  const status = found === "missing" ? "out-of-date" : found;
  if (json) io.out(JSON.stringify({ file: "GOTCHAS.md", status }));
  else if (status === "out-of-date") io.err("GOTCHAS.md is out of date with .poetics/notes/. Run poetics gotchas and commit the result.");
  else if (status === "not-generated") io.err(GOTCHAS_KEPT);
  else io.out(status === "written" ? "GOTCHAS.md written." : "GOTCHAS.md is up to date.");
  return status === "out-of-date" || status === "not-generated" ? 1 : 0;
}

async function docs(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [sub, ...rest] = args;
  const parsed = sub === "sync" ? parseFlags(rest, ["--write"], []) : undefined;
  if (!parsed) {
    report(io, json, { error: "usage", command: "docs", message: "Usage: poetics docs sync [--write]" });
    return 2;
  }
  const config = await readConfig(root);
  const plan = await planDocsSync(root, config);
  const written = parsed.flags.has("--write") ? await applyDocsSync(root, config, plan) : undefined;
  io.out(json ? JSON.stringify({ ...plan, written: written ?? 0 }) : formatDocsSync(plan, written));
  return plan.differs.length + plan.skipped.length > 0 ? 1 : 0;
}

async function evidence(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === "recheck") return recheckEvidence(rest, io, json, root);
  const parsed = sub === "prune" ? parseFlags(rest, ["--write"], []) : undefined;
  if (!parsed) {
    report(io, json, { error: "usage", command: "evidence", message: "Usage: poetics evidence prune [--write], or poetics evidence recheck [--since <ref>] [--list]" });
    return 2;
  }
  const plan = await planPrune(root);
  let deleted: number | undefined;
  if (parsed.flags.has("--write")) {
    try {
      deleted = await applyPrune(root, plan);
    } catch (error) {
      report(io, json, { error: "not-pruned", command: "evidence", message: (error as Error).message });
      return 1;
    }
  }
  io.out(json ? JSON.stringify({ ...plan, deleted: deleted ?? 0 }) : formatPrune(plan, deleted));
  return 0;
}

async function recheckEvidence(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const parsed = parseFlags(args, ["--list"], ["--since"]);
  const fail = (error: string, message: string): number => {
    report(io, json, { error, command: "evidence", message });
    return 2;
  };
  if (!parsed) return fail("usage", "Usage: poetics evidence recheck [--since <ref>] [--list]");
  const since = parsed.values.get("--since") ?? "HEAD";
  const config = await readConfig(root);
  let plan: RecheckPlan;
  try {
    plan = await planRecheck(root, since, config);
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    return fail("invalid-argument", (error as Error).message);
  }
  if (!json) io.out(formatRecheckPlan(plan, since));
  if (parsed.flags.has("--list") || !needsRun(plan)) {
    if (json) io.out(JSON.stringify(plan));
    return 0;
  }
  if (lacksCommand(plan.tests, config)) return fail("no-test-command", NO_TEST_COMMAND);
  let result: RecheckResult;
  try {
    const onSample = (files: string[]) => {
      if (!json && files.length > 0) io.out(["Chosen to run again:", ...files.map((file) => `  ${file}`)].join("\n"));
    };
    result = await recheck(root, plan, config, { quiet: json, onSample });
  } catch (error) {
    return fail("test-command-failed", (error as Error).message);
  }
  if (result.exitCode === 0 && !result.reported) {
    return fail("no-results", "The tests ran, but test.command did not report each result, so they cannot be compared with what was recorded. Add the @poetics/testlink reporter to it");
  }
  io.out(json ? JSON.stringify({ ...plan, ...result }) : formatRecheckResult(result));
  return result.exitCode === 0 && result.differences.length === 0 ? 0 : 1;
}

async function hook(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [sub, ...rest] = args;
  const usage = (): number => {
    report(io, json, { error: "usage", command: "hook", message: "Usage: poetics hook pre-push [--since <ref>] [<remote> <url>], or poetics hook install [--write]" });
    return 2;
  };
  if (sub === "install") {
    const parsed = parseFlags(rest, ["--write"], []);
    if (!parsed) return usage();
    const plan = planHook(root);
    const write = parsed.flags.has("--write") && (plan.state === "new" || plan.state === "outdated");
    if (write) await applyHook(plan);
    io.out(json ? JSON.stringify({ ...plan, written: write }) : formatHookPlan(plan, write));
    return plan.state === "blocked" ? 1 : 0;
  }
  if (sub !== "pre-push") return usage();
  // Our own option comes first; git adds the remote's name and URL.
  const own = rest[0] === "--since" ? rest.slice(0, 2) : [];
  const parsed = parseFlags(own, [], ["--since"]);
  const [remote = "origin", , ...extra] = rest.slice(own.length);
  if (!parsed || extra.length > 0 || remote.startsWith("--")) return usage();
  return prePush(remote, parsed.values.get("--since"), io, json, root);
}

/** Stops the push (1) when the change is not recorded or a test it needs fails, or (2) when that cannot be checked. */
async function prePush(remote: string, since: string | undefined, io: Io, json: boolean, root: string): Promise<number> {
  const pushed = await io.in?.();
  leaveHookEnvironment(process.env);
  const { base, notes } = planPush(root, remote, pushed, since);
  const say = (text: string) => (json ? undefined : io.out(`Poetics: ${text}`));
  notes.forEach(say);
  if (base === undefined) {
    if (json) io.out(JSON.stringify({ checked: false, notes }));
    return 0;
  }

  const config = await readConfig(root);
  const problems: string[] = [];
  let ranTests: "passed" | "failed" | "not-needed" | "no-command" = "not-needed";
  const checkRecorded = async () => {
    const { findings } = await changeReport(root, base, config);
    const errors = findings.filter((finding) => finding.severity === "error");
    problems.push(...errors.map((finding) => `${finding.kind}: ${finding.file}: ${finding.message}`));
    if (errors.length === 0) say(`the change since ${base} is recorded${findings.length > 0 ? `, with ${findings.length} warning(s); poetics verify --since ${base} lists them` : ""}.`);
  };
  const checkTests = async () => {
    const needed = await testsForPush(root, base, config);
    if (needed.passed) say(hasTests(needed.plan) ? "every test the change needs has passed on exactly these files." : "the change needs no tests.");
    else await runNeeded(needed);
    // The run may just have recorded evidence, which a hook cannot add to the push it is checking.
    const runs = needed.plan.changedCode.length > 0 && problems.length === 0 ? uncommittedEvidence(root) : [];
    if (runs.length === 0) return;
    const message = `${runs.length} recorded run(s) in .poetics/evidence/ are not committed, so not in the push`;
    if (config.policy?.requireEvidence) problems.push(`${message}, and policy.requireEvidence needs them; commit them and push again`);
    else say(`${message}.`);
  };
  const runNeeded = async (needed: PushTests) => {
    const { plan, files } = needed;
    if (lacksCommand({ files, whole: plan.whole }, config)) {
      ranTests = "no-command";
      say(`tests not run. ${NO_TEST_COMMAND.replace(/ Or use --list\.$/, "")}`);
      return;
    }
    if (plan.whole.length > 0) say(`running the whole suite: ${plan.whole[0]}${plan.whole.length > 1 ? `, and ${plan.whole.length - 1} more reason(s)` : ""}.`);
    else if (files.length > 0) say(`running ${files.length} test file(s).`);
    for (const { adapter, command } of plan.adapters) say(`running every ${adapter} test (${command.join(" ")}).`);
    const before = await treeHash(root, config);
    const exitCode = await runPlan(root, config, { files, whole: plan.whole, adapters: plan.adapters }, { quiet: json });
    ranTests = exitCode === 0 ? "passed" : "failed";
    if (exitCode !== 0) problems.push(`the tests failed (exit code ${exitCode})`);
    else if (before !== undefined && before === (await treeHash(root, config))) await rememberPass(root, needed.plan.base, before);
  };
  try {
    // The quick check first, unless it needs the evidence that the tests are about to record.
    for (const check of config.policy?.requireEvidence ? [checkTests, checkRecorded] : [checkRecorded, checkTests]) {
      if (problems.length === 0) await check();
    }
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "not-checked", command: "hook", message: `Poetics could not check this push: ${(error as Error).message}. To push anyway: git push --no-verify` });
    return 2;
  }
  if (json) io.out(JSON.stringify({ checked: true, base, notes, tests: ranTests, problems }));
  else if (problems.length > 0) io.err(["Poetics stopped this push:", ...problems.map((problem) => `  ${problem}`), "To push anyway: git push --no-verify"].join("\n"));
  return problems.length > 0 ? 1 : 0;
}

async function coverage(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  if (args.length > 0) {
    report(io, json, { error: "usage", command: "coverage", message: "Usage: poetics coverage" });
    return 2;
  }
  const result = await coverageFor(root);
  io.out(json ? JSON.stringify(result) : formatCoverage(result));
  return result.failures.length > 0 ? 1 : 0;
}

async function hash(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const [ref, ...extra] = args;
  if (ref === undefined || extra.length > 0 || ref.startsWith("-")) {
    report(io, json, { error: "usage", command: "hash", message: "Usage: poetics hash <file>[#name]" });
    return 2;
  }
  const hashAt = ref.lastIndexOf("#");
  const [file, name] = hashAt > 0 ? [ref.slice(0, hashAt), ref.slice(hashAt + 1)] : [ref, undefined];
  const units = (await unitHashes(root, await readConfig(root), file)).filter((unit) => name === undefined || unit.name === name);
  if (units.length === 0) {
    report(io, json, { error: "invalid-argument", command: "hash", message: `No unit ${name ? `${name} ` : ""}in ${file}` });
    return 2;
  }
  io.out(
    json
      ? JSON.stringify({ file, units })
      : units.map((u) => `${u.name} (${u.kind}, lines ${u.startLine}-${u.endLine})\n  contentHash   ${u.contentHash}\n  interfaceHash ${u.interfaceHash}`).join("\n"),
  );
  return 0;
}

async function rehash(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const parsed = parseFlags(args, ["--write"], ["--agent", "--model"]);
  if (!parsed) {
    report(io, json, { error: "usage", command: "rehash", message: "Usage: poetics rehash [--write] [--agent <tool> [--model <id>]]" });
    return 2;
  }
  const plan = await planRehash(root, await readConfig(root));
  const written = parsed.flags.has("--write") ? await applyRehash(root, plan, actorOf(parsed.values)) : 0;
  if (json) {
    io.out(JSON.stringify({ ...plan, written }));
  } else {
    const lines = plan.skipped.map((s) => `skipped: ${s.file}#${s.name} (${s.uid}): ${s.reason}`);
    const verb = parsed.flags.has("--write") ? `Rehashed ${written}` : `Would rehash ${plan.rehash.length}`;
    lines.push(`${verb} unit(s); ${plan.skipped.length} skipped; ${plan.alreadyIndexed} already on b3: hashes.`);
    io.out(lines.join("\n"));
  }
  return plan.skipped.length > 0 ? 1 : 0;
}

async function index(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const usage = "Usage: poetics index [--since <ref>] [--write] [--rationale <text>] [--agent <tool> [--model <id>]]";
  const parsed = parseFlags(args, ["--write"], ["--since", "--rationale", "--agent", "--model"]);
  if (!parsed) {
    report(io, json, { error: "usage", command: "index", message: usage });
    return 2;
  }
  const config = await readConfig(root);
  const since = parsed.values.get("--since");
  const rationale = parsed.values.get("--rationale");
  let plan: IndexPlan;
  try {
    plan = await planIndex(root, config, { ...(since ? { since } : {}), ...(rationale ? { rationale } : {}) });
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    report(io, json, { error: "invalid-argument", command: "index", message: (error as Error).message });
    return 2;
  }
  const write = parsed.flags.has("--write");
  if (write && plan.rationale === undefined && needsRationale(plan)) {
    report(io, json, { error: "usage", command: "index", message: "No rationale: pass --rationale, or commit with a message first" });
    return 2;
  }
  const written = write ? await applyIndex(root, plan, actorOf(parsed.values), config.store?.layout) : 0;
  io.out(json ? JSON.stringify({ ...plan, written }) : formatIndexPlan(plan, write ? written : undefined, args));
  return plan.queued.length > 0 ? 1 : 0;
}

async function init(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  const parsed = parseFlags(args, ["--write", "--agents"], ["--mirror"]);
  const wantsAgents = parsed?.flags.has("--agents") === true;
  const asked = parsed?.values.get("--mirror");
  const mirror = asked === undefined ? undefined : mirrorDir(asked);
  if (!parsed || (asked !== undefined && (!wantsAgents || !mirror))) {
    report(io, json, { error: "usage", command: "init", message: "Usage: poetics init [--agents [--mirror <directory in the repository>]] [--write]" });
    return 2;
  }
  const write = parsed.flags.has("--write");
  const plan = await planInit(root);
  // Planned before anything is written, so a problem reading the repository leaves it untouched.
  const adapters = plan.existing ? (await readConfig(root)).adapters : plan.config.adapters;
  const agents = wantsAgents ? await planAgents(root, { ...(adapters ? { adapters } : {}), ...(mirror ? { mirror } : {}) }) : undefined;
  const cannot = plan.existing !== undefined || needsSwiftAdapter(plan);
  const written = write && !cannot ? await applyInit(root, plan) : undefined;
  const agentsWritten = write && agents ? await applyAgents(root, agents) : undefined;
  if (json) io.out(JSON.stringify({ ...plan, written: written ?? 0, ...(agents ? { agents: { ...agents, written: agentsWritten ?? 0 } } : {}) }));
  // A repository that already uses Poetics can still ask for the agent files alone.
  else io.out([...(agents && plan.existing ? [] : [formatInitPlan(plan, written)]), ...(agents ? [formatAgentsPlan(agents, agentsWritten)] : [])].join("\n"));
  return cannot && !agents ? 1 : 0;
}

async function backfill(args: readonly string[], io: Io, json: boolean, root: string): Promise<number> {
  // `--history [from] [to]`: up to two commits, the only arguments that are not flags.
  const range = args.filter((arg) => !arg.startsWith("--"));
  const parsed = parseFlags(
    args.filter((arg) => arg.startsWith("--")),
    ["--snapshot", "--history", "--include-removed", "--offline", "--draft", "--draft-private", "--write"],
    [],
  );
  const history = parsed?.flags.has("--history") === true;
  const misused = parsed && ((parsed.flags.has("--include-removed") && !history) || (parsed.flags.has("--draft-private") && !parsed.flags.has("--draft")));
  if (!parsed || parsed.flags.has("--snapshot") === history || range.length > (history ? 2 : 0) || misused) {
    report(io, json, { error: "usage", command: "backfill", message: "Usage: poetics backfill --snapshot [--offline] [--draft [--draft-private]] [--write] | --history [<from>] [<to>] [--include-removed] [--offline] [--draft [--draft-private]] [--write]" });
    return 2;
  }
  const config = await readConfig(root);
  // Pull requests come from GitHub when a token is found (ADR 0011); --offline keeps backfill local.
  const github = connectGitHub(root, { offline: parsed.flags.has("--offline") });
  const draftCommand = config.backfill?.draft?.command;
  if (parsed.flags.has("--draft") && !draftCommand?.length) {
    report(io, json, { error: "config", command: "backfill", message: "--draft runs the command in backfill.draft.command in .poetics/config.json, which is not set. Poetics names no model: the command reads a JSON draft request on stdin and writes a JSON draft on stdout (see docs/getting-started.md)." });
    return 2;
  }
  const trackerOptions = {
    ...(github.tracker ? { tracker: github.tracker } : {}),
    trackerStatus: github.status,
    ...(parsed.flags.has("--draft")
      ? {
          drafter: commandDrafter(draftCommand!, { cwd: root, ...(config.backfill?.draft?.timeoutSeconds ? { timeoutMs: config.backfill.draft.timeoutSeconds * 1000 } : {}) }),
          draftCache: join(storePaths(root).cache, "drafts.json"),
          ...(parsed.flags.has("--draft-private") ? { draftPrivate: true } : {}),
        }
      : {}),
  };
  if (history) {
    let plan;
    try {
      plan = await planPrehistory(root, config, {
        ...(range[0] ? { from: range[0] } : {}),
        ...(range[1] ? { to: range[1] } : {}),
        ...(parsed.flags.has("--include-removed") ? { includeRemoved: true } : {}),
        ...trackerOptions,
      });
    } catch (error) {
      if (error instanceof AdapterError) throw error;
      report(io, json, { error: "range", command: "backfill", message: (error as Error).message });
      return 2;
    }
    await github.tracker?.flush();
    const recorded = parsed.flags.has("--write") ? await applyPrehistory(root, plan, config.store?.layout) : undefined;
    io.out(json ? JSON.stringify({ ...plan, written: recorded ?? 0 }) : formatPrehistoryPlan(plan, recorded));
    return 0;
  }
  const snapshot = await planBackfill(root, config, trackerOptions);
  await github.tracker?.flush();
  const written = parsed.flags.has("--write") ? await applyBackfill(root, snapshot, config.store?.layout) : undefined;
  io.out(json ? JSON.stringify({ ...snapshot, written: written ?? 0 }) : formatBackfillPlan(snapshot, written));
  return 0;
}

/**
 * Boolean `flags` and `--name <value>` options, or undefined when an argument is
 * unknown, a value is missing, or `--model` comes without `--agent`.
 */
function parseFlags(args: readonly string[], flags: readonly string[], options: readonly string[]) {
  const seen = new Set<string>();
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (flags.includes(arg)) seen.add(arg);
    else if (options.includes(arg)) {
      const value = args[++i];
      if (value === undefined || value.startsWith("--")) return undefined;
      values.set(arg, value);
    } else return undefined;
  }
  if (values.has("--model") && !values.has("--agent")) return undefined;
  return { flags: seen, values };
}

function actorOf(values: ReadonlyMap<string, string>): Actor {
  const agent = values.get("--agent");
  const model = values.get("--model");
  return agent ? { kind: "agent", tool: agent, ...(model ? { model } : {}), reviewed: false } : { kind: "human" };
}

function report(io: Io, json: boolean, payload: { error: string; message: string; command?: string; adapter?: string }): void {
  io.err(json ? JSON.stringify(payload) : payload.message);
}

/** One line per command; each command's usage and summary are in its own help. */
function helpText(): string {
  const width = Math.max(...COMMANDS.map((command) => command.name.length));
  const lines = COMMANDS.map((command) => `  ${command.name.padEnd(width)}  ${command.brief}`);
  return [
    `poetics ${VERSION}`,
    "",
    "Usage: poetics <command> [options]",
    "",
    ...lines,
    "",
    "Run poetics <command> --help for its usage and options.",
    "Every command accepts --json for structured output.",
  ].join("\n");
}
