import type { PdfLine } from "./backend";

/** Lo que usamos de un trozo de texto de PDF.js. */
export interface TextPiece {
  str: string;
  /** Posición del trozo, ya en coordenadas de la página vista desde arriba. */
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
}

/**
 * Junta los trozos de una página en líneas, respetando los saltos que marca
 * PDF.js, y guarda dónde empieza cada línea, su ancho y su alto.
 */
export function piecesToLines(pieces: TextPiece[]): PdfLine[] {
  const lines: PdfLine[] = [];
  let text = "";
  let x = Infinity;
  let right = -Infinity;
  let y = 0;
  let h = 0;
  let started = false;

  const flush = () => {
    const clean = text.normalize("NFC").replace(/\s+/g, " ").trim();
    if (clean) {
      lines.push({
        text: clean,
        x: round(Number.isFinite(x) ? x : 0),
        y: round(y),
        w: round(Number.isFinite(right) && Number.isFinite(x) ? Math.max(0, right - x) : 0),
        h: round(h),
      });
    }
    text = "";
    x = Infinity;
    right = -Infinity;
    y = 0;
    h = 0;
    started = false;
  };

  for (const piece of pieces) {
    text += piece.str;
    if (piece.str.trim()) {
      if (!started) {
        y = piece.y;
        started = true;
      }
      x = Math.min(x, piece.x);
      right = Math.max(right, piece.x + piece.width);
      h = Math.max(h, piece.height);
    }
    if (piece.hasEOL) flush();
  }
  flush();
  return lines;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
