// Núcleo de mentira para la demo web: los mismos comandos que el de Rust, en memoria.
import type { DocumentSummary, SearchHit, StoredBlock, StoredSection } from "../lib/backend";
import type { Card, CardProposal, Concept, ConceptJob, ConceptsState, PartSummary, Proposal, Schedule } from "../lib/concepts";
import { CARD_PROPOSALS, CARDS, CONCEPTS, DOCS, PROPOSALS, SUMMARIES, type History } from "./data";

const DAY = 86_400_000;
export const NO_AI = "La demo web no tiene IA. Descarga la app para que lea tus propios documentos.";

interface Doc {
  summary: DocumentSummary;
  blocks: StoredBlock[];
  sections: StoredSection[];
}

function parse(lines: string[]): { blocks: StoredBlock[]; sections: StoredSection[] } {
  const blocks: StoredBlock[] = [];
  const sections: StoredSection[] = [];
  for (const line of lines) {
    const m = /^(#{1,2}) (.*)$/.exec(line);
    if (m) {
      const level = m[1]!.length;
      sections.push({ title: m[2]!, level, page: null, block: blocks.length });
      blocks.push({ kind: "heading", level, page: null, text: m[2]! });
    } else if (line.startsWith("- ")) {
      blocks.push({ kind: "list", level: null, page: null, text: line.slice(2) });
    } else {
      blocks.push({ kind: "paragraph", level: null, page: null, text: line });
    }
  }
  return { blocks, sections };
}

function schedule(history: History, now: number, seed = 0): Schedule {
  const iso = (t: number) => new Date(t).toISOString();
  switch (history) {
    case "new":
      return { state: 0, due: iso(now), stability: 0, difficulty: 0, elapsedDays: 0, scheduledDays: 0, learningSteps: 0, reps: 0, lapses: 0, lastReview: null };
    case "due":
      return { state: 2, due: iso(now - DAY), stability: 3, difficulty: 5, elapsedDays: 1, scheduledDays: 3, learningSteps: 0, reps: 2, lapses: 0, lastReview: iso(now - 4 * DAY) };
    case "fresh":
      return { state: 2, due: iso(now + 10 * DAY), stability: 12, difficulty: 4, elapsedDays: 3, scheduledDays: 11, learningSteps: 0, reps: 4, lapses: 0, lastReview: iso(now - DAY) };
    case "fading":
      // Cada tarjeta olvidada va a su propio ritmo, para que no recuerden todas igual.
      return { state: 2, due: iso(now - 28 * DAY), stability: [0.6, 1.2, 1.6][seed % 3]!, difficulty: 7, elapsedDays: 2, scheduledDays: 2, learningSteps: 0, reps: 3, lapses: 1, lastReview: iso(now - 30 * DAY) };
  }
}

function build() {
  const now = Date.now();
  const docs = new Map<number, Doc>();
  for (const d of DOCS) {
    const { blocks, sections } = parse(d.lines);
    const words = blocks.reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0);
    docs.set(d.id, {
      blocks,
      sections,
      summary: {
        id: d.id,
        kind: "docx",
        title: d.title,
        originalName: d.originalName,
        pageCount: null,
        emptyPages: 0,
        sizeBytes: 12_000 + words * 7,
        importedAt: d.importedAt,
        wordCount: words,
        topSections: sections.filter((s) => s.level === 1).map((s) => s.title),
      },
    });
  }
  const source = (block: number) => ({ chunkId: block + 1, page: null, blockStart: block, blockEnd: block });
  const concepts: Concept[] = CONCEPTS.map((c) => ({
    id: c.id,
    documentId: c.documentId,
    chapter: c.chapter,
    name: c.name,
    summary: c.summary,
    sources: [source(c.block)],
  }));
  const docOf = (conceptId: number) => concepts.find((c) => c.id === conceptId)?.documentId ?? 0;
  const cards: Card[] = CARDS.map(([conceptId, front, back, history], i) => ({
    id: i + 1,
    conceptId,
    documentId: docOf(conceptId),
    front,
    back,
    ...schedule(history, now, i),
  }));
  const proposals: Proposal[] = PROPOSALS.map((p, i) => ({
    id: 100 + i,
    documentId: p.documentId,
    part: 1,
    chapter: p.chapter,
    name: p.name,
    summary: p.summary,
    pages: [],
    chunkIds: [p.block + 1],
  }));
  const proposalBlocks = new Map(PROPOSALS.map((p, i) => [100 + i, p.block]));
  const cardProposals: CardProposal[] = CARD_PROPOSALS.map(([conceptId, front, back], i) => ({
    id: 200 + i,
    documentId: docOf(conceptId),
    conceptId,
    conceptName: concepts.find((c) => c.id === conceptId)?.name ?? "",
    front,
    back,
  }));
  const job = (documentId: number): ConceptJob => ({ documentId, status: "done", nextPart: 2, totalParts: 2, error: null });
  return {
    docs,
    concepts,
    cards,
    proposals,
    proposalBlocks,
    cardProposals,
    jobs: [job(1), job(2)],
    cardJobs: [job(1), job(2)],
    nextId: 1000,
  };
}

