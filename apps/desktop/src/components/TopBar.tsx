import { useTranslation } from "react-i18next";

export type View = "universe" | "reader" | "review" | "ask";

interface Props {
  hidden: boolean;
  view: View;
  onChangeView: (view: View) => void;
  onOpenPalette: () => void;
  onOpenUpdate: () => void;
  /** Tarjetas que tocan hoy, para el globo de Repasar. */
  dueCount?: number;
  /** En la demo web no hay nada que actualizar. */
  canUpdate?: boolean;
}

export function TopBar({ hidden, view, onChangeView, onOpenPalette, onOpenUpdate, dueCount = 0, canUpdate = true }: Props) {
  const { t } = useTranslation();
  return (
    <header className="topbar" data-hidden={hidden}>
      <div className="brand">
        <span>{t("app.name")}</span>
        <span className="brand-mark" aria-hidden="true">
          海図
        </span>
      </div>
      <nav className="view-tabs" aria-label={t("topbar.views")}>
        {(["universe", "reader", "review", "ask"] as const).map((v) => (
          <button
            key={v}
            type="button"
            className="tab-button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => onChangeView(v)}
          >
            {t(`topbar.${v}`)}
            {v === "review" && dueCount > 0 && (
              <span className="tab-badge">
                <span aria-hidden="true">{dueCount > 99 ? "99+" : dueCount}</span>
                <span className="visually-hidden">{t("topbar.dueLabel", { count: dueCount })}</span>
              </span>
            )}
          </button>
        ))}
      </nav>
      <button type="button" className="search-trigger" onClick={onOpenPalette}>
        <span>{t("topbar.search")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      {canUpdate && (
        <div className="topbar-actions">
          <button type="button" className="ghost-button" onClick={onOpenUpdate}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path
                d="M13 8a5 5 0 1 1-1.5-3.55M13 2.5v3h-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {t("topbar.update")}
          </button>
        </div>
      )}
    </header>
  );
}
