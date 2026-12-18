import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DocumentSummary } from "../lib/backend";
import { byChapter, firstSource, partSummaries, type Concept, type PartSummary } from "../lib/concepts";

export type GuideMode = "summary" | "guide";

interface Props {
  doc: DocumentSummary;
  mode: GuideMode;
  concepts: Concept[];
  onMode: (mode: GuideMode) => void;
  onOpenPage: (goal: { page?: number; block?: number }) => void;
  onOpenStar: (conceptId: number) => void;
  onBack: () => void;
}

/** El resumen por partes y la guía de conceptos de un documento. */
export function StudyGuide({ doc, mode, concepts, onMode, onOpenPage, onOpenStar, onBack }: Props) {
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
          {t(mode === "summary" ? "panel.summary" : "panel.guide")}
        </h1>
        <div className="segmented guide-tabs" role="group" aria-label={t("guide.modeLabel")}>
          {(["summary", "guide"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => onMode(m)}>
              {t(m === "summary" ? "panel.summary" : "panel.guide")}
            </button>
          ))}
        </div>

        {mode === "summary" ? (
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
