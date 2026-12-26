// Rust edits for the identity gate (ADR 0055). As for Swift (gate-swift.ts), the adapter reports lines, not syntax
// trees, so the gate's refactors find bodies and statements in the text, outside strings and comments.
import { lineOf, lineStarts } from "./gate-swift.ts";

/** `text` with comments, strings and character literals blanked to spaces, keeping every offset and newline. */
export function blankRust(text: string): string {
  // A lifetime, 'a, has no closing quote; b'x', b"…", c"…" and raw strings keep their prefix, which is harmless.
  const token = /\/\/[^\n]*|\/\*|(?<![A-Za-z0-9_])(?:[bc]?r(#*)"[\s\S]*?"\1)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\(?:u\{[^}]*\}|x[0-9A-Fa-f]{2}|[^\n])|[^\\'\n])'/gu;
  let out = "";
  let at = 0;
  for (let match = token.exec(text); match; match = token.exec(text)) {
    let end = match.index + match[0].length;
    if (match[0] === "/*") {
      // Block comments nest.
      let depth = 1;
      while (end < text.length && depth > 0) {
        if (text.startsWith("/*", end)) {
          depth++;
          end += 2;
        } else if (text.startsWith("*/", end)) {
          depth--;
          end += 2;
        } else end++;
      }
      token.lastIndex = end;
    }
    out += text.slice(at, match.index) + text.slice(match.index, end).replace(/[^\n]/g, " ");
    at = end;
  }
  return out + text.slice(at);
}

/** A function's body: the offsets of its braces, and the line start of each statement directly in it. */
export interface RustBody {
  open: number;
  close: number;
  statements: number[];
}

/** The offset of the brace that closes the one at `open` in blanked code, or -1. */
function closing(code: string, open: number): number {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

/** The body of the function declared on lines `startLine`–`endLine`. Undefined for a type, or a body on one line. */
export function rustBody(text: string, startLine: number, endLine: number): RustBody | undefined {
  const code = blankRust(text);
  const starts = lineStarts(text);
  const from = starts[startLine]!;
  const to = starts[Math.min(endLine + 1, starts.length - 1)]!;
  const keyword = /\bfn\s+(?:r#)?[A-Za-z_]/.exec(code.slice(from, to));
  if (!keyword || code.slice(from, from + keyword.index).includes("{")) return undefined;
  let nesting = 0;
  let open = -1;
  for (let i = from + keyword.index; i < to && open === -1; i++) {
    if ("([".includes(code[i]!)) nesting++;
    else if (")]".includes(code[i]!)) nesting--;
    else if (code[i] === "{" && nesting === 0) open = i;
  }
  const close = open === -1 ? -1 : closing(code, open);
  if (close === -1 || !code.slice(open, close).includes("\n")) return undefined;
  return { open, close, statements: statementStarts(code, open, close) };
}

/** A statement starts on a line of its own once the one before has ended, in `;` or a brace, and does not go on. */
function statementStarts(code: string, open: number, close: number): number[] {
  const starts: number[] = [];
  let depth = 0;
  let previous = ";";
  let i = code.indexOf("\n", open) + 1;
  while (i > 0 && i < close) {
    const newline = code.indexOf("\n", i);
    const end = newline === -1 || newline > close ? close : newline;
    const line = code.slice(i, end).trim();
    // `#![allow(…)]` belongs to the body, and has to stay above every statement.
    if (line && !(starts.length === 0 && line.startsWith("#!["))) {
      if (depth === 0 && /[;}]$/.test(previous) && !/^(\.|\}|\)|\]|\?|else\b|as\b|&&|\|\| |[-+*/%=<>|&^] )/.test(line)) starts.push(i);
      previous = line;
    }
    for (const char of line) {
      if ("{([".includes(char)) depth++;
      else if ("})]".includes(char)) depth--;
    }
    i = end + 1;
  }
  return starts;
}

function indentAt(text: string, offset: number): string {
  return /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", offset - 1) + 1))![0];
}

/** Inserts a statement above the first one of the body, which must have one. */
export function insertRustStatement(text: string, body: RustBody): string {
  const at = body.statements[0]!;
  return `${text.slice(0, at)}${indentAt(text, at)}let _ = 0;\n${text.slice(at)}`;
}

/** Cuts the body in two at its middle statement: the rest becomes `fn <rest>()` right after it, in the same scope. */
export function splitRustBody(text: string, body: RustBody, rest: string, min = 4): string | undefined {
  if (body.statements.length < min) return undefined;
  const cut = body.statements[Math.floor(body.statements.length / 2)]!;
  const indent = indentAt(text, body.open);
  return `${text.slice(0, cut)}${indent}}\n\n${indent}fn ${rest}() {\n${text.slice(cut)}`;
}