let db: ReturnType<typeof build> | null = null;
const state = () => (db ??= build());

/** Vuelve a los datos de ejemplo; para las pruebas. */
export function resetDemo() {
  db = null;
}

/** Minúsculas y sin tildes, sin cambiar el largo del texto. */
const fold = (s: string) =>
  [...s.toLowerCase()].map((ch) => ch.normalize("NFD")[0] ?? ch).join("");

function search(query: string, documentId: number | null, limit: number): SearchHit[] {
  const q = fold(query.trim());
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const doc of state().docs.values()) {
    if (documentId !== null && doc.summary.id !== documentId) continue;
    let section: string | null = null;
    doc.blocks.forEach((b, i) => {
      if (b.kind === "heading") section = b.text;
      const at = fold(b.text).indexOf(q);
      if (at < 0 || hits.length >= limit) return;
      const from = Math.max(0, at - 60);
      const to = Math.min(b.text.length, at + q.length + 80);
      const snippet =
        (from > 0 ? "…" : "") +
        b.text.slice(from, at) +
        "\uE000" +
        b.text.slice(at, at + q.length) +
        "\uE001" +
        b.text.slice(at + q.length, to) +
        (to < b.text.length ? "…" : "");
      hits.push({ documentId: doc.summary.id, documentTitle: doc.summary.title, page: null, block: i, section, snippet });
    });
  }
  return hits;
}

const text = (v: unknown, max: number) => {
  const s = String(v ?? "").trim();
  if (!s) throw new Error("No puede quedar vacío.");
  return s.slice(0, max);
};

function newCard(conceptId: number, front: string, back: string, now: string): Card {
  const s = state();
  const concept = s.concepts.find((c) => c.id === conceptId);
  if (!concept) throw new Error("Ese concepto ya no existe.");
  return {
    id: s.nextId++,
    conceptId,
    documentId: concept.documentId,
    front: text(front, 300),
    back: text(back, 600),
    state: 0,
    due: now,
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
  };
}

