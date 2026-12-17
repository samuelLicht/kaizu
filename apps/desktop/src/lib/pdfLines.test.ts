import { describe, expect, it } from "vitest";
import { piecesToLines, type TextPiece } from "./pdfLines";

const piece = (str: string, x: number, y: number, width: number, hasEOL = false): TextPiece => ({
  str,
  x,
  y,
  width,
  height: 11,
  hasEOL,
});

describe("piecesToLines", () => {
  it("une los trozos de una línea y mide dónde empieza y termina", () => {
    const lines = piecesToLines([
      piece("Era un día ", 72, 100, 60),
      piece("luminoso", 132, 100, 50, true),
      piece("  ", 72, 114, 5, true),
      piece("y frío", 72, 114, 40),
    ]);
    expect(lines).toEqual([
      { text: "Era un día luminoso", x: 72, y: 100, w: 110, h: 11 },
      { text: "y frío", x: 72, y: 114, w: 40, h: 11 },
    ]);
  });

  it("normaliza los acentos compuestos", () => {
    const [line] = piecesToLines([piece("a\u0301rbol", 0, 0, 10, true)]);
    expect(line?.text).toBe("árbol");
  });
});
