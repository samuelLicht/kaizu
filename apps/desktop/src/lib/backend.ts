import { invoke } from "@tauri-apps/api/core";

export type Tier = "alto" | "medio" | "liviano";

export interface AppInfo {
  version: string;
  schemaVersion: number;
  documentCount: number;
  ramBytes: number;
  profile: { tier: Tier; render: "universo3d" | "universo2d" };
}

/** True cuando la interfaz corre dentro de la app de escritorio. */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Datos del equipo y de la base. En la versión web devuelve null. */
export async function loadAppInfo(): Promise<AppInfo | null> {
  if (!isDesktop()) return null;
  return invoke<AppInfo>("app_info");
}

// ---------------------------------------------------------------- biblioteca

export interface DocumentSummary {
  id: number;
  kind: "pdf" | "docx";
  title: string;
  originalName: string;
  pageCount: number | null;
  emptyPages: number;
  sizeBytes: number;
  importedAt: string;
  wordCount: number;
  /** Títulos de primer nivel: las lunas del planeta. */
  topSections: string[];
}

export interface StoredBlock {
  kind: "heading" | "paragraph" | "list" | "cell";
  level: number | null;
  page: number | null;
  text: string;
}

export interface StoredSection {
  title: string;
  level: number;
  page: number | null;
  block: number | null;
}

export interface SearchHit {
  documentId: number;
  documentTitle: string;
  page: number | null;
  block: number | null;
  section: string | null;
  /** Extracto con las palabras encontradas entre \uE000 y \uE001. */
  snippet: string;
}

export type Prepared =
  | { status: "duplicate"; documentId: number; title: string }
  | { status: "done"; documentId: number; title: string }
  | { status: "needsText"; token: string; title: string };

export interface PdfLine {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfText {
  token: string;
  originalName: string;
  metadataTitle: string | null;
  pages: { lines: PdfLine[] }[];
  outline: { title: string; level: number; page: number }[];
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  if (!isDesktop()) return [];
  return invoke<DocumentSummary[]>("library_list");
}

export const importPrepare = (path: string) => invoke<Prepared>("import_prepare", { path });
export const importStagedBytes = (token: string) =>
  invoke<ArrayBuffer>("import_staged_bytes", { token });
export const importFinishPdf = (text: PdfText) => invoke<Prepared>("import_finish_pdf", { text });
export const importCancel = (token: string) => invoke<void>("import_cancel", { token });
export const deleteDocument = (id: number) => invoke<void>("library_delete", { id });
export const renameDocument = (id: number, title: string) =>
  invoke<boolean>("library_rename", { id, title });
export const documentBytes = (id: number) => invoke<ArrayBuffer>("document_bytes", { id });
export const documentBlocks = (id: number) => invoke<StoredBlock[]>("document_blocks", { id });
export const documentSections = (id: number) => invoke<StoredSection[]>("document_sections", { id });

export async function searchDocuments(
  query: string,
  documentId?: number,
  limit = 30,
): Promise<SearchHit[]> {
  if (!isDesktop() || !query.trim()) return [];
  return invoke<SearchHit[]>("search_documents", { query, documentId: documentId ?? null, limit });
}
