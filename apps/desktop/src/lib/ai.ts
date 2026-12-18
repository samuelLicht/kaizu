import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./backend";

export type SetupStep = "engine" | "devices" | "embed" | "chat";

export interface SetupState {
  running: boolean;
  step: SetupStep | null;
  verifying: boolean;
  item: string;
  doneBytes: number;
  totalBytes: number;
  error: string | null;
}

export interface ModelInfo {
  name: string;
  sizeBytes: number;
  ready: boolean;
}

export interface AiStatus {
  gpu: { name: string; vramBytes: number } | null;
  ramBytes: number;
  usesGpu: boolean;
  chat: ModelInfo;
  embed: ModelInfo;
  engineReady: boolean;
  downloadBytes: number;
  remainingBytes: number;
  installed: boolean;
  setup: SetupState;
  running: boolean;
  vectorsDone: number;
  vectorsTotal: number;
  indexing: boolean;
  indexError: string | null;
}

export interface Source {
  n: number;
  chunkId: number;
  documentId: number;
  documentTitle: string;
  page: number | null;
  block: number | null;
  section: string | null;
  text: string;
}

export interface AskResult {
  answer: string;
  notFound: boolean;
  sources: Source[];
  cited: number[];
  removed: number;
}

export async function aiStatus(): Promise<AiStatus | null> {
  if (!isDesktop()) return null;
  return invoke<AiStatus>("ai_status");
}

export const aiInstall = () => invoke<void>("ai_install");
export const aiCancel = () => invoke<void>("ai_cancel");
export const aiAsk = (question: string, documentId: number | null, requestId: number) =>
  invoke<AskResult>("ai_ask", { question, documentId, requestId });

export function onAnswerDelta(handler: (requestId: number, delta: string) => void): Promise<() => void> {
  return listen<{ requestId: number; delta: string }>("ai-answer", (e) =>
    handler(e.payload.requestId, e.payload.delta),
  );
}

/** Avisa cuando termina la instalación o el cálculo de vectores. */
export function onAiChange(handler: () => void): Promise<() => void> {
  return Promise.all([listen("ai-setup-done", handler), listen("ai-index-done", handler)]).then(
    (stops) => () => stops.forEach((s) => s()),
  );
}

/** 5 680 522 464 → "5,7 GB". */
export function formatBytes(bytes: number): string {
  const gb = bytes / 1e9;
  if (gb >= 1) return `${gb.toLocaleString("es-CO", { maximumFractionDigits: 1 })} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString("es-CO")} MB`;
}

export type AnswerPart = { kind: "text"; text: string } | { kind: "cite"; n: number };

/** Parte la respuesta en texto y citas [n] para mostrarlas como enlaces. */
export function splitCitations(answer: string, sourceCount: number): AnswerPart[] {
  const parts: AnswerPart[] = [];
  const re = /\[(\d{1,2})\]/g;
  let last = 0;
  for (const m of answer.matchAll(re)) {
    const n = Number(m[1]);
    if (n < 1 || n > sourceCount) continue;
    const at = m.index ?? 0;
    if (at > last) parts.push({ kind: "text", text: answer.slice(last, at) });
    parts.push({ kind: "cite", n });
    last = at + m[0].length;
  }
  if (last < answer.length) parts.push({ kind: "text", text: answer.slice(last) });
  return parts;
}
