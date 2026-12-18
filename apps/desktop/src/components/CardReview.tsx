import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentSummary } from "../lib/backend";
import type { CardProposal, ConceptJob } from "../lib/concepts";

interface Props {
  doc: DocumentSummary;
  proposals: CardProposal[];
  job: ConceptJob | undefined;
  onApprove: (id: number, front: string, back: string) => Promise<unknown>;
  onReject: (id: number) => Promise<unknown>;
  onBack: () => void;
}

type Draft = { front: string; back: string };

/** Revisar las tarjetas que propuso la IA, agrupadas por concepto. */
export function CardReview({ doc, proposals, job, onApprove, onReject, onBack }: Props) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const working = job?.status === "running" || job?.status === "queued";

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const draft = (p: CardProposal): Draft => drafts[p.id] ?? { front: p.front, back: p.back };
  const edit = (p: CardProposal, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [p.id]: { ...draft(p), ...patch } }));

  async function act(p: CardProposal, approve: boolean) {
    setBusy((b) => new Set(b).add(p.id));
    try {
      if (approve) {
        const d = draft(p);
        await onApprove(p.id, d.front, d.back);
      } else {
        await onReject(p.id);
      }
      setErrors(({ [p.id]: _, ...rest }) => rest);
    } catch (e) {
      setErrors((x) => ({ ...x, [p.id]: String(e) }));
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(p.id);
        return n;
      });
    }
  }

  async function approveAll(items: CardProposal[]) {
    for (const p of items) await act(p, true);
  }

  const groups: { concept: string; items: CardProposal[] }[] = [];
  for (const p of proposals) {
    const g = groups.find((x) => x.concept === p.conceptName);
    if (g) g.items.push(p);
    else groups.push({ concept: p.conceptName, items: [p] });
  }

  return (
    <main className="review-view" aria-labelledby="card-review-title">
      <div className="review-inner">
        <button type="button" className="ghost-button" onClick={onBack}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t("review.back")}</span>
        </button>
        <p className="kicker">{t("cardReview.kicker")}</p>
        <h1 id="card-review-title" ref={headingRef} tabIndex={-1}>
          {doc.title}
        </h1>
        <p className="review-lead">{t("cardReview.lead")}</p>
        {working && job && job.totalParts > 0 && (
          <p className="panel-note" aria-live="polite">
            {t("cardReview.stillWriting", { part: Math.min(job.nextPart + 1, job.totalParts), total: job.totalParts })}
          </p>
        )}

        {proposals.length === 0 ? (
          <div className="review-empty">
            <p>{working ? t("cardReview.waiting") : t("review.empty")}</p>
            <button type="button" className="primary-button" onClick={onBack}>
              {t("review.backUniverse")}
            </button>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.concept} className="review-chapter" aria-label={g.concept}>
              <header className="review-chapter-head">
                <h2>
                  <span className="star-glyph" aria-hidden="true" />
                  {g.concept}
                </h2>
                {g.items.length > 1 && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void approveAll(g.items)}
                    disabled={g.items.some((p) => busy.has(p.id))}
                  >
                    {t("review.approveAll", { count: g.items.length })}
                  </button>
                )}
              </header>
              <ul className="review-list">
                {g.items.map((p) => {
                  const d = draft(p);
                  const frontId = `card-front-${p.id}`;
                  const backId = `card-back-${p.id}`;
                  return (
                    <li key={p.id} className="review-item card-item" data-busy={busy.has(p.id)}>
                      <div className="review-fields">
                        <label htmlFor={frontId} className="field-label">
                          {t("cards.front")}
                        </label>
                        <textarea
                          id={frontId}
                          className="review-name"
                          value={d.front}
                          rows={2}
                          maxLength={300}
                          onChange={(e) => edit(p, { front: e.target.value })}
                        />
                        <label htmlFor={backId} className="field-label">
                          {t("cards.back")}
                        </label>
                        <textarea
                          id={backId}
                          className="review-def"
                          value={d.back}
                          rows={3}
                          maxLength={600}
                          onChange={(e) => edit(p, { back: e.target.value })}
                        />
                        {errors[p.id] && (
                          <p className="error-text" role="alert">
                            {errors[p.id]}
                          </p>
                        )}
                      </div>
                      <div className="review-actions">
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => void act(p, true)}
                          disabled={busy.has(p.id) || !d.front.trim() || !d.back.trim()}
                          aria-label={t("cardReview.approveLabel", { question: d.front })}
                        >
                          {t("review.approve")}
                        </button>
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() => void act(p, false)}
                          disabled={busy.has(p.id)}
                          aria-label={t("cardReview.rejectLabel", { question: d.front })}
                        >
                          {t("review.reject")}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </main>
  );
}
