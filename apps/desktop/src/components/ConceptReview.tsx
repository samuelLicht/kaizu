import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentSummary } from "../lib/backend";
import { byChapter, type ConceptJob, type Proposal } from "../lib/concepts";

interface Props {
  doc: DocumentSummary;
  proposals: Proposal[];
  job: ConceptJob | undefined;
  onApprove: (id: number, name: string, summary: string) => Promise<unknown>;
  onReject: (id: number) => Promise<unknown>;
  onOpenPage: (page: number) => void;
  onBack: () => void;
}

type Draft = { name: string; summary: string };

/** Revisar lo que propuso la IA: nada entra al universo sin tu visto bueno. */
export function ConceptReview({ doc, proposals, job, onApprove, onReject, onOpenPage, onBack }: Props) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const working = job?.status === "running" || job?.status === "queued";

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const draft = (p: Proposal): Draft => drafts[p.id] ?? { name: p.name, summary: p.summary };
  const edit = (p: Proposal, patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [p.id]: { ...draft(p), ...patch } }));

  async function act(p: Proposal, approve: boolean) {
    setBusy((b) => new Set(b).add(p.id));
    try {
      if (approve) {
        const d = draft(p);
        await onApprove(p.id, d.name, d.summary);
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

  async function approveAll(items: Proposal[]) {
    for (const p of items) await act(p, true);
  }

  const groups = byChapter(proposals);

  return (
    <main className="review-view" aria-labelledby="review-title">
      <div className="review-inner">
        <button type="button" className="ghost-button" onClick={onBack}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t("review.back")}</span>
        </button>
        <p className="kicker">{t("review.kicker")}</p>
        <h1 id="review-title" ref={headingRef} tabIndex={-1}>
          {doc.title}
        </h1>
        <p className="review-lead">{t("review.lead")}</p>
        {working && job && (
          <p className="panel-note" aria-live="polite">
            {t("review.stillReading", { part: Math.min(job.nextPart + 1, job.totalParts), total: job.totalParts })}
          </p>
        )}

        {proposals.length === 0 ? (
          <div className="review-empty">
            <p>{working ? t("review.waiting") : t("review.empty")}</p>
            <button type="button" className="primary-button" onClick={onBack}>
              {t("review.backUniverse")}
            </button>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.chapter} className="review-chapter" aria-label={g.chapter}>
              <header className="review-chapter-head">
                <h2>{g.chapter}</h2>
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
                  const nameId = `prop-name-${p.id}`;
                  const defId = `prop-def-${p.id}`;
                  return (
                    <li key={p.id} className="review-item" data-busy={busy.has(p.id)}>
                      <div className="review-fields">
                        <label htmlFor={nameId} className="visually-hidden">
                          {t("review.name")}
                        </label>
                        <input
                          id={nameId}
                          className="review-name"
                          value={d.name}
                          maxLength={80}
                          onChange={(e) => edit(p, { name: e.target.value })}
                        />
                        <label htmlFor={defId} className="visually-hidden">
                          {t("review.definition")}
                        </label>
                        <textarea
                          id={defId}
                          className="review-def"
                          value={d.summary}
                          rows={2}
                          maxLength={600}
                          onChange={(e) => edit(p, { summary: e.target.value })}
                        />
                        {p.pages.length > 0 && (
                          <p className="review-pages">
                            {t("review.from")}{" "}
                            {p.pages.map((page, i) => (
                              <span key={page}>
                                {i > 0 && ", "}
                                <button type="button" className="link-button" onClick={() => onOpenPage(page)}>
                                  {t("reader.page", { page })}
                                </button>
                              </span>
                            ))}
                          </p>
                        )}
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
                          disabled={busy.has(p.id)}
                          aria-label={t("review.approveLabel", { name: d.name })}
                        >
                          {t("review.approve")}
                        </button>
                        <button
                          type="button"
                          className="ghost-button"
                          onClick={() => void act(p, false)}
                          disabled={busy.has(p.id)}
                          aria-label={t("review.rejectLabel", { name: d.name })}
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
