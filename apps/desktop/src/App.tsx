import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AskView, type AskEntry } from "./components/AskView";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { DocumentReader, type DocumentReaderHandle, type ReaderGoal } from "./components/DocumentReader";
import { ImportTray } from "./components/ImportTray";
import { LibraryView } from "./components/LibraryView";
import { PlanetPanel } from "./components/PlanetPanel";
import { TopBar, type View } from "./components/TopBar";
import { UniverseView } from "./components/UniverseView";
import { UpdateDialog } from "./components/UpdateDialog";
import { isDesktop, loadAppInfo, searchDocuments, type AppInfo, type SearchHit } from "./lib/backend";
import type { Source } from "./lib/ai";
import { EXAMPLE_PLANETS, documentPlanets } from "./lib/planets";
import { shortcutFor } from "./lib/shortcuts";
import { useAutoHide } from "./lib/useAutoHide";
import { isSupported, useLibrary } from "./lib/useLibrary";

const searchAll = (q: string) => searchDocuments(q, undefined, 8);

export function App() {
  const { t } = useTranslation();
  const [view, setView] = useState<View>("universe");
  const [showExample, setShowExample] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reading, setReading] = useState<{ id: number; goal: ReaderGoal | null; fromAsk?: boolean } | null>(
    null,
  );
  const [dropping, setDropping] = useState(false);
  const [askScope, setAskScope] = useState<number | null>(null);
  const [askHistory, setAskHistory] = useState<AskEntry[]>([]);
  const readerRef = useRef<DocumentReaderHandle>(null);
  const library = useLibrary();
  const desktop = isDesktop();
  const topbarHidden = useAutoHide(paletteOpen || updateOpen);

  const docPlanets = useMemo(() => documentPlanets(library.docs), [library.docs]);
  // Con documentos, el universo los muestra; sin ellos, solo el ejemplo si lo pides.
  const usingExample = docPlanets.length === 0 && showExample;
  const planets = docPlanets.length > 0 ? docPlanets : usingExample ? EXAMPLE_PLANETS : [];
  const selected = planets.find((p) => p.id === selectedId) ?? null;
  const readingDoc = reading ? library.docs.find((d) => d.id === reading.id) ?? null : null;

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

  const openDocument = useCallback((id: number, goal: ReaderGoal | null = null, fromAsk = false) => {
    setReading({ id, goal, fromAsk });
    setSelectedId(null);
    setView("reader");
  }, []);

  const openHit = useCallback(
    (hit: SearchHit, query: string) =>
      openDocument(hit.documentId, { page: hit.page ?? undefined, block: hit.block ?? undefined, query }),
    [openDocument],
  );

  const pickFiles = useCallback(async () => {
    if (!desktop) return;
    const chosen = await openDialog({
      multiple: true,
      directory: false,
      filters: [{ name: "PDF y Word", extensions: ["pdf", "docx"] }],
    });
    if (!chosen) return;
    library.enqueue(Array.isArray(chosen) ? chosen : [chosen]);
  }, [desktop, library]);

  // Arrastrar archivos a la ventana.
  useEffect(() => {
    if (!desktop) return;
    let stop: (() => void) | undefined;
    let alive = true;
    import("@tauri-apps/api/webview").then(({ getCurrentWebview }) =>
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const p = event.payload;
          if (p.type === "enter") setDropping(p.paths.some(isSupported));
          else if (p.type === "leave") setDropping(false);
          else if (p.type === "drop") {
            setDropping(false);
            if (p.paths.length) library.enqueue(p.paths);
          }
        })
        .then((unlisten) => {
          if (alive) stop = unlisten;
          else unlisten();
        }),
    );
    return () => {
      alive = false;
      stop?.();
    };
  }, [desktop, library.enqueue]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchView = useCallback(() => setView((v) => (v === "universe" ? "reader" : "universe")), []);
  const askAbout = useCallback((documentId: number | null) => {
    setAskScope(documentId);
    setSelectedId(null);
    setView("ask");
  }, []);
  const openSource = useCallback(
    (s: Source) => openDocument(s.documentId, { page: s.page ?? undefined, block: s.block ?? undefined }, true),
    [openDocument],
  );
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
      if (action === "find") {
        if (view === "reader" && readerRef.current) readerRef.current.focusFind();
        else setPaletteOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [switchView, view]);

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      { id: "import", label: t("palette.importDocument"), disabled: !desktop, run: () => void pickFiles() },
      { id: "switch-view", label: t("palette.switchView"), hint: "Ctrl \\", run: switchView },
      {
        id: "library",
        label: t("palette.openLibrary"),
        run: () => {
          setReading(null);
          setView("reader");
        },
      },
      { id: "ask", label: t("palette.ask"), disabled: !desktop, run: () => askAbout(null) },
      { id: "update", label: t("palette.update"), run: () => setUpdateOpen(true) },
    ];
    if (docPlanets.length === 0) {
      list.push(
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
      );
    }
    return list;
  }, [t, desktop, pickFiles, switchView, askAbout, showExample, hideExample, docPlanets.length]);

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
            isExample={usingExample}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
            onShowExample={() => setShowExample(true)}
            onHideExample={hideExample}
            canImport={desktop}
            onImport={() => void pickFiles()}
          />
          {selected && (
            <PlanetPanel
              planet={selected}
              isExample={usingExample}
              onClose={closePanel}
              onRead={(id) => openDocument(id)}
              onAsk={desktop ? askAbout : undefined}
            />
          )}
        </div>
      ) : view === "ask" ? (
        <AskView
          docs={library.docs}
          scope={askScope}
          onScope={setAskScope}
          history={askHistory}
          onHistory={setAskHistory}
          onOpenSource={openSource}
        />
      ) : readingDoc ? (
        <DocumentReader
          key={readingDoc.id}
          ref={readerRef}
          doc={readingDoc}
          goal={reading?.goal ?? null}
          backTo={reading?.fromAsk ? "ask" : "library"}
          onBack={() => {
            if (reading?.fromAsk) setView("ask");
            setReading(null);
          }}
        />
      ) : (
        <LibraryView
          docs={library.docs}
          loaded={library.loaded}
          canImport={desktop}
          info={loaded ? info : null}
          onImport={() => void pickFiles()}
          onOpen={(id) => openDocument(id)}
          onDelete={(id) => {
            if (reading?.id === id) setReading(null);
            void library.remove(id);
          }}
        />
      )}
      {view === "universe" && loaded && (
        <p className="corner-status">
          {info
            ? `${t(`status.profile_${info.profile.tier}`)} · v${info.version}`
            : t("status.offline")}
        </p>
      )}
      <ImportTray
        items={library.imports}
        onOpen={(id) => openDocument(id)}
        onClose={library.clearFinished}
      />
      {dropping && (
        <div className="drop-overlay" aria-hidden="true">
          <div>
            <p className="drop-title">{t("importTray.dropTitle")}</p>
            <p>{t("importTray.dropBody")}</p>
          </div>
        </div>
      )}
      {paletteOpen && (
        <CommandPalette
          commands={commands}
          onClose={() => setPaletteOpen(false)}
          onSearch={desktop ? searchAll : undefined}
          onOpenHit={openHit}
        />
      )}
      {updateOpen && <UpdateDialog onClose={() => setUpdateOpen(false)} />}
    </div>
  );
}
