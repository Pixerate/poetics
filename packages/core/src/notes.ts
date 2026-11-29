// Notes come in two shapes (ADR 0012): problems met, with symptoms, cause and fix, and open items, with a statement.
import type { Note, NoteKind, OpenItemKind, OpenItemNote, ProblemNote } from "./types.ts";

/** Every note kind, problems met first. */
export const NOTE_KINDS: readonly NoteKind[] = ["gotcha", "workaround", "invariant", "assumption", "consideration", "planned"];

/** The note kinds that record something not yet verified or done (ADR 0012). */
export const OPEN_ITEM_KINDS: readonly OpenItemKind[] = ["assumption", "consideration", "planned"];

/** Whether a note is an assumption, consideration or planned work rather than a problem met. */
export function isOpenItem(note: Pick<Note, "kind">): note is OpenItemNote {
  return (OPEN_ITEM_KINDS as readonly string[]).includes(note.kind);
}

/** Whether a note is a gotcha, workaround or invariant, the kinds GOTCHAS.md lists. */
export function isProblemNote(note: Pick<Note, "kind">): note is ProblemNote {
  return !isOpenItem(note);
}
