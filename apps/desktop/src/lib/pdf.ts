import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PdfText } from "./backend";
import { piecesToLines, type TextPiece } from "./pdfLines";

type PdfJs = typeof import("pdfjs-dist");

let loading: Promise<PdfJs> | null = null;

/** Carga PDF.js solo cuando hace falta, con su worker y sus recursos locales. */
export function loadPdfJs(): Promise<PdfJs> {
  loading ??= Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return loading;
}

/** Recursos de PDF.js que se copian junto a la app (ver vite.config.ts). */
function asset(dir: string): string {
  return new URL(`pdfjs/${dir}/`, document.baseURI).href;
}

export interface OpenedPdf {
  doc: PDFDocumentProxy;
  /** Libera el documento y su worker. */
  close: () => Promise<void>;
}

/** Abre un PDF desde sus bytes. Todo ocurre en el equipo: nada sale a internet. */
export async function openPdf(bytes: ArrayBuffer): Promise<OpenedPdf> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    cMapUrl: asset("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts"),
    wasmUrl: asset("wasm"),
    iccUrl: asset("iccs"),
    enableXfa: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  return { doc, close: () => task.destroy() };
}

export interface ExtractProgress {
  page: number;
  pages: number;
}

/** Saca el texto de cada página en líneas con su posición, más el índice y el título. */
export async function extractPdfText(
  bytes: ArrayBuffer,
  onProgress?: (p: ExtractProgress) => void,
): Promise<Omit<PdfText, "token" | "originalName">> {
  const { doc, close } = await openPdf(bytes);
  try {
    const pages: PdfText["pages"] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const pieces: TextPiece[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        pieces.push({ str: item.str, x, y, width: item.width, height: item.height, hasEOL: item.hasEOL });
      }
      pages.push({ lines: piecesToLines(pieces) });
      page.cleanup();
      onProgress?.({ page: n, pages: doc.numPages });
    }
    const [outline, metadataTitle] = await Promise.all([readOutline(doc), readTitle(doc)]);
    return { pages, outline, metadataTitle };
  } finally {
    await close();
  }
}

async function readTitle(doc: PDFDocumentProxy): Promise<string | null> {
  try {
    const meta = await doc.getMetadata();
    const info = meta.info as { Title?: unknown } | undefined;
    return typeof info?.Title === "string" ? info.Title : null;
  } catch {
    return null;
  }
}

interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineNode[];
}

/** Índice del PDF (sus marcadores) hasta tres niveles, con la página de cada entrada. */
async function readOutline(doc: PDFDocumentProxy): Promise<PdfText["outline"]> {
  const out: PdfText["outline"] = [];
  let tree: OutlineNode[] | null = null;
  try {
    tree = (await doc.getOutline()) as OutlineNode[] | null;
  } catch {
    return out;
  }
  async function pageOf(dest: OutlineNode["dest"]): Promise<number | null> {
    try {
      const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
      if (!Array.isArray(explicit) || explicit.length === 0) return null;
      const target = explicit[0];
      if (typeof target === "number") return target + 1;
      if (target && typeof target === "object") {
        return (await doc.getPageIndex(target as Parameters<PDFDocumentProxy["getPageIndex"]>[0])) + 1;
      }
    } catch {
      // Un marcador roto no impide importar.
    }
    return null;
  }
  async function walk(nodes: OutlineNode[], level: number) {
    for (const node of nodes) {
      if (out.length >= 500) return;
      const page = await pageOf(node.dest);
      if (page !== null && node.title.trim()) out.push({ title: node.title, level, page });
      if (level < 3 && node.items?.length) await walk(node.items, level + 1);
    }
  }
  if (tree) await walk(tree, 1);
  return out;
}
