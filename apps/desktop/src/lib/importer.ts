import {
  importCancel,
  importFinishPdf,
  importPrepare,
  importStagedBytes,
  type Prepared,
} from "./backend";
import { extractPdfText } from "./pdf";

export type ImportState =
  | { phase: "waiting" }
  | { phase: "copying" }
  | { phase: "reading"; page: number; pages: number }
  | { phase: "saving" }
  | { phase: "done"; documentId: number; title: string }
  | { phase: "duplicate"; documentId: number; title: string }
  | { phase: "failed"; error: string };

export interface ImportItem {
  key: string;
  path: string;
  name: string;
  state: ImportState;
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function finished(p: Prepared): ImportState {
  if (p.status === "duplicate") return { phase: "duplicate", documentId: p.documentId, title: p.title };
  if (p.status === "done") return { phase: "done", documentId: p.documentId, title: p.title };
  return { phase: "failed", error: "la importación quedó a medias" };
}

function message(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "error desconocido";
}

/** Importa un archivo: copia, texto (si es PDF) y guardado. */
export async function importOne(path: string, update: (s: ImportState) => void): Promise<ImportState> {
  let token: string | null = null;
  try {
    update({ phase: "copying" });
    const prepared = await importPrepare(path);
    if (prepared.status !== "needsText") {
      const state = finished(prepared);
      update(state);
      return state;
    }
    token = prepared.token;
    const bytes = await importStagedBytes(token);
    const text = await extractPdfText(bytes, ({ page, pages }) => update({ phase: "reading", page, pages }));
    update({ phase: "saving" });
    const result = await importFinishPdf({ token, originalName: fileName(path), ...text });
    token = null;
    const state = finished(result);
    update(state);
    return state;
  } catch (e) {
    if (token) await importCancel(token).catch(() => {});
    const msg = message(e);
    const state: ImportState = {
      phase: "failed",
      error: /password|contraseña/i.test(msg) ? "el PDF tiene contraseña" : msg,
    };
    update(state);
    return state;
  }
}
