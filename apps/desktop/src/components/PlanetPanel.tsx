import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Planet } from "../lib/planets";

interface Props {
  planet: Planet;
  isExample: boolean;
  onClose: () => void;
  onRead?: (documentId: number) => void;
  onAsk?: (documentId: number) => void;
}

const fmt = new Intl.NumberFormat("es-CO");

const GUIDES = ["summary", "guide", "cards", "questions"] as const;

/** Panel lateral con las guías de estudio de un planeta. */
export function PlanetPanel({ planet, isExample, onClose, onRead, onAsk }: Props) {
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

      <section className="panel-section" aria-labelledby="panel-guides">
        <h3 id="panel-guides">{t("panel.guidesTitle")}</h3>
        <ul className="guide-list">
          {GUIDES.map((g) => (
            <li key={g}>
              <button type="button" className="guide-card" aria-disabled="true" aria-describedby="panel-soon">
                <span className="guide-head">
                  <span className="guide-name">{t(`panel.${g}`)}</span>
                  <span className="guide-tag">{t("panel.soonTag")}</span>
                </span>
                <span className="guide-desc">{t(`panel.${g}Desc`)}</span>
              </button>
            </li>
          ))}
        </ul>
        <p id="panel-soon" className="panel-soon">
          {t(doc ? "panel.soonDocument" : "panel.soon")}
        </p>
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
