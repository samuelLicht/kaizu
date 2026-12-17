import { useTranslation } from "react-i18next";
import type { ImportItem } from "../lib/importer";

interface Props {
  items: ImportItem[];
  onOpen: (documentId: number) => void;
  onClose: () => void;
}

const FINISHED = ["done", "duplicate", "failed"];

/** Tarjeta en una esquina con el avance de cada importación. */
export function ImportTray({ items, onOpen, onClose }: Props) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  const busy = items.some((it) => !FINISHED.includes(it.state.phase));

  return (
    <section className="import-tray" aria-label={t("importTray.label")}>
      <header>
        <h2>{t("importTray.label")}</h2>
        {!busy && (
          <button type="button" className="icon-button" aria-label={t("importTray.close")} onClick={onClose}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </header>
      <ul>
        {items.map((it) => {
          const s = it.state;
          const progress = s.phase === "reading" ? s.page / Math.max(s.pages, 1) : null;
          return (
            <li key={it.key} data-phase={s.phase}>
              <div className="import-line">
                <span className="import-name" title={it.path}>
                  {it.name}
                </span>
                {(s.phase === "done" || s.phase === "duplicate") && (
                  <button type="button" className="link-button" onClick={() => onOpen(s.documentId)}>
                    {t("importTray.open")}
                  </button>
                )}
              </div>
              <p className="import-status" role={s.phase === "failed" ? "alert" : undefined}>
                {s.phase === "reading"
                  ? t("importTray.reading", { page: s.page, pages: s.pages })
                  : s.phase === "failed"
                    ? t("importTray.failed", { error: s.error })
                    : t(`importTray.${s.phase}`)}
              </p>
              {progress !== null && (
                <progress max={1} value={progress} aria-label={it.name} />
              )}
            </li>
          );
        })}
      </ul>
      <p className="visually-hidden" aria-live="polite">
        {items
          .filter((it) => FINISHED.includes(it.state.phase))
          .map((it) => `${it.name}: ${t(`importTray.${it.state.phase}`, { error: "" })}`)
          .join(". ")}
      </p>
    </section>
  );
}
