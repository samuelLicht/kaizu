import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Planet } from "../lib/planets";
import { PAUSED, type Concept, type ConceptJob } from "../lib/concepts";

export type GuideKind = "summary" | "guide" | "cards" | "questions";

interface Props {
  planet: Planet;
  isExample: boolean;
  onClose: () => void;
  onRead?: (documentId: number) => void;
  onAsk?: (documentId: number) => void;
  /** Lo de la IA. Sin esto (ejemplo o versión web) el panel solo describe. */
  ai?: {
    /** null mientras se sabe. */
    ready: boolean | null;
    /** Demo web: muestra lo que hay, pero no hay IA que proponga. */
    demo?: boolean;
    concepts: Concept[];
    pending: number;
    job: ConceptJob | undefined;
    /** Guías que ya tienen contenido. */
    available: Partial<Record<GuideKind, boolean>>;
    error?: string | null;
    onPropose: () => void;
    onPause: () => void;
    onReview: () => void;
    onOpenGuide: (kind: GuideKind) => void;
    onSetupAi: () => void;
    /** Tarjetas de repaso del documento. */
    cards?: {
      count: number;
      due: number;
      pending: number;
      job: ConceptJob | undefined;
      onPropose: () => void;
      onPause: () => void;
      onReviewProposals: () => void;
      onStudy: () => void;
    };
  };
}

const fmt = new Intl.NumberFormat("es-CO");

const GUIDES: GuideKind[] = ["summary", "guide", "cards", "questions"];

