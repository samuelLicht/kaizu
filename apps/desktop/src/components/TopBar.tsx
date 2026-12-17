import { useTranslation } from "react-i18next";

interface Props {
  hidden: boolean;
  universeVisible: boolean;
  onOpenPalette: () => void;
  onToggleUniverse: () => void;
}

export function TopBar({ hidden, universeVisible, onOpenPalette, onToggleUniverse }: Props) {
  const { t } = useTranslation();
  return (
    <header className="topbar" data-hidden={hidden}>
      <div className="brand">
        <span>{t("app.name")}</span>
        <span className="brand-mark" aria-hidden="true">
          海図
        </span>
      </div>
      <button type="button" className="search-trigger" onClick={onOpenPalette}>
        <span>{t("topbar.search")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="topbar-actions">
        <button
          type="button"
          className="ghost-button"
          aria-pressed={universeVisible}
          onClick={onToggleUniverse}
          title="Ctrl \"
        >
          {t("topbar.universe")}
        </button>
      </div>
    </header>
  );
}
