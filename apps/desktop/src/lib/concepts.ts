import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isDesktop } from "./backend";

export interface SourceRef {
  chunkId: number;
  page: number | null;
  blockStart: number | null;
  blockEnd: number | null;
}

/** Un concepto aprobado: una estrella del universo. */
export interface Concept {
  id: number;
  documentId: number;
  chapter: string;
  name: string;
  summary: string;
  sources: SourceRef[];
}

/** Lo que propuso la IA y espera tu revisión. */
export interface Proposal {
  id: number;
  documentId: number;
  part: number;
  chapter: string;
  name: string;
  summary: string;
  pages: number[];
  chunkIds: number[];
}

export interface ConceptJob {
  documentId: number;
  status: "queued" | "running" | "done" | "failed";
  nextPart: number;
  totalParts: number;
  error: string | null;
}

/** Estado FSRS de una tarjeta, con los nombres de ts-fsrs. */
export interface Schedule {
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
}

export interface Card extends Schedule {
  id: number;
  conceptId: number;
  documentId: number;
  front: string;
  back: string;
}

export interface CardProposal {
  id: number;
  documentId: number;
  conceptId: number;
  conceptName: string;
  front: string;
  back: string;
}

export interface ConceptsState {
  jobs: ConceptJob[];
  working: boolean;
  proposals: Proposal[];
  concepts: Concept[];
  cardJobs: ConceptJob[];
  cardProposals: CardProposal[];
  cards: Card[];
}

export interface PartSummary {
  part: number;
  title: string;
  summary: string;
  pageStart: number | null;
  pageEnd: number | null;
}

export const PAUSED = "cancelado";

export const EMPTY_CONCEPTS: ConceptsState = {
  jobs: [],
  working: false,
  proposals: [],
  concepts: [],
  cardJobs: [],
  cardProposals: [],
  cards: [],
};

export const conceptsState = () => invoke<ConceptsState>("concepts_state");
export const conceptsPropose = (documentId: number) => invoke<void>("concepts_propose", { documentId });
export const conceptsPause = (documentId: number) => invoke<void>("concepts_pause", { documentId });
export const proposalApprove = (id: number, name: string, summary: string) =>
  invoke<number>("proposal_approve", { id, name, summary });
export const proposalReject = (id: number) => invoke<void>("proposal_reject", { id });
export const conceptUpdate = (id: number, name: string, summary: string) =>
  invoke<void>("concept_update", { id, name, summary });
export const conceptDelete = (id: number) => invoke<void>("concept_delete", { id });
export const partSummaries = (documentId: number) => invoke<PartSummary[]>("part_summaries", { documentId });

export const cardsPropose = (documentId: number) => invoke<void>("cards_propose", { documentId });
export const cardProposalApprove = (id: number, front: string, back: string) =>
  invoke<number>("card_proposal_approve", { id, front, back, now: new Date().toISOString() });
export const cardProposalReject = (id: number) => invoke<void>("card_proposal_reject", { id });
export const cardCreate = (conceptId: number, front: string, back: string) =>
  invoke<number>("card_create", { conceptId, front, back, now: new Date().toISOString() });
export const cardUpdate = (id: number, front: string, back: string) => invoke<void>("card_update", { id, front, back });
export const cardDelete = (id: number) => invoke<void>("card_delete", { id });
export const cardReview = (id: number, rating: number, next: Schedule, reviewedAt: string) =>
  invoke<void>("card_review", { id, rating, next, reviewedAt });

/** Estado de conceptos de toda la biblioteca, al día con los avisos del núcleo. */
export function useConcepts(): ConceptsState & { refresh: () => void; patchCard: (id: number, next: Schedule) => void } {
  const [state, setState] = useState<ConceptsState>(EMPTY_CONCEPTS);
  const refresh = useCallback(() => {
    if (!isDesktop()) return;
    conceptsState()
      .then(setState)
      .catch(() => undefined);
  }, []);
  /** Cambia una tarjeta en memoria tras un repaso, sin volver a pedir todo. */
  const patchCard = useCallback((id: number, next: Schedule) => {
    setState((s) => ({ ...s, cards: s.cards.map((c) => (c.id === id ? { ...c, ...next } : c)) }));
  }, []);

  useEffect(() => {
    if (!isDesktop()) return;
    refresh();
    let stop: (() => void) | undefined;
    let alive = true;
    listen("concepts-changed", refresh).then((s) => {
      if (alive) stop = s;
      else s();
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, [refresh]);

  return { ...state, refresh, patchCard };
}

/** Agrupa por capítulo, en el orden en que llegan. */
export function byChapter<T extends { chapter: string }>(items: T[]): { chapter: string; items: T[] }[] {
  const groups: { chapter: string; items: T[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.chapter === item.chapter) last.items.push(item);
    else groups.push({ chapter: item.chapter, items: [item] });
  }
  return groups;
}

/** La primera página o bloque donde aparece un concepto, para abrir el lector. */
export function firstSource(c: Concept): { page?: number; block?: number } {
  const s = c.sources[0];
  if (!s) return {};
  return { page: s.page ?? undefined, block: s.blockStart ?? undefined };
}

/** Conceptos que aparecen en una página. */
export function conceptsOnPage(concepts: Concept[], page: number): Set<number> {
  return new Set(concepts.filter((c) => c.sources.some((s) => s.page === page)).map((c) => c.id));
}

/** Para cada bloque que abre una fuente, los conceptos que nacen ahí. */
export function conceptsByBlock(concepts: Concept[]): Map<number, Concept[]> {
  const map = new Map<number, Concept[]>();
  for (const c of concepts) {
    for (const s of c.sources) {
      if (s.blockStart === null) continue;
      const list = map.get(s.blockStart) ?? [];
      if (!list.includes(c)) list.push(c);
      map.set(s.blockStart, list);
    }
  }
  return map;
}
