import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { ReaderPane } from "./components/ReaderPane";
import { Separator } from "./components/Separator";
import { TopBar } from "./components/TopBar";
import { UniversePane } from "./components/UniversePane";
import { loadAppInfo, type AppInfo } from "./lib/backend";
import { DEFAULT_SPLIT, clampSplit, loadSplit, saveSplit, startsWithUniverse } from "./lib/layout";
import { shortcutFor } from "./lib/shortcuts";
import { useAutoHide } from "./lib/useAutoHide";

export function App() {
  const { t } = useTranslation();
  const panesRef = useRef<HTMLDivElement>(null);
  const [universeVisible, setUniverseVisible] = useState(() => startsWithUniverse(window.innerWidth));
  const [split, setSplit] = useState(loadSplit);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const topbarHidden = useAutoHide(paletteOpen);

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

  const updateSplit = useCallback((next: number) => {
    const width = panesRef.current?.getBoundingClientRect().width || window.innerWidth;
    const clamped = clampSplit(next, width);
    setSplit(clamped);
    saveSplit(clamped);
  }, []);

  const resetSplit = useCallback(() => updateSplit(DEFAULT_SPLIT), [updateSplit]);
  const toggleUniverse = useCallback(() => setUniverseVisible((v) => !v), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = shortcutFor(e);
      if (!action) return;
      e.preventDefault();
      if (action === "palette") setPaletteOpen((open) => !open);
      if (action === "toggleUniverse") toggleUniverse();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleUniverse]);

  const commands = useMemo<Command[]>(
    () => [
      { id: "universe", label: t("palette.toggleUniverse"), hint: "Ctrl \\", run: toggleUniverse },
      { id: "reset-layout", label: t("palette.resetLayout"), run: resetSplit },
      { id: "import", label: t("palette.importDocument"), hint: t("palette.soon"), disabled: true, run: () => {} },
    ],
    [t, toggleUniverse, resetSplit],
  );

  return (
    <div className="shell">
      <TopBar
        hidden={topbarHidden}
        universeVisible={universeVisible}
        onOpenPalette={() => setPaletteOpen(true)}
        onToggleUniverse={toggleUniverse}
      />
      <div className="panes" ref={panesRef}>
        {universeVisible && (
          <>
            <UniversePane widthPercent={split * 100} />
            <Separator split={split} onChange={updateSplit} onReset={resetSplit} containerRef={panesRef} />
          </>
        )}
        <ReaderPane info={info} loaded={loaded} />
      </div>
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
