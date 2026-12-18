import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentSummary } from "../lib/backend";
import { shuffle } from "../lib/cards";
import { byChapter, firstSource, partSummaries, type Card, type Concept, type PartSummary } from "../lib/concepts";

export type GuideMode = "summary" | "guide" | "cards" | "questions";

const MODES: GuideMode[] = ["summary", "guide", "cards", "questions"];
const PRACTICE_SIZE = 10;

interface Props {
  doc: DocumentSummary;
  mode: GuideMode;
  concepts: Concept[];
  cards: Card[];
  onReview: () => void;
  onMode: (mode: GuideMode) => void;
  onOpenPage: (goal: { page?: number; block?: number }) => void;
  onOpenStar: (conceptId: number) => void;
  onBack: () => void;
}

/** El resumen por partes y la guía de conceptos de un documento. */
export function StudyGuide({ doc, mode, concepts, cards, onReview, onMode, onOpenPage, onOpenStar, onBack }: Props) {
  const { t } = useTranslation();
  const [parts, setParts] = useState<PartSummary[] | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    partSummaries(doc.id)
      .then((p) => alive && setParts(p))
      .catch(() => alive && setParts([]));
    return () => {
      alive = false;
    };
  }, [doc.id]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [mode]);

  return (
    <main className="review-view guide-view" aria-labelledby="guide-title">
      <div className="review-inner">
        <button type="button" className="ghost-button" onClick={onBack}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t("review.back")}</span>
        </button>
        <p className="kicker">{doc.title}</p>
        <h1 id="guide-title" ref={headingRef} tabIndex={-1}>
          {t(`panel.${mode}`)}
        </h1>
        <div className="segmented guide-tabs" role="group" aria-label={t("guide.modeLabel")}>
          {MODES.map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => onMode(m)}>
              {t(`guide.tab_${m}`)}
            </button>
          ))}
        </div>

        {mode === "cards" ? (
          <CardList cards={cards} concepts={concepts} onReview={onReview} onOpenStar={onOpenStar} />
        ) : mode === "questions" ? (
          <Practice key={doc.id} cards={cards} concepts={concepts} />
        ) : mode === "summary" ? (
          parts === null ? (
            <p className="muted">{t("reader.loading")}</p>
          ) : parts.length === 0 ? (
            <p className="panel-note">{t("guide.noSummary")}</p>
          ) : (
            <>
              <p className="review-lead">{t("guide.summaryLead")}</p>
              <ol className="summary-list">
                {parts.map((p) => (
                  <li key={p.part}>
                    <h2>{p.title}</h2>
                    <p>{p.summary}</p>
                    {p.pageStart !== null && (
                      <button type="button" className="link-button" onClick={() => onOpenPage({ page: p.pageStart ?? undefined })}>
                        {p.pageEnd !== null && p.pageEnd !== p.pageStart
                          ? t("guide.readPages", { from: p.pageStart, to: p.pageEnd })
                          : t("guide.readPage", { page: p.pageStart })}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )
        ) : concepts.length === 0 ? (
          <p className="panel-note">{t("guide.noConcepts")}</p>
        ) : (
          <>
            <p className="review-lead">{t("guide.guideLead", { count: concepts.length })}</p>
            {byChapter(concepts).map((g) => (
              <section key={g.chapter} className="review-chapter" aria-label={g.chapter}>
                <h2 className="guide-chapter">{g.chapter}</h2>
                <dl className="guide-concepts">
                  {g.items.map((c) => {
                    const src = firstSource(c);
                    return (
                      <div key={c.id} className="guide-concept">
                        <dt>
                          <button type="button" className="link-button star-link" onClick={() => onOpenStar(c.id)}>
                            <span className="star-glyph" aria-hidden="true" />
                            {c.name}
                          </button>
                        </dt>
                        <dd>
                          <p>{c.summary}</p>
                          {(src.page !== undefined || src.block !== undefined) && (
                            <button type="button" className="link-button" onClick={() => onOpenPage(src)}>
                              {src.page !== undefined ? t("guide.readPage", { page: src.page }) : t("conceptPanel.readHere")}
                            </button>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  );
}

function CardList({
  cards,
  concepts,
  onReview,
  onOpenStar,
}: {
  cards: Card[];
  concepts: Concept[];
  onReview: () => void;
  onOpenStar: (conceptId: number) => void;
}) {
  const { t } = useTranslation();
  if (cards.length === 0) return <p className="panel-note">{t("guide.noCards")}</p>;
  return (
    <>
      <p className="review-lead">{t("guide.cardsLead", { count: cards.length })}</p>
      <button type="button" className="primary-button" onClick={onReview}>
        {t("guide.reviewNow")}
      </button>
      {concepts
        .filter((c) => cards.some((k) => k.conceptId === c.id))
        .map((c) => (
          <section key={c.id} className="review-chapter" aria-label={c.name}>
            <h2 className="guide-chapter">
              <button type="button" className="link-button star-link" onClick={() => onOpenStar(c.id)}>
                <span className="star-glyph" aria-hidden="true" />
                {c.name}
              </button>
            </h2>
            <ul className="card-list">
              {cards
                .filter((k) => k.conceptId === c.id)
                .map((k) => (
                  <li key={k.id}>
                    <details className="card-peek">
                      <summary>{k.front}</summary>
                      <p>{k.back}</p>
                    </details>
                  </li>
                ))}
            </ul>
          </section>
        ))}
    </>
  );
}

/** Preguntas de práctica: no cambian cuándo vuelve cada tarjeta. */
function Practice({ cards, concepts }: { cards: Card[]; concepts: Concept[] }) {
  const { t } = useTranslation();
  const [seed, setSeed] = useState(() => Date.now() % 100000);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [right, setRight] = useState(0);
  const set = useMemo(() => shuffle(cards, seed).slice(0, PRACTICE_SIZE), [cards, seed]);
  const questionRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    questionRef.current?.focus();
  }, [index]);

  if (cards.length === 0) return <p className="panel-note">{t("guide.noCards")}</p>;

  const current = set[index];
  if (!current) {
    return (
      <div className="practice-end" aria-live="polite">
        <p className="practice-score">{t("guide.score", { right, total: set.length })}</p>
        <p className="panel-note">{t("guide.practiceNote")}</p>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setSeed((s) => s + 1);
            setIndex(0);
            setRight(0);
            setShown(false);
          }}
        >
          {t("guide.again")}
        </button>
      </div>
    );
  }

  const concept = concepts.find((c) => c.id === current.conceptId);
  const next = (ok: boolean) => {
    if (ok) setRight((r) => r + 1);
    setShown(false);
    setIndex((i) => i + 1);
  };

  return (
    <div className="practice">
      <p className="review-lead">{t("guide.practiceLead", { n: index + 1, total: set.length })}</p>
      <article className="flashcard" data-revealed={shown}>
        {concept && (
          <p className="kicker">
            <span className="star-glyph" aria-hidden="true" />
            {concept.name}
          </p>
        )}
        <p className="flash-front" ref={questionRef} tabIndex={-1}>
          {current.front}
        </p>
        {shown ? (
          <div className="flash-back">
            <p>{current.back}</p>
          </div>
        ) : (
          <button type="button" className="primary-button reveal-button" onClick={() => setShown(true)}>
            {t("study.reveal")}
          </button>
        )}
      </article>
      {shown && (
        <div className="button-row practice-row">
          <button type="button" className="primary-button" onClick={() => next(true)}>
            {t("guide.gotIt")}
          </button>
          <button type="button" className="ghost-button" onClick={() => next(false)}>
            {t("guide.missed")}
          </button>
        </div>
      )}
    </div>
  );
}
