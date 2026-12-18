import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  documentBlocks,
  documentSections,
  searchDocuments,
  type DocumentSummary,
  type SearchHit,
  type StoredBlock,
  type StoredSection,
} from "../lib/backend";
import { byChapter, conceptsByBlock, conceptsOnPage, type Concept } from "../lib/concepts";
import { snippetParts } from "../lib/highlight";
import { BlockText } from "./BlockText";
import { PdfPages, type Target } from "./PdfPages";

export interface ReaderGoal {
  page?: number;
  block?: number;
  query?: string;
}

export interface DocumentReaderHandle {
  focusFind: () => void;
}

interface Props {
  doc: DocumentSummary;
  goal: ReaderGoal | null;
  onBack: () => void;
  /** A dónde vuelve el botón de atrás. */
  backTo?: "library" | "ask" | "study";
  /** Conceptos aprobados del documento: las estrellas de este planeta. */
  concepts?: Concept[];
  onOpenStar?: (conceptId: number) => void;
}

type Side = "contents" | "stars";

type Mode = "pages" | "text";

const NIGHT_KEY = "kaizu.lectura.noche";

function readNight(): boolean {
  try {
    return localStorage.getItem(NIGHT_KEY) !== "no";
  } catch {
    return true;
  }
}

/** Lector de un documento: páginas del PDF o texto corrido, con índice y búsqueda. */
export const DocumentReader = forwardRef<DocumentReaderHandle, Props>(function DocumentReader(
  { doc, goal, onBack, backTo = "library", concepts = [], onOpenStar },
  ref,
) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(doc.kind === "pdf" ? "pages" : "text");
  const [night, setNight] = useState(readNight);
  const [blocks, setBlocks] = useState<StoredBlock[] | null>(null);
  const [sections, setSections] = useState<StoredSection[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(goal?.query ?? "");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [page, setPage] = useState<{ page: number; pages: number } | null>(null);
  const [side, setSide] = useState<Side>("contents");
  const onThisPage = useMemo(
    () => (page && mode === "pages" ? conceptsOnPage(concepts, page.page) : new Set<number>()),
    [concepts, page, mode],
  );
  const starts = useMemo(() => conceptsByBlock(concepts), [concepts]);
  const seq = useRef(0);
  const scroll = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useImperativeHandle(ref, () => ({
    focusFind: () => {
      findRef.current?.focus();
      findRef.current?.select();
    },
  }));

  const go = useCallback((to: Omit<Target, "seq">) => {
    seq.current += 1;
    setTarget({ ...to, seq: seq.current });
  }, []);

  useEffect(() => {
    let alive = true;
    setBlocks(null);
    setError(null);
    Promise.all([documentBlocks(doc.id), documentSections(doc.id)])
      .then(([b, s]) => {
        if (!alive) return;
        setBlocks(b);
        setSections(s);
      })
      .catch((e: unknown) => alive && setError(String(e)));
    headingRef.current?.focus();
    return () => {
      alive = false;
    };
  }, [doc.id]);

  // Llegar desde la búsqueda global o desde un planeta.
  useEffect(() => {
    if (!goal) return;
    if (goal.query !== undefined) setQuery(goal.query);
    if (goal.block !== undefined && doc.kind === "docx") go({ block: goal.block });
    else if (goal.page !== undefined) go({ page: goal.page, block: goal.block });
  }, [goal, doc.kind, go]);

  // Buscar dentro del documento.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      searchDocuments(q, doc.id, 100)
        .then((h) => alive && setHits(h))
        .catch(() => alive && setHits([]));
    }, 160);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, doc.id]);

  const onPage = useCallback((p: number, pages: number) => setPage({ page: p, pages }), []);
  const onError = useCallback((message: string) => setError(message), []);

  function toggleNight() {
    setNight((n) => {
      try {
        localStorage.setItem(NIGHT_KEY, n ? "no" : "si");
      } catch {
        // Sin almacenamiento: solo dura esta sesión.
      }
      return !n;
    });
  }

  function openHit(h: SearchHit) {
    if (mode === "pages" && h.page) go({ page: h.page });
    else go({ block: h.block ?? undefined, page: h.page ?? undefined });
  }

  function openConcept(c: Concept) {
    const s = c.sources[0];
    if (!s) return;
    if (mode === "pages" && s.page) go({ page: s.page });
    else go({ block: s.blockStart ?? undefined, page: s.page ?? undefined });
  }

  function openSection(s: StoredSection) {
    if (mode === "pages" && s.page) go({ page: s.page });
    else go({ block: s.block ?? undefined, page: s.page ?? undefined });
  }

  return (
    <main className="doc-reader" aria-labelledby="doc-title">
      <header className="doc-toolbar">
        <button type="button" className="ghost-button" aria-label={t(backTo === "ask" ? "reader.backAskLabel" : backTo === "study" ? "reader.backStudyLabel" : "reader.backLabel")}
          onClick={onBack}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t(backTo === "ask" ? "reader.backAsk" : backTo === "study" ? "reader.backStudy" : "reader.back")}</span>
        </button>
        <h1 id="doc-title" ref={headingRef} tabIndex={-1}>
          {doc.title}
        </h1>
        <div className="doc-tools">
          {doc.kind === "pdf" && (
            <>
              <div className="segmented" role="group" aria-label={t("reader.modeLabel")}>
                {(["pages", "text"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => {
                      if (m === "text" && mode === "pages" && page) go({ page: page.page });
                      setMode(m);
                    }}
                  >
                    {t(m === "pages" ? "reader.modePages" : "reader.modeText")}
                  </button>
                ))}
              </div>
              {mode === "pages" && (
                <button
                  type="button"
                  className="ghost-button"
                  aria-pressed={night}
                  title={t("reader.nightHint")}
                  onClick={toggleNight}
                >
                  {t("reader.night")}
                </button>
              )}
            </>
          )}
          {mode === "pages" && page && (
            <span className="page-indicator" aria-live="polite">
              {t("reader.pageOf", { page: page.page, pages: page.pages })}
            </span>
          )}
        </div>
      </header>

      <div className="doc-body">
        <aside className="doc-side" aria-label={t("reader.contents")}>
          <label className="find-box">
            <span className="visually-hidden">{t("reader.find")}</span>
            <input
              ref={findRef}
              type="search"
              placeholder={t("reader.findPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && hits?.[0]) openHit(hits[0]);
                if (e.key === "Escape") setQuery("");
              }}
              spellCheck={false}
            />
          </label>
          {hits !== null ? (
            <div className="side-list">
              <p className="side-title" aria-live="polite">
                {hits.length ? t("reader.hits", { count: hits.length }) : t("reader.noHits")}
              </p>
              <ul>
                {hits.map((h, i) => (
                  <li key={i}>
                    <button type="button" className="hit" onClick={() => openHit(h)}>
                      {h.page !== null && <span className="hit-page">{t("reader.page", { page: h.page })}</span>}
                      <span className="hit-snippet">
                        {snippetParts(h.snippet).map((p, j) => (p.mark ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
            {concepts.length > 0 && (
              <div className="segmented side-tabs" role="group" aria-label={t("reader.sideLabel")}>
                <button type="button" aria-pressed={side === "contents"} onClick={() => setSide("contents")}>
                  {t("reader.contents")}
                </button>
                <button type="button" aria-pressed={side === "stars"} onClick={() => setSide("stars")}>
                  {t("reader.stars", { count: concepts.length })}
                </button>
              </div>
            )}
            {side === "stars" && concepts.length > 0 ? (
              <div className="side-list star-side">
                <p className="side-title" aria-live="polite">
                  {mode === "pages" && page
                    ? t("reader.starsOnPage", { count: onThisPage.size, page: page.page })
                    : t("reader.starsLead")}
                </p>
                {byChapter(concepts).map((g) => (
                  <div key={g.chapter} className="star-group">
                    <p className="star-chapter">{g.chapter}</p>
                    <ul>
                      {g.items.map((c) => (
                        <li key={c.id} className="star-row" data-here={onThisPage.has(c.id)}>
                          <button type="button" className="toc-item" onClick={() => openConcept(c)}>
                            <span className="star-glyph" aria-hidden="true" />
                            <span>{c.name}</span>
                            {c.sources[0]?.page != null && <span className="toc-page">{c.sources[0].page}</span>}
                          </button>
                          {onOpenStar && (
                            <button
                              type="button"
                              className="icon-button star-jump"
                              aria-label={t("reader.showStar", { name: c.name })}
                              title={t("reader.showStar", { name: c.name })}
                              onClick={() => onOpenStar(c.id)}
                            >
                              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                                <circle cx="8" cy="8" r="2.4" fill="currentColor" />
                                <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
                              </svg>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
            <nav className="side-list" aria-label={t("reader.contents")}>
              <p className="side-title">{t("reader.contents")}</p>
              {sections.length === 0 ? (
                <p className="muted">{t("reader.noContents")}</p>
              ) : (
                <ul>
                  {sections.map((s, i) => (
                    <li key={i} style={{ paddingLeft: `${(Math.min(s.level, 4) - 1) * 12}px` }}>
                      <button type="button" className="toc-item" data-level={s.level} onClick={() => openSection(s)}>
                        <span>{s.title}</span>
                        {s.page !== null && <span className="toc-page">{s.page}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </nav>
            )}
            </>
          )}
        </aside>

        <div className="doc-scroll" ref={scroll} tabIndex={0} aria-label={t("reader.label")} data-mode={mode}>
          {error ? (
            <p className="error-text doc-message" role="alert">
              {t("reader.failed", { error })}
            </p>
          ) : mode === "pages" && doc.kind === "pdf" ? (
            <PdfPages
              documentId={doc.id}
              night={night}
              target={target}
              scrollRoot={scroll}
              onPage={onPage}
              onError={onError}
            />
          ) : blocks === null ? (
            <p className="muted doc-message">{t("reader.loading")}</p>
          ) : (
            <article className="doc-text">
              <BlockText blocks={blocks} query={query} target={target} starts={starts} onStar={onOpenStar} />
            </article>
          )}
        </div>
      </div>
    </main>
  );
});
