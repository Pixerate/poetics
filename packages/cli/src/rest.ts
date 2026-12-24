// The code in a file that is in no unit: private constants and helpers, and exports that are not units.
// No unit's hash covers it, so whatever asks "did the code change?" must look at it as well (ADR 0042, ADR 0045).
import ts from "typescript";

/** A file's code outside its units. */
export interface Rest {
  /** Without its imports and re-exports. */
  text: string;
  /** Its imports. Pointing one at another file changes what a unit uses, and not the unit's text. */
  imports: string;
  /** Exports that are not units, so nothing records who uses them. */
  exported: string[];
  /** Whether it re-exports from other files, so that a file importing it may use theirs. */
  reexports: boolean;
}

/** A file's top-level code outside its units, without comments, its imports, and the names that code exports. */
export function restOf(file: string, text: string, units: ReadonlySet<string>): Rest {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const printer = ts.createPrinter({ removeComments: true });
  const rest: string[] = [];
  const imports: string[] = [];
  const exported: string[] = [];
  let reexports = false;
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) imports.push(printer.printNode(ts.EmitHint.Unspecified, statement, source));
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier) reexports = true;
    if (ts.isImportDeclaration(statement) || (ts.isExportDeclaration(statement) && statement.moduleSpecifier)) continue;
    const names = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.map((declaration) => declaration.name.getText(source))
      : [ts.isExportAssignment(statement) ? "default" : ((statement as { name?: ts.Node }).name?.getText(source) ?? "default")];
    const isExport = ts.isExportAssignment(statement) || (ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true);
    if (isExport && names.every((name) => units.has(name))) continue;
    if (isExport) exported.push(...names.filter((name) => !units.has(name)));
    // `export { a, b as c }` of this file's own declarations.
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      exported.push(...statement.exportClause.elements.map((e) => (e.propertyName ?? e.name).getText(source)).filter((name) => !units.has(name)));
    }
    rest.push(printer.printNode(ts.EmitHint.Unspecified, statement, source));
  }
  return { text: rest.join("\n"), imports: imports.join("\n"), exported, reexports };
}

/** Whether a Svelte component has a module script, whose exports are not all units. */
export function hasModuleScript(text: string): boolean {
  return /<script[^>]*\bmodule\b/.test(text);
}

/** The code in a Svelte component's script blocks. */
export function scriptsOf(text: string): string {
  return [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join("\n");
}
