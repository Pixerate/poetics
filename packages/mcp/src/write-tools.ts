// Handlers for the write tools. Every write is append-only and attributed to
// the calling agent's session; arguments come from an agent, so each handler
// checks what it reads, and declarations are checked against the code.
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, posix } from "node:path";
import { declareLineage, writeDocs } from "@poetics/cli";
import { NOTE_KINDS, OPEN_ITEM_KINDS, mintUid } from "@poetics/core";
import type { Actor, LineageKind, Note, NoteAnchors, OpenItemKind, ProblemNoteKind, TestLink, UnitKind } from "@poetics/core";
import { GOTCHAS_KEPT, confirmNote, createNote, linkTest, readConfig, readUnit, recordRationale, resolveUnit as resolveInStore, setDocs, syncGotchas } from "@poetics/store";
import type { Unit } from "@poetics/core";
import type { CodeView } from "@poetics/cli";
import type { ReadContext } from "./read-tools.ts";

function resolveUnit(ctx: ReadContext, ref: string): Promise<Unit> {
  return resolveInStore(ctx.paths, ctx.db, ref);
}

/** The context write tools run in: store, index, code view and the calling agent. */
export interface WriteToolContext extends ReadContext {
  /** Who the writes are attributed to: the agent session calling the server. */
  actor: Actor;
}

const LINEAGE_KINDS = ["rename", "move", "split", "merge"] as const;

/** Answers one write tool call. */
export async function callWriteTool(ctx: WriteToolContext, name: string, args: Record<string, unknown>): Promise<unknown> {
  const store = { paths: ctx.paths, actor: ctx.actor };
  switch (name) {
    case "poetics_record_rationale": {
      const unit = await resolveUnit(ctx, text(args, "unit"));
      const links = args["links"] === undefined ? [] : strings(args, "links");
      await recordRationale(store, unit.uid, text(args, "rationale"), links);
      const updated = await readUnit(ctx.paths, unit.uid);
      return { uid: unit.uid, name: unit.name, version: updated.versions.length - 1, rationale: updated.versions.at(-1)!.rationale };
    }
    case "poetics_declare_lineage": {
      const kind = text(args, "kind") as LineageKind;
      if (!(LINEAGE_KINDS as readonly string[]).includes(kind)) throw new Error(`kind must be one of ${LINEAGE_KINDS.join(", ")}`);
      const uids: string[] = [];
      for (const ref of strings(args, "from")) uids.push((await resolveUnit(ctx, ref)).uid);
      const view = ctx.code ? await ctx.code() : undefined;
      const to = strings(args, "to").map((ref) => place(ref, view));
      const config = await readConfig(ctx.paths.root);
      const result = await declareLineage(ctx.paths.root, config, { kind, uids, to }, ctx.actor, config.store?.layout);
      return {
        moved: result.moved.map(({ uid, key, lineage }) => ({ uid, to: key, lineage })),
        created: result.created.map((unit) => ({ uid: unit.uid, name: unit.name, file: unit.location.file, lineage: unit.lineage ?? [] })),
        removed: result.removed.map(({ uid, mergedInto }) => ({ uid, mergedInto })),
        next: "Run poetics index to record any code changes, then poetics_record_rationale for each new version.",
      };
    }
    case "poetics_link_test": {
      const unit = await resolveUnit(ctx, text(args, "unit"));
      const link: TestLink = { file: testFile(ctx.paths.root, text(args, "file")), via: "explicit" };
      if (args["name"] !== undefined) link.name = text(args, "name");
      const had = (unit.tests ?? []).some((test) => test.file === link.file && test.name === link.name);
      await linkTest(store, unit.uid, link);
      const updated = await readUnit(ctx.paths, unit.uid);
      return { uid: unit.uid, name: unit.name, linked: link, added: !had, tests: updated.tests ?? [] };
    }
    case "poetics_set_docs": {
      const unit = await resolveUnit(ctx, text(args, "unit"));
      const docs = text(args, "docs").trim();
      const latest = unit.versions.at(-1)!.contentHash;
      const code = ctx.code ? (await ctx.code()).byUid.get(unit.uid) : undefined;
      if (!code) throw new Error(`No code for ${unit.name} at ${unit.location.file}: run poetics index to record where it is, then set its docs`);
      if (code.contentHash !== latest) throw new Error(`${unit.name} has changed since its latest version: run poetics index to record the change, then set its docs`);
      // The source first: the code wins when it and the store disagree (ADR 0001, ADR 0035).
      await writeDocs(ctx.paths.root, await readConfig(ctx.paths.root), code, docs);
      await setDocs(store, unit.uid, docs, latest);
      return { uid: unit.uid, name: unit.name, file: code.span.file, docs, against: latest };
    }
    case "poetics_record_note": {
      const confirm = args["confirm"];
      if (typeof confirm === "string" && confirm.length > 0) {
        const note = await confirmNote(store, confirm);
        return { id: note.id, confirmed: true, ...(await refreshGotchas(ctx.paths.root)) };
      }
      const note = await newNote(ctx, args);
      await createNote(store, note);
      return { id: note.id, confirmed: false, ...(await refreshGotchas(ctx.paths.root)) };
    }
    default:
      throw new Error(`Unknown write tool: ${name}`);
  }
}

