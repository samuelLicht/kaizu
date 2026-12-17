import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AppInfo } from "../lib/backend";

interface Props {
  info: AppInfo | null;
  loaded: boolean;
}

export function ReaderPane({ info, loaded }: Props) {
  const { t } = useTranslation();
  const [showSoon, setShowSoon] = useState(false);

  return (
    <main className="reader" aria-label={t("reader.label")}>
      <div className="reader-inner">
        <p className="kicker">{t("reader.emptyKicker")}</p>
        <h1>{t("reader.emptyTitle")}</h1>
        <p className="reader-lead">{t("reader.emptyBody")}</p>

        <div className="import-row">
          <button
            type="button"
            className="primary-button"
            aria-disabled="true"
            aria-describedby="import-soon"
            onClick={() => setShowSoon(true)}
          >
            {t("reader.importButton")}
          </button>
          <span className="muted">{t("reader.formats")}</span>
        </div>
        <p id="import-soon" className={showSoon ? "note" : "visually-hidden"} role={showSoon ? "status" : undefined}>
          {t("reader.importSoon")}
        </p>

        <section className="shortcuts">
          <h2>{t("reader.shortcutsTitle")}</h2>
          <dl>
            <dt>
              <kbd>Ctrl</kbd> <kbd>K</kbd>
            </dt>
            <dd>{t("shortcuts.palette")}</dd>
            <dt>
              <kbd>Ctrl</kbd> <kbd>\</kbd>
            </dt>
            <dd>{t("shortcuts.switchView")}</dd>
          </dl>
        </section>

        {loaded && (
          <p className="status-line">
            {info
              ? `${t(`status.profile_${info.profile.tier}`)} · ${t("status.documents", { count: info.documentCount })} · v${info.version}`
              : t("status.offline")}
          </p>
        )}
      </div>
    </main>
  );
}
