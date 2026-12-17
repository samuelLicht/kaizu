import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { PlanetPanel } from "./components/PlanetPanel";
import { ReaderPane } from "./components/ReaderPane";
import { TopBar, type View } from "./components/TopBar";
import { UniverseView } from "./components/UniverseView";
import { UpdateDialog } from "./components/UpdateDialog";
import { loadAppInfo, type AppInfo } from "./lib/backend";
import { EXAMPLE_PLANETS } from "./lib/planets";
import { shortcutFor } from "./lib/shortcuts";
import { useAutoHide } from "./lib/useAutoHide";

const UniverseBench = lazy(() => import("./poc/UniverseBench"));

export function App() {
  const { t } = useTranslation();
  const [view, setView] = useState<View>("universe");
  const [showExample, setShowExample] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [benchOpen, setBenchOpen] = useState(false);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const topbarHidden = useAutoHide(paletteOpen || updateOpen);

  // Mientras no haya documentos importados, el universo solo muestra el ejemplo.
  const planets = showExample ? EXAMPLE_PLANETS : [];
  const selected = planets.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    let alive = true;
    loadAppInfo()
      .then((value) => alive && setInfo(value))
      .catch(() => alive && setInfo(null))
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  const switchView = useCallback(() => setView((v) => (v === "universe" ? "reader" : "universe")), []);
  const closePanel = useCallback(() => setSelectedId(null), []);
  const hideExample = useCallback(() => {
    setShowExample(false);
    setSelectedId(null);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = shortcutFor(e);
      if (!action) return;
      e.preventDefault();
      if (action === "palette") setPaletteOpen((open) => !open);
      if (action === "switchView") switchView();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [switchView]);

  const commands = useMemo<Command[]>(
    () => [
      { id: "switch-view", label: t("palette.switchView"), hint: "Ctrl \\", run: switchView },
      { id: "update", label: t("palette.update"), run: () => setUpdateOpen(true) },
      { id: "bench", label: "Prueba: universo con 2.000 estrellas", run: () => setBenchOpen(true) },
      showExample
        ? { id: "example", label: t("palette.hideExample"), run: hideExample }
        : {
            id: "example",
            label: t("palette.showExample"),
            run: () => {
              setShowExample(true);
              setView("universe");
            },
          },
      { id: "import", label: t("palette.importDocument"), hint: t("palette.soon"), disabled: true, run: () => {} },
    ],
    [t, switchView, showExample, hideExample],
  );

  return (
    <div className="shell">
      <TopBar
        hidden={topbarHidden}
        view={view}
        onChangeView={setView}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenUpdate={() => setUpdateOpen(true)}
      />
      {view === "universe" ? (
        <div className="universe-screen">
          <UniverseView
            planets={planets}
            isExample={showExample}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
            onShowExample={() => setShowExample(true)}
            onHideExample={hideExample}
          />
          {selected && <PlanetPanel planet={selected} isExample={showExample} onClose={closePanel} />}
        </div>
      ) : (
        <ReaderPane info={info} loaded={loaded} />
      )}
      {view === "universe" && loaded && (
        <p className="corner-status">
          {info
            ? `${t(`status.profile_${info.profile.tier}`)} · v${info.version}`
            : t("status.offline")}
        </p>
      )}
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {updateOpen && <UpdateDialog onClose={() => setUpdateOpen(false)} />}
      {benchOpen && (
        <Suspense fallback={null}>
          <UniverseBench onClose={() => setBenchOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