/** A note from the tool's arguments, its unit anchors resolved and observed at their current versions. */
async function newNote(ctx: WriteToolContext, args: Record<string, unknown>): Promise<Note> {
  const kind = text(args, "kind") as Note["kind"];
  if (!(NOTE_KINDS as readonly string[]).includes(kind)) throw new Error(`kind must be one of ${NOTE_KINDS.join(", ")}`);
  const given = (args["anchors"] ?? {}) as Record<string, unknown>;
  if (typeof given !== "object" || Array.isArray(given)) throw new Error("anchors must be an object");
  const anchors: NoteAnchors = {};
  if (given["units"] !== undefined) {
    if (!Array.isArray(given["units"])) throw new Error("anchors.units must be an array of unit references");
    anchors.units = [];
    for (const entry of given["units"] as unknown[]) {
      const ref = typeof entry === "string" ? entry : (entry as { uid?: unknown })?.uid;
      if (typeof ref !== "string") throw new Error("anchors.units must name units");
      const unit = await resolveUnit(ctx, ref);
      anchors.units.push({ uid: unit.uid, observedAt: unit.versions.at(-1)!.contentHash });
    }
  }
  for (const key of ["paths", "commands"] as const) {
    if (given[key] !== undefined) anchors[key] = strings(given, key);
  }
  if (given["dependencies"] !== undefined) anchors.dependencies = given["dependencies"] as NonNullable<NoteAnchors["dependencies"]>;
  const base = { id: mintUid(), area: text(args, "area"), title: text(args, "title"), anchors, status: "active" as const, actor: ctx.actor };
  let note: Note;
  if ((OPEN_ITEM_KINDS as readonly string[]).includes(kind)) {
    // An open item about nothing in the code belongs in an issue; the store would refuse it anyway (ADR 0012).
    if (![anchors.units, anchors.paths, anchors.dependencies, anchors.commands].some((list) => (list?.length ?? 0) > 0)) {
      throw new Error(`a ${kind} note needs at least one anchor; one about nothing in the code belongs in an issue`);
    }
    note = { ...base, kind: kind as OpenItemKind, statement: text(args, "statement") };
    if (kind === "assumption") note.consequence = text(args, "consequence");
    if (kind === "consideration" && args["trigger"] !== undefined) note.trigger = text(args, "trigger");
  } else {
    note = { ...base, kind: kind as ProblemNoteKind, symptoms: strings(args, "symptoms"), cause: text(args, "cause"), fix: text(args, "fix") };
  }
  if (args["check"] !== undefined) note.check = args["check"] as NonNullable<Note["check"]>;
  if (args["links"] !== undefined) note.links = strings(args, "links");
  return note;
}

/** Regenerates GOTCHAS.md when the repository keeps a generated one, since CI fails when it drifts from the notes. */
async function refreshGotchas(root: string): Promise<{ gotchas: "updated" | "none" | "kept"; message?: string }> {
  const status = await syncGotchas(root, { write: true, create: false });
  if (status === "not-generated") return { gotchas: "kept", message: GOTCHAS_KEPT };
  return { gotchas: status === "missing" ? "none" : "updated" };
}

/** A test file as a repo-relative POSIX path, refused unless it is a file inside the repository. */
function testFile(root: string, given: string): string {
  const file = posix.normalize(given.replaceAll("\\", "/"));
  if (isAbsolute(given) || file.startsWith("../") || file === "..") throw new Error(`file must be a path inside the repository, not ${given}`);
  const path = join(root, file);
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`No test file at ${file}: write the test first, then link it`);
  return file;
}

/** A `file#name` place, with the kind the code there has, so a type and a function are told apart. */
function place(ref: string, view: CodeView | undefined): { file: string; name: string; kind: UnitKind } {
  const at = ref.lastIndexOf("#");
  if (at <= 0 || at === ref.length - 1) throw new Error(`to must name places as file#name, not ${ref}`);
  const file = ref.slice(0, at);
  const name = ref.slice(at + 1);
  const code = view && [...view.byUid.values(), ...view.untracked].find((unit) => unit.span.file === file && unit.name === name);
  return { file, name, kind: code?.kind ?? "function" };
}

function text(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${key} must be a non-empty string`);
  return value;
}

function strings(args: Record<string, unknown>, key: string): string[] {
  const value = args[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.length === 0)) throw new Error(`${key} must be an array of non-empty strings`);
  return value as string[];
}