export async function handle(cmd: string, a: Record<string, unknown>): Promise<unknown> {
  const s = state();
  const id = Number(a.id);
  switch (cmd) {
    case "library_list":
      return [...s.docs.values()].map((d) => d.summary);
    case "library_delete": {
      s.docs.delete(id);
      const gone = new Set(s.concepts.filter((c) => c.documentId === id).map((c) => c.id));
      s.concepts = s.concepts.filter((c) => c.documentId !== id);
      s.cards = s.cards.filter((c) => !gone.has(c.conceptId));
      s.proposals = s.proposals.filter((p) => p.documentId !== id);
      s.cardProposals = s.cardProposals.filter((p) => p.documentId !== id);
      s.jobs = s.jobs.filter((j) => j.documentId !== id);
      s.cardJobs = s.cardJobs.filter((j) => j.documentId !== id);
      return null;
    }
    case "library_rename": {
      const d = s.docs.get(id);
      if (d) d.summary = { ...d.summary, title: text(a.title, 200) };
      return Boolean(d);
    }
    case "document_blocks":
      return s.docs.get(id)?.blocks ?? [];
    case "document_sections":
      return s.docs.get(id)?.sections ?? [];
    case "search_documents":
      return search(String(a.query ?? ""), a.documentId == null ? null : Number(a.documentId), Number(a.limit ?? 30));
    case "concepts_state":
      return {
        jobs: s.jobs,
        working: false,
        proposals: s.proposals,
        concepts: s.concepts,
        cardJobs: s.cardJobs,
        cardProposals: s.cardProposals,
        cards: s.cards,
      } satisfies ConceptsState;
    case "part_summaries":
      return (SUMMARIES[Number(a.documentId)] ?? []).map(
        (p, i): PartSummary => ({ part: i, title: p.title, summary: p.summary, pageStart: null, pageEnd: null }),
      );
    case "concepts_propose":
    case "cards_propose":
      throw new Error(NO_AI);
    case "concepts_pause":
      return null;
    case "proposal_approve": {
      const p = s.proposals.find((x) => x.id === id);
      if (!p) throw new Error("Esa propuesta ya no existe.");
      const block = s.proposalBlocks.get(id) ?? 0;
      const concept: Concept = {
        id: s.nextId++,
        documentId: p.documentId,
        chapter: p.chapter,
        name: text(a.name, 80),
        summary: String(a.summary ?? "").slice(0, 600),
        sources: [{ chunkId: block + 1, page: null, blockStart: block, blockEnd: block }],
      };
      s.concepts = [...s.concepts, concept];
      s.proposals = s.proposals.filter((x) => x.id !== id);
      return concept.id;
    }
    case "proposal_reject":
      s.proposals = s.proposals.filter((x) => x.id !== id);
      return null;
    case "concept_update":
      s.concepts = s.concepts.map((c) =>
        c.id === id ? { ...c, name: text(a.name, 80), summary: String(a.summary ?? "").slice(0, 600) } : c,
      );
      return null;
    case "concept_delete":
      s.concepts = s.concepts.filter((c) => c.id !== id);
      s.cards = s.cards.filter((c) => c.conceptId !== id);
      s.cardProposals = s.cardProposals.filter((c) => c.conceptId !== id);
      return null;
    case "card_proposal_approve": {
      const p = s.cardProposals.find((x) => x.id === id);
      if (!p) throw new Error("Esa propuesta ya no existe.");
      const card = newCard(p.conceptId, String(a.front), String(a.back), String(a.now));
      s.cards = [...s.cards, card];
      s.cardProposals = s.cardProposals.filter((x) => x.id !== id);
      return card.id;
    }
    case "card_proposal_reject":
      s.cardProposals = s.cardProposals.filter((x) => x.id !== id);
      return null;
    case "card_create": {
      const card = newCard(Number(a.conceptId), String(a.front), String(a.back), String(a.now));
      s.cards = [...s.cards, card];
      return card.id;
    }
    case "card_update":
      s.cards = s.cards.map((c) => (c.id === id ? { ...c, front: text(a.front, 300), back: text(a.back, 600) } : c));
      return null;
    case "card_delete":
      s.cards = s.cards.filter((c) => c.id !== id);
      return null;
    case "card_review": {
      const next = a.next as Schedule;
      s.cards = s.cards.map((c) => (c.id === id ? { ...c, ...next } : c));
      return null;
    }
    case "reviews_since":
      return [];
    default:
      throw new Error("Esto no está en la demo web.");
  }
}
