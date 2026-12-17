import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AppInfo, DocumentSummary } from "../lib/backend";

interface Props {
  docs: DocumentSummary[];
  loaded: boolean;
  canImport: boolean;
  info: AppInfo | null;
  onImport: () => void;
  onOpen: (id: number) => void;
  onDelete: (id: number) => void;
}

const fmt = new Intl.NumberFormat("es-CO");

/** La pestaña Biblioteca: tus documentos, o cómo empezar si aún no hay. */
export function LibraryView({ docs, loaded, canImport, info, onImport, onOpen, onDelete }: Props) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState<number | null>(null);
  const [webNote, setWebNote] = useState(false);

  function importClick() {
    if (canImport) onImport();
    else setWebNote(true);
  }

  const importButton = (
    <div className="import-row">
      <button
        type="button"
        className="primary-button"
        aria-disabled={!canImport || undefined}
        aria-describedby={!canImport ? "import-web" : undefined}
        onClick={importClick}
      >
        {t("library.importButton")}
      </button>
      <span className="muted">{t("library.formats")}</span>
      <p id="import-web" className={webNote ? "note" : "visually-hidden"} role={webNote ? "status" : undefined}>
        {t("library.importWeb")}
      </p>
    </div>
  );

  return (
    <main className="reader" aria-label={t("library.label")}>
      <div className="reader-inner library">
        {!loaded ? (
          <p className="muted">{t("library.loading")}</p>
        ) : docs.length === 0 ? (
          <>
            <p className="kicker">{t("library.emptyKicker")}</p>
            <h1>{t("library.emptyTitle")}</h1>
            <p className="reader-lead">{t("library.emptyBody")}</p>
            {importButton}
          </>
        ) : (
          <>
            <p className="kicker">{t("library.kicker")}</p>
            <h1>{t("library.title", { count: docs.length })}</h1>
            {importButton}
            <ul className="doc-list">
              {docs.map((d) => (
                <li key={d.id}>
                  {confirming === d.id ? (
                    <div className="doc-confirm" role="group" aria-label={t("library.deleteLabel", { title: d.title })}>
                      <p>{t("library.confirmDelete", { title: d.title })}</p>
                      <div className="button-row">
                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => {
                            setConfirming(null);
                            onDelete(d.id);
                          }}
                        >
                          {t("library.confirmYes")}
                        </button>
                        <button type="button" className="secondary-button" autoFocus onClick={() => setConfirming(null)}>
                          {t("library.confirmNo")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="doc-row">
                      <button
                        type="button"
                        className="doc-open"
                        aria-label={t("library.open", { title: d.title })}
                        onClick={() => onOpen(d.id)}
                      >
                        <span className="doc-kind" data-kind={d.kind}>
                          {t(`library.${d.kind}`)}
                        </span>
                        <span className="doc-title">{d.title}</span>
                        <span className="doc-meta">
                          {[
                            d.pageCount ? t("library.pages", { count: d.pageCount }) : null,
                            t("library.words", { words: fmt.format(d.wordCount) }),
                            d.emptyPages ? t("library.scanned", { count: d.emptyPages }) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="ghost-button doc-delete"
                        aria-label={t("library.deleteLabel", { title: d.title })}
                        onClick={() => setConfirming(d.id)}
                      >
                        {t("library.delete")}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        <section className="shortcuts">
          <h2>{t("library.shortcutsTitle")}</h2>
          <dl>
            <dt>
              <kbd>Ctrl</kbd> <kbd>K</kbd>
            </dt>
            <dd>{t("shortcuts.palette")}</dd>
            <dt>
              <kbd>Ctrl</kbd> <kbd>\</kbd>
            </dt>
            <dd>{t("shortcuts.switchView")}</dd>
            <dt>
              <kbd>Ctrl</kbd> <kbd>F</kbd>
            </dt>
            <dd>{t("shortcuts.find")}</dd>
          </dl>
        </section>

        {info && (
          <p className="status-line">
            {`${t(`status.profile_${info.profile.tier}`)} · v${info.version}`}
          </p>
        )}
        {!info && loaded && <p className="status-line">{t("status.offline")}</p>}
      </div>
    </main>
  );
}
