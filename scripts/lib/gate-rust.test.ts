import { describe, expect, it } from "vitest";
import { lineOf } from "./gate-swift.ts";
import {
  blankRust,
  insertRustStatement,
  mergeRustBodies,
  renameRust,
  rustBaseName,
  rustBody,
  rustContainer,
  rustDeclarations,
  rustForeign,
  rustForwards,
  rustImplementations,
  rustIsConditional,
  rustLines,
  rustTrait,
  splitRustBody,
} from "./gate-rust.ts";

const CANVAS = `pub struct Canvas {
    strokes: Vec<Stroke>,
}

impl Canvas {
    /// Draws every stroke.
    #[inline]
    pub fn draw(&mut self, stroke: Stroke) -> usize {
        #![allow(unused)]
        let clipped = stroke
            .clipped(self.rect());
        if clipped.is_empty()
            && stroke.is_empty()
        {
            return 0;
        } else {
            log("{drew}");
        }
        #[cfg(debug)]
        check();
        *self.count += 1;
        self.strokes.len()
    }

    fn clear(&mut self) {
        self.strokes.clear()
    }
}

impl<T: Into<Vec<u8>>> From<T> for Canvas {
    fn from(_: T) -> Self { todo!() }
}

impl Shape for CanvasView<'_> {}
`;

const starts = (text: string, body: { statements: number[] }) => body.statements.map((start) => text.slice(start).trimStart().split("\n")[0]);
const draw = () => rustBody(CANVAS, 7, 23)!;

describe("blankRust", () => {
  it("blanks comments, strings and characters, keeping offsets, newlines and lifetimes", () => {
    const text = "let a: &'a str = \"{\\\"\"; // }\n/* { /* } */ } */ let b = r#\"}\"}\"#; let c = ('{', '\\'', b'}', '\\u{7d}', \"\n{\");";
    const blanked = blankRust(text);
    expect(blanked).toHaveLength(text.length);
    expect(blanked.split("\n")).toHaveLength(3);
    expect(blanked).not.toMatch(/[{}]/);
    expect(blanked).toContain("let a: &'a str =");
    expect(blanked).toContain("let b =");
  });
});

describe("rustBody", () => {
  it("finds a body and its statements, joining continued lines and attributes", () => {
    const body = draw();
    expect([CANVAS[body.open], lineOf(CANVAS, body.close)]).toEqual(["{", 23]);
    expect(starts(CANVAS, body)).toEqual(["let clipped = stroke", "if clipped.is_empty()", "#[cfg(debug)]", "*self.count += 1;", "self.strokes.len()"]);
  });

  it("is undefined for a type, a block of methods and a body on one line", () => {
    expect(rustBody(CANVAS, 1, 3)).toBeUndefined();
    expect(rustBody(CANVAS, 5, 28)).toBeUndefined();
    expect(rustBody("fn a() -> u8 { 1 }\n", 1, 1)).toBeUndefined();
  });
});

describe("edits", () => {
  it("inserts a statement under the body's own attributes", () => {
    expect(insertRustStatement(CANVAS, draw())).toContain("#![allow(unused)]\n        let _ = 0;\n        let clipped");
  });

  it("splits a body into a new function in the same scope", () => {
    const split = splitRustBody(CANVAS, draw(), "draw_rest")!;
    expect(split).toContain("        }\n    }\n\n    fn draw_rest() {\n        #[cfg(debug)]\n        check();");
    expect(splitRustBody(CANVAS, rustBody(CANVAS, 25, 27)!, "clear_rest")).toBeUndefined();
  });

  it("merges one body into another, ending a last expression, and deletes the second with its attributes", () => {
    const text = "fn one() -> u8 {\n    a()\n}\n\n/// Two.\n#[inline]\nfn two() {\n    b()\n}\n";
    const [one, two] = [rustBody(text, 1, 3)!, rustBody(text, 7, 9)!];
    expect(mergeRustBodies(text, one, two, rustLines(text, 7, 9))).toBe("fn one() -> u8 {\n    a();\n    b()\n}\n\n");
  });
});

describe("names", () => {
  it("splits a name into its container, trait and base", () => {
    expect(["draw", "Canvas::draw", "imp::<Canvas as Shape<a::B>>::draw"].map(rustBaseName)).toEqual(["draw", "draw", "draw"]);
    expect(["draw", "Canvas::draw", "imp::<Canvas as Shape<a::B>>::draw"].map(rustContainer)).toEqual(["", "Canvas::", "imp::<Canvas as Shape<a::B>>::"]);
    expect(["Canvas::draw", "imp::<Canvas as Shape<a::B>>::draw"].map(rustTrait)).toEqual([undefined, "Shape"]);
  });

  it("renames an identifier, but not a longer one, a lifetime, or one in a string or comment", () => {
    expect(renameRust("fn draw<'draw>() { draw(\"draw\"); redraw(); x.draw() } // draw", "draw", "paint")).toBe("fn paint<'draw>() { paint(\"draw\"); redraw(); x.paint() } // draw");
  });

  it("counts everything a name is declared as", () => {
    const counts = rustDeclarations(["fn draw(size: u8) { let area = 1; |edge| edge }\nstruct Size { area: u8 }\nenum E {\n    Size(u8),\n}\nuse a::B as Alias;\n// fn draw\n"]);
    expect(["draw", "size", "area", "edge", "Size", "Alias"].map((name) => counts.get(name))).toEqual([1, 1, 2, 1, 2, 1]);
  });

  it("knows names that belong to other crates", () => {
    expect([...rustForeign(["use std::{io::Read, mem::take}; mine::other();"])].sort()).toEqual(["Read", "io", "mem", "take"]);
  });
});

describe("declarations", () => {
  it("sees a function that calls another type's function of its own name", () => {
    expect(rustForwards("fn draw(&self) {\n    self.inner.draw()\n}\n", 1, 3, "draw")).toBe(true);
    expect(rustForwards("fn draw(&self) {\n    self.draw()\n}\n", 1, 3, "draw")).toBe(false);
  });

  it("sees a #[cfg] on the declaration, not one inside it", () => {
    expect(rustIsConditional("/// A.\n#[cfg(unix)]\nfn a() {}\n", 3, 3)).toBe(true);
    expect(rustIsConditional("fn a() {\n    #[cfg(unix)]\n    b();\n}\n", 1, 4)).toBe(false);
  });

  it("finds a type's impl blocks, not those of a longer name or for another type", () => {
    expect(rustImplementations(CANVAS, "Canvas")).toEqual([{ startLine: 5, endLine: 28 }, { startLine: 30, endLine: 32 }]);
    expect(rustImplementations("impl From<Canvas> for u8 {}\n", "Canvas")).toEqual([]);
  });
});