/** The whole lines `startLine`–`endLine`, with the attributes and doc comments directly above them. */
export function rustLines(text: string, startLine: number, endLine: number): { start: number; end: number } {
  const starts = lineStarts(text);
  const lines = text.split("\n");
  let first = startLine;
  while (first > 1 && /^\s*(\/\/\/|#\[)/.test(lines[first - 2]!)) first--;
  return { start: starts[first]!, end: starts[Math.min(endLine + 1, starts.length - 1)]! };
}

/** Moves `second`'s statements to the end of `first`'s body and deletes `second`'s lines. */
export function mergeRustBodies(text: string, first: RustBody, second: RustBody, secondLines: { start: number; end: number }): string {
  const inner = text.slice(second.open + 1, second.close).trimEnd();
  // A last expression with no semicolon is a value, and would run into the statement put after it.
  const insert = (t: string) => {
    const head = t.slice(0, first.close).trimEnd();
    return `${head}${/[;{}]$/.test(blankRust(head).trimEnd()) ? "" : ";"}${inner}\n${indentAt(text, first.open)}${t.slice(first.close)}`;
  };
  const remove = (t: string) => t.slice(0, secondLines.start) + t.slice(secondLines.end);
  return secondLines.start > first.close ? insert(remove(text)) : remove(insert(text));
}

/** The name before its container: `draw` for `<Canvas as Shape>::draw`. */
export function rustBaseName(name: string): string {
  return /[^:]*$/.exec(name)![0];
}

/** What a name is declared in, with its trailing colons: `Canvas::` for `Canvas::draw`, `` for `clamp`. */
export function rustContainer(name: string): string {
  return name.slice(0, name.length - rustBaseName(name).length);
}

/** The trait whose method this is, by its name alone: `Shape` for `<Canvas as imp::Shape<u8>>::draw`. */
export function rustTrait(name: string): string | undefined {
  return / as !?([A-Za-z_]\w*)/.exec(name)?.[1];
}

function word(name: string): RegExp {
  return new RegExp(`(?<![\\w'])${name}(?!\\w)`, "g");
}

/** Replaces an identifier wherever the code uses it, as an editor would: not in strings or comments. */
export function renameRust(text: string, from: string, to: string): string {
  let out = "";
  let at = 0;
  for (const match of blankRust(text).matchAll(word(from))) {
    out += text.slice(at, match.index) + to;
    at = match.index + from.length;
  }
  return out + text.slice(at);
}

/**
 * How often each name is declared, units or not: also fields, variants, parameters, bindings, constants, modules,
 * macros, generic parameters and imports from elsewhere. A rename by text is an editor's rename only when what it
 * changes is the one thing of that name.
 */
export function rustDeclarations(texts: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const text of texts) {
    const code = blankRust(text);
    for (const match of code.matchAll(/\b(?:fn|struct|enum|union|trait|type|const|static|mod|let|macro_rules!|mut|ref|crate)\s+(?:mut\s+)?(?:r#)?([A-Za-z_]\w*)/g)) add(match[1]!);
    // Fields, parameters and struct literals: `name:` that is not a path.
    for (const match of code.matchAll(/(?<![\w:])([A-Za-z_]\w*)\s*:(?!:)/g)) add(match[1]!);
    // Variants, and anything else alone at the start of a line before `,`, `(` or `{`: `Square(u8),`.
    for (const match of code.matchAll(/^\s*([A-Z]\w*)\s*(?:,|\(|\{|=(?!=))/gm)) add(match[1]!);
    // Closure parameters, and names bound in patterns: `|name|`, `Some(name)`.
    for (const match of code.matchAll(/[|(,]\s*&?([a-z_]\w*)\s*(?=[|,)])/g)) add(match[1]!);
    for (const match of code.matchAll(/\bas\s+([A-Za-z_]\w*)\s*[;,}]/g)) add(match[1]!);
  }
  return counts;
}

/** Names used on something the source does not own: `.len()` on another type, or `std::mem::take`. */
export function rustForeign(texts: Iterable<string>): Set<string> {
  const foreign = new Set<string>();
  for (const text of texts) {
    for (const path of blankRust(text).matchAll(/\b(?:std|core|alloc|libc|serde|tokio|http|hyper|tower)::([\w:{},\s*]+)/g)) for (const name of path[1]!.matchAll(/\w+/g)) foreign.add(name[0]);
  }
  return foreign;
}

/** Whether lines `startLine`–`endLine` use `base` on something other than `self`: `self.inner.draw()` inside `draw`. */
export function rustForwards(text: string, startLine: number, endLine: number, base: string): boolean {
  const starts = lineStarts(text);
  const body = blankRust(text).slice(starts[startLine], starts[endLine + 1]);
  return [...body.matchAll(new RegExp(`(\\w+|[)\\]?}])\\s*\\.\\s*${base}(?!\\w)`, "g"))].some((match) => match[1] !== "self");
}

/** Whether the declaration has a `#[cfg]`: another of the same name may be the same unit. */
export function rustIsConditional(text: string, startLine: number, endLine: number): boolean {
  const { start } = rustLines(text, startLine, endLine);
  const code = text.slice(start, lineStarts(text)[endLine + 1]);
  return /^\s*#\[cfg/m.test(code.split(/\b(?:fn|struct|enum|union|trait|type|impl)\b/)[0]!);
}

/** The lines of each `impl` block at the top of the file for the type `name`, its traits' included. */
export function rustImplementations(text: string, name: string): Array<{ startLine: number; endLine: number }> {
  const code = blankRust(text);
  const found: Array<{ startLine: number; endLine: number }> = [];
  for (const match of code.matchAll(/^(?:unsafe\s+)?impl\b/gm)) {
    const open = code.indexOf("{", match.index);
    if (open === -1) continue;
    const header = code.slice(match.index + match[0].length, open).split(/\bwhere\b/)[0]!;
    const self = (/\bfor\s+(?!<)([\s\S]*)$/.exec(header)?.[1] ?? header.replace(/^\s*<(?:[^<>]|<[^<>]*>)*>/, "")).trim();
    if (!new RegExp(`^(?:\\w+::)*${name}(?!\\w|::)`).test(self)) continue;
    const close = closing(code, open);
    if (close !== -1) found.push({ startLine: lineOf(text, match.index), endLine: lineOf(text, close) });
  }
  return found;
}
