import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Concept, SourceRef } from "../lib/concepts";
import type { Hue } from "../lib/planets";

interface Props {
  concept: Concept;
  planetName: string;
  hue: Hue;
  /** Probabilidad de recordarlo hoy, de 0 a 1; null si no tiene tarjetas. */
  level?: number | null;
  cardCount?: number;
  onClose: () => void;
  onOpenPlanet: () => void;
  onRead: (source: SourceRef) => void;
  onUpdate?: (name: string, summary: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}

/** Panel de una estrella: el concepto, de dónde sale y cómo editarlo. */
export function ConceptPanel({
  concept,
  planetName,
  hue,
  level = null,
  cardCount = 0,
  onClose,
  onOpenPlanet,
  onRead,
  onUpdate,
  onDelete,
}: Props) {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(concept.name);
  const [summary, setSummary] = useState(concept.summary);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setError(null);
    setName(concept.name);
    setSummary(concept.summary);
    headingRef.current?.focus();
  }, [concept.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape" && !editing) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, editing]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!onUpdate) return;
    try {
      await onUpdate(name, summary);
      setEditing(false);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }

  const pages = [...new Set(concept.sources.map((s) => s.page).filter((p): p is number => p !== null))];

  return (
    <aside className="planet-panel concept-panel" aria-labelledby="concept-panel-title" data-hue={hue}>
      <header className="planet-panel-head">
        <div>
          <button type="button" className="link-button kicker-link" onClick={onOpenPlanet}>
            {planetName}
          </button>
          <h2 id="concept-panel-title" ref={headingRef} tabIndex={-1}>
            {concept.name}
          </h2>
          <p className="panel-meta">
            {[concept.chapter, level === null ? t("conceptPanel.notStudied") : t("conceptPanel.level", { percent: Math.round(level * 100) })]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <button type="button" className="icon-button" aria-label={t("panel.close")} onClick={onClose}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {editing ? (
        <form className="panel-section concept-form" onSubmit={save}>
          <label>
            <span>{t("review.name")}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          </label>
          <label>
            <span>{t("review.definition")}</span>
            <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={5} maxLength={600} />
          </label>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="button-row">
            <button type="submit" className="primary-button">
              {t("conceptPanel.save")}
            </button>
            <button type="button" className="ghost-button" onClick={() => setEditing(false)}>
              {t("conceptPanel.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <section className="panel-section">
          <p className="concept-definition">{concept.summary || t("conceptPanel.noDefinition")}</p>
          {cardCount > 0 && <p className="panel-note">{t("conceptPanel.cards", { count: cardCount })}</p>}
        </section>
      )}

      <section className="panel-section" aria-labelledby="concept-sources">
        <h3 id="concept-sources">{t("conceptPanel.sources")}</h3>
        <ul className="source-links">
          {concept.sources.map((s) => (
            <li key={s.chunkId}>
              <button type="button" className="secondary-button" onClick={() => onRead(s)}>
                {s.page !== null ? t("conceptPanel.readPage", { page: s.page }) : t("conceptPanel.readHere")}
              </button>
            </li>
          ))}
        </ul>
        {pages.length === 0 && concept.sources.length === 0 && <p className="panel-note">{t("conceptPanel.noSources")}</p>}
      </section>

      {(onUpdate || onDelete) && !editing && (
        <section className="panel-section">
          <div className="button-row">
            {onUpdate && (
              <button type="button" className="ghost-button" onClick={() => setEditing(true)}>
                {t("conceptPanel.edit")}
              </button>
            )}
            {onDelete &&
              (confirmDelete ? (
                <>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => void onDelete().catch((e: unknown) => setError(String(e)))}
                  >
                    {t("conceptPanel.confirmDelete")}
                  </button>
                  <button type="button" className="ghost-button" onClick={() => setConfirmDelete(false)}>
                    {t("conceptPanel.cancel")}
                  </button>
                </>
              ) : (
                <button type="button" className="ghost-button" onClick={() => setConfirmDelete(true)}>
                  {t("conceptPanel.delete")}
                </button>
              ))}
          </div>
          {confirmDelete && <p className="panel-note">{t("conceptPanel.deleteNote")}</p>}
          {error && !editing && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </aside>
  );
}
