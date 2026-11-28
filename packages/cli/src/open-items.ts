// Open items written in code (ADR 0012): TODO, FIXME and HACK comments, which should reference a tracker item or a note,
// and notImplemented() stubs, which are planned work already encoded in code.

/** A TODO, FIXME or HACK comment, and what it references, if anything. */
export interface TodoComment {
  /** 1-based. */
  line: number;
  marker: "TODO" | "FIXME" | "HACK";
  /** The comment from the marker on, trimmed. */
  text: string;
  /** `#23`, `owner/repo#23`, `note:<id>` or a URL, from `TODO(...)`; absent when the comment references nothing. */
  reference?: string;
}

const COMMENT_START = /\/\/|\/\*|<!--|^\s*\*(?!\/)/;
// The marker opens the comment, so prose that mentions a TODO is not one.
const MARKER = /^(?:\/\/|\/\*+|<!--|\*)\s*(TODO|FIXME|HACK)\b(?:\(([^)\n]*)\))?/;
const REFERENCE = /^(?:#\d+|[\w.-]+\/[\w.-]+#\d+|note:[0-9A-HJKMNP-TV-Z]{26}|https?:\/\/\S+)$/;
const STUB = /\bnotImplemented\(/g;

/** The comments in source text that open with TODO, FIXME or HACK, with a reference only when it names a tracker item, note or URL. */
export function todoComments(text: string): TodoComment[] {
  const found: TodoComment[] = [];
  text.split("\n").forEach((source, i) => {
    const start = COMMENT_START.exec(source);
    if (!start) return;
    const comment = source.slice(start.index).trimStart();
    const marker = MARKER.exec(comment);
    if (!marker) return;
    const at = comment.indexOf(marker[1]!);
    const todo: TodoComment = { line: i + 1, marker: marker[1] as TodoComment["marker"], text: comment.slice(at).replace(/\s*(?:\*\/|-->)\s*$/, "").trim() };
    const reference = marker[2]?.trim();
    if (reference !== undefined && REFERENCE.test(reference)) todo.reference = reference;
    found.push(todo);
  });
  return found;
}

/** The unreferenced TODO comments in `after` that `before` did not already have, matched by their text. */
export function addedUnreferencedTodos(before: string | undefined, after: string): TodoComment[] {
  const existing = new Map<string, number>();
  for (const todo of todoComments(before ?? "")) {
    if (todo.reference === undefined) existing.set(todo.text, (existing.get(todo.text) ?? 0) + 1);
  }
  return todoComments(after).filter((todo) => {
    if (todo.reference !== undefined) return false;
    const left = existing.get(todo.text) ?? 0;
    if (left === 0) return true;
    existing.set(todo.text, left - 1);
    return false;
  });
}

/** How many `notImplemented()` calls the source text has: each is a planned-but-unbuilt API. */
export function countStubs(text: string): number {
  return text.match(STUB)?.length ?? 0;
}