/** Panel lateral con las guías de estudio de un planeta. */
export function PlanetPanel({ planet, isExample, onClose, onRead, onAsk, ai }: Props) {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const doc = planet.document;

  useEffect(() => {
    headingRef.current?.focus();
  }, [planet.id]);

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const job = ai?.job;
  const working = job?.status === "running" || job?.status === "queued";
  const paused = job?.status === "failed" && job.error === PAUSED;
  const failed = job?.status === "failed" && !paused;
  const progress = job && job.totalParts > 0 ? job.nextPart / job.totalParts : 0;

  return (
    <aside className="planet-panel" aria-labelledby="planet-panel-title" data-hue={planet.hue}>
      <header className="planet-panel-head">
        <div>
          {isExample && <p className="kicker">{t("panel.example")}</p>}
          <h2 id="planet-panel-title" ref={headingRef} tabIndex={-1}>
            {planet.name}
          </h2>
          <p className="panel-meta">
            {doc
              ? [
                  doc.pageCount ? t("panel.pages", { count: doc.pageCount }) : null,
                  t("panel.words", { words: fmt.format(doc.wordCount) }),
                  ai && ai.concepts.length > 0 ? t("panel.concepts", { count: ai.concepts.length }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : `${t("panel.modules", { count: planet.modules.length })} · ${t("panel.concepts", { count: planet.concepts })}`}
          </p>
        </div>
        <button type="button" className="icon-button" aria-label={t("panel.close")} onClick={onClose}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {doc && onRead && (
        <section className="panel-section">
          <button type="button" className="primary-button wide" onClick={() => onRead(doc.id)}>
            {t("panel.read")}
          </button>
          {onAsk && (
            <button type="button" className="secondary-button wide" onClick={() => onAsk(doc.id)}>
              {t("panel.ask")}
            </button>
          )}
        </section>
      )}

      {doc && ai && (
        <section className="panel-section concepts-box" aria-labelledby="panel-concepts">
          <h3 id="panel-concepts">{t("concepts.title")}</h3>
          {ai.demo ? (
            <>
              <p className="panel-note">
                {ai.concepts.length > 0 ? t("concepts.doneStars", { count: ai.concepts.length }) : t("concepts.demoNone")}
              </p>
              {ai.pending > 0 && (
                <div className="button-row">
                  <button type="button" className="primary-button" onClick={ai.onReview}>
                    {t("concepts.review", { count: ai.pending })}
                  </button>
                </div>
              )}
              <p className="panel-note">{t("concepts.demo")}</p>
            </>
          ) : ai.ready === false ? (
            <>
              <p className="panel-note">{t("concepts.needsAi")}</p>
              <button type="button" className="secondary-button" onClick={ai.onSetupAi}>
                {t("concepts.setupAi")}
              </button>
            </>
          ) : working && job ? (
            <div className="concepts-progress" aria-live="polite">
              <p className="panel-note">
                {job.totalParts > 0
                  ? t("concepts.reading", { part: Math.min(job.nextPart + 1, job.totalParts), total: job.totalParts })
                  : t("concepts.starting")}
              </p>
              <div
                className="concept-bar"
                role="progressbar"
                aria-label={t("concepts.progressLabel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
              >
                <span style={{ width: `${Math.max(3, progress * 100)}%` }} />
              </div>
              <div className="button-row">
                {ai.pending > 0 && (
                  <button type="button" className="primary-button" onClick={ai.onReview}>
                    {t("concepts.review", { count: ai.pending })}
                  </button>
                )}
                <button type="button" className="ghost-button" onClick={ai.onPause}>
                  {t("concepts.pause")}
                </button>
              </div>
            </div>
          ) : (
            <>
              {paused && job && (
                <p className="panel-note">{t("concepts.paused", { part: job.nextPart, total: job.totalParts })}</p>
              )}
              {failed && job && (
                <p className="error-text" role="alert">
                  {t("concepts.failed", { error: job.error })}
                </p>
              )}
              {job?.status === "done" && job.error && <p className="panel-note">{job.error}.</p>}
              {!job && <p className="panel-note">{t("concepts.intro")}</p>}
              {ai.error && (
                <p className="error-text" role="alert">
                  {ai.error}
                </p>
              )}
              {job?.status === "done" && ai.pending === 0 && (
                <p className="panel-note">
                  {ai.concepts.length > 0
                    ? t("concepts.doneStars", { count: ai.concepts.length })
                    : t("concepts.doneEmpty")}
                </p>
              )}
              <div className="button-row">
                {ai.pending > 0 && (
                  <button type="button" className="primary-button" onClick={ai.onReview}>
                    {t("concepts.review", { count: ai.pending })}
                  </button>
                )}
                <button
                  type="button"
                  className={ai.pending > 0 ? "ghost-button" : "primary-button"}
                  onClick={ai.onPropose}
                  disabled={ai.ready === null}
                >
                  {paused || failed
                    ? t("concepts.resume")
                    : job?.status === "done"
                      ? t("concepts.again")
                      : t("concepts.propose")}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {doc && ai?.cards && ai.ready !== false && ai.concepts.length > 0 && (
        <CardsBox cards={ai.cards} ready={ai.ready} demo={Boolean(ai.demo)} />
      )}

      <section className="panel-section" aria-labelledby="panel-guides">
        <h3 id="panel-guides">{t("panel.guidesTitle")}</h3>
        <ul className="guide-list">
          {GUIDES.map((g) => {
            const ready = Boolean(ai?.available[g]);
            return (
              <li key={g}>
                <button
                  type="button"
                  className="guide-card"
                  aria-disabled={!ready || undefined}
                  aria-describedby={!ready ? "panel-soon" : undefined}
                  onClick={() => ready && ai?.onOpenGuide(g)}
                >
                  <span className="guide-head">
                    <span className="guide-name">{t(`panel.${g}`)}</span>
                    {!ready && <span className="guide-tag">{t(doc ? "panel.lockedTag" : "panel.soonTag")}</span>}
                  </span>
                  <span className="guide-desc">{t(`panel.${g}Desc`)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {GUIDES.some((g) => !ai?.available[g]) && (
          <p id="panel-soon" className="panel-soon">
            {t(doc ? "panel.lockedDocument" : "panel.soon")}
          </p>
        )}
      </section>

      <section className="panel-section" aria-labelledby="panel-moons">
        <h3 id="panel-moons">{t(doc ? "panel.sectionsTitle" : "panel.modulesTitle")}</h3>
        {doc && planet.modules.length === 0 && <p className="panel-soon">{t("panel.noSections")}</p>}
        <ul className="moon-list">
          {planet.modules.map((m, i) => (
            <li key={`${i}-${m}`}>
              <span className="moon-dot" aria-hidden="true" />
              {m}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

function CardsBox({
  cards,
  ready,
  demo,
}: {
  cards: NonNullable<NonNullable<Props["ai"]>["cards"]>;
  ready: boolean | null;
  demo: boolean;
}) {
  const { t } = useTranslation();
  const job = cards.job;
  const working = job?.status === "running" || job?.status === "queued";
  const paused = job?.status === "failed" && job.error === PAUSED;
  const failed = job?.status === "failed" && !paused;
  const progress = job && job.totalParts > 0 ? job.nextPart / job.totalParts : 0;

  return (
    <section className="panel-section concepts-box" aria-labelledby="panel-cards">
      <h3 id="panel-cards">{t("cards.title")}</h3>
      {cards.count > 0 && (
        <p className="panel-note">
          {[t("conceptPanel.cards", { count: cards.count }), cards.due > 0 ? t("cards.due", { count: cards.due }) : t("cards.upToDate")].join(" · ")}
        </p>
      )}
      {cards.count === 0 && !job && !demo && <p className="panel-note">{t("cards.intro")}</p>}
      {working && job && (
        <div className="concepts-progress" aria-live="polite">
          <p className="panel-note">
            {job.totalParts > 0
              ? t("cards.writing", { part: Math.min(job.nextPart + 1, job.totalParts), total: job.totalParts })
              : t("concepts.starting")}
          </p>
          <div
            className="concept-bar"
            role="progressbar"
            aria-label={t("cards.progressLabel")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <span style={{ width: `${Math.max(3, progress * 100)}%` }} />
          </div>
        </div>
      )}
      {paused && job && <p className="panel-note">{t("cards.paused", { part: job.nextPart, total: job.totalParts })}</p>}
      {failed && job && (
        <p className="error-text" role="alert">
          {t("cards.failed", { error: job.error })}
        </p>
      )}
      {job?.status === "done" && job.error && <p className="panel-note">{job.error}.</p>}
      <div className="button-row">
        {cards.due > 0 && (
          <button type="button" className="primary-button" onClick={cards.onStudy}>
            {t("cards.study", { count: cards.due })}
          </button>
        )}
        {cards.pending > 0 && (
          <button type="button" className={cards.due > 0 ? "secondary-button" : "primary-button"} onClick={cards.onReviewProposals}>
            {t("cards.reviewProposals", { count: cards.pending })}
          </button>
        )}
        {demo ? null : working ? (
          <button type="button" className="ghost-button" onClick={cards.onPause}>
            {t("concepts.pause")}
          </button>
        ) : (
          <button
            type="button"
            className={cards.due > 0 || cards.pending > 0 ? "ghost-button" : "primary-button"}
            onClick={cards.onPropose}
            disabled={ready === null}
          >
            {paused || failed ? t("cards.resume") : cards.count > 0 ? t("cards.more") : t("cards.propose")}
          </button>
        )}
      </div>
    </section>
  );
}
