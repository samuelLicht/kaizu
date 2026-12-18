import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentSummary } from "../lib/backend";
import {
  ANSWERS,
  FORGETTING,
  conceptLevel,
  dueQueue,
  nextDue,
  preview,
  shortInterval,
  type Answer,
} from "../lib/cards";
import type { Card, CardProposal, Concept } from "../lib/concepts";

interface Props {
  cards: Card[];
  concepts: Concept[];
  docs: DocumentSummary[];
  proposals: CardProposal[];
  /** Solo un documento, o todos con null. */
  scope: number | null;
  onScope: (documentId: number | null) => void;
  now: Date;
  onAnswer: (card: Card, rating: Answer) => Promise<void>;
  onOpenStar: (conceptId: number) => void;
  onReviewProposals: (documentId: number) => void;
}

/** Si una tarjeta fallada vuelve antes de esto, se repite en la misma sesión. */
const AGAIN_WINDOW_MS = 20 * 60_000;

/** El repaso del día: lo vencido según FSRS y unas tarjetas nuevas. */
export function ReviewView(props: Props) {
  const { cards, concepts, docs, proposals, scope, onScope, now, onAnswer, onOpenStar, onReviewProposals } = props;
  const { t } = useTranslation();
  const [queue, setQueue] = useState<number[] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [tally, setTally] = useState<Record<Answer, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  const scoped = useMemo(() => (scope === null ? cards : cards.filter((c) => c.documentId === scope)), [cards, scope]);
  const due = useMemo(() => dueQueue(scoped, now), [scoped, now]);
  const dueReviews = due.filter((c) => c.state !== 0).length;
  const dueNew = due.length - dueReviews;
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const conceptById = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);

  const fading = useMemo(() => {
    const out: { concept: Concept; level: number }[] = [];
    for (const c of concepts) {
      if (scope !== null && c.documentId !== scope) continue;
      const level = conceptLevel(
        scoped.filter((k) => k.conceptId === c.id),
        now,
      );
      if (level !== null && level < FORGETTING) out.push({ concept: c, level });
    }
    return out.sort((a, b) => a.level - b.level).slice(0, 8);
  }, [concepts, scoped, scope, now]);

  const waiting = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of proposals) {
      if (scope !== null && p.documentId !== scope) continue;
      counts.set(p.documentId, (counts.get(p.documentId) ?? 0) + 1);
    }
    return [...counts].map(([id, count]) => ({ doc: docs.find((d) => d.id === id), count }));
  }, [proposals, docs, scope]);

  const inSession = queue !== null;
  const current = queue && queue.length > 0 ? byId.get(queue[0]!) : undefined;
  const finished = inSession && !current;
  const reviewed = tally[1] + tally[2] + tally[3] + tally[4];
  const times = current ? preview(current, now) : null;

  useEffect(() => {
    headingRef.current?.focus();
  }, [inSession, finished]);

  useEffect(() => {
    if (revealed) answerRef.current?.focus();
  }, [revealed]);

  function start() {
    setQueue(due.map((c) => c.id));
    setTally({ 1: 0, 2: 0, 3: 0, 4: 0 });
    setRevealed(false);
    setError(null);
  }

  async function rate(rating: Answer) {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAnswer(current, rating);
      setTally((x) => ({ ...x, [rating]: x[rating] + 1 }));
      setQueue((q) => {
        if (!q) return q;
        const rest = q.slice(1);
        // Fallada y con vuelta en pocos minutos: al final de esta misma sesión.
        if (rating === 1 && times && times[1].getTime() - now.getTime() <= AGAIN_WINDOW_MS) rest.push(current.id);
        return rest;
      });
      setRevealed(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!current) return;
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!revealed && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        void rate(Number(e.key) as Answer);
      } else if (e.key === "Escape") {
        setQueue(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const scopeSelect = (
    <label className="scope-select">
      <span>{t("study.scope")}</span>
      <select value={scope ?? ""} onChange={(e) => onScope(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{t("study.allDocuments")}</option>
        {docs
          .filter((d) => cards.some((c) => c.documentId === d.id))
          .map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
      </select>
    </label>
  );

  if (current) {
    const concept = conceptById.get(current.conceptId);
    const total = reviewed + (queue?.length ?? 0);
    return (
      <main className="review-view study-view" aria-labelledby="study-title">
        <div className="review-inner study-inner">
          <div className="study-top">
            <button type="button" className="ghost-button" onClick={() => setQueue(null)}>
              {t("study.stop")}
            </button>
            <p className="study-count" aria-live="polite">
              {t("study.progress", { done: reviewed, total })}
            </p>
          </div>
          <div
            className="concept-bar"
            role="progressbar"
            aria-label={t("study.progressLabel")}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={reviewed}
          >
            <span style={{ width: `${total ? Math.max(2, (reviewed / total) * 100) : 0}%` }} />
          </div>

          <article className="flashcard" data-revealed={revealed}>
            {concept && (
              <p className="kicker">
                <span className="star-glyph" aria-hidden="true" />
                {concept.name}
                {current.state === 0 && <span className="new-tag">{t("study.new")}</span>}
              </p>
            )}
            <h1 id="study-title" ref={headingRef} tabIndex={-1} className="flash-front">
              {current.front}
            </h1>
            {revealed ? (
              <div className="flash-back" ref={answerRef} tabIndex={-1} aria-live="polite">
                <p>{current.back}</p>
              </div>
            ) : (
              <button type="button" className="primary-button reveal-button" onClick={() => setRevealed(true)}>
                {t("study.reveal")}
                <kbd>{t("study.space")}</kbd>
              </button>
            )}
          </article>

          {revealed && times && (
            <div className="rate-row" role="group" aria-label={t("study.rateLabel")}>
              {ANSWERS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className="rate-button"
                  data-rating={a}
                  disabled={busy}
                  onClick={() => void rate(a)}
                  aria-label={t("study.rateAria", { name: t(`study.rate${a}`), when: shortInterval(times[a], now) })}
                >
                  <span className="rate-name">{t(`study.rate${a}`)}</span>
                  <span className="rate-when">{shortInterval(times[a], now)}</span>
                  <kbd>{a}</kbd>
                </button>
              ))}
            </div>
          )}
          {revealed && <p className="panel-note study-hint">{t("study.rateHint")}</p>}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </div>
      </main>
    );
  }

  const next = nextDue(scoped, now);

  return (
    <main className="review-view study-view" aria-labelledby="study-title">
      <div className="review-inner">
        <p className="kicker">{t("study.kicker")}</p>
        <h1 id="study-title" ref={headingRef} tabIndex={-1}>
          {finished
            ? t("study.finished", { count: reviewed })
            : due.length > 0
              ? t("study.dueTitle", { count: due.length })
              : t("study.noneTitle")}
        </h1>
        {finished && reviewed > 0 && (
          <ul className="tally" aria-label={t("study.tallyLabel")}>
            {ANSWERS.map((a) => (
              <li key={a} data-rating={a}>
                <span className="tally-n">{tally[a]}</span>
                <span>{t(`study.rate${a}`)}</span>
              </li>
            ))}
          </ul>
        )}
        {cards.length > 0 && scopeSelect}

        {cards.length === 0 ? (
          <p className="review-lead">{t("study.noCards")}</p>
        ) : due.length > 0 ? (
          <>
            <p className="review-lead">
              {[
                dueReviews > 0 ? t("study.dueReviews", { count: dueReviews }) : null,
                dueNew > 0 ? t("study.dueNew", { count: dueNew }) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <button type="button" className="primary-button study-start" onClick={start}>
              {finished ? t("study.continue") : t("study.start")}
            </button>
          </>
        ) : (
          <p className="review-lead">{next ? t("study.nextAt", { when: shortInterval(next, now) }) : t("study.allNew")}</p>
        )}

        {fading.length > 0 && (
          <section className="review-chapter" aria-labelledby="study-fading">
            <h2 id="study-fading">{t("study.fading")}</h2>
            <ul className="fading-list">
              {fading.map(({ concept, level }) => (
                <li key={concept.id}>
                  <button type="button" className="link-button star-link" onClick={() => onOpenStar(concept.id)}>
                    <span className="star-glyph" aria-hidden="true" />
                    {concept.name}
                  </button>
                  <span className="fading-level">{t("conceptPanel.level", { percent: Math.round(level * 100) })}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {waiting.length > 0 && (
          <section className="review-chapter" aria-labelledby="study-waiting">
            <h2 id="study-waiting">{t("study.waitingTitle")}</h2>
            <ul className="fading-list">
              {waiting.map(({ doc, count }) =>
                doc ? (
                  <li key={doc.id}>
                    <span>{doc.title}</span>
                    <button type="button" className="secondary-button" onClick={() => onReviewProposals(doc.id)}>
                      {t("cards.reviewProposals", { count })}
                    </button>
                  </li>
                ) : null,
              )}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
