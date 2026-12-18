import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AskView, type AskEntry } from "./components/AskView";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { ConceptPanel } from "./components/ConceptPanel";
import { ConceptReview } from "./components/ConceptReview";
import { DocumentReader, type DocumentReaderHandle, type ReaderGoal } from "./components/DocumentReader";
import { ImportTray } from "./components/ImportTray";
import { LibraryView } from "./components/LibraryView";
import { PlanetPanel, type GuideKind } from "./components/PlanetPanel";
import { StudyGuide, type GuideMode } from "./components/StudyGuide";
import { TopBar, type View } from "./components/TopBar";
import { UniverseView } from "./components/UniverseView";
import { UpdateDialog } from "./components/UpdateDialog";
import { isDesktop, loadAppInfo, searchDocuments, type AppInfo, type SearchHit } from "./lib/backend";
import { aiStatus, onAiChange, type Source } from "./lib/ai";
import {
  conceptDelete,
  conceptUpdate,
  conceptsPause,
  conceptsPropose,
  proposalApprove,
  proposalReject,
  useConcepts,
  type Concept,
  type SourceRef,
} from "./lib/concepts";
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
  const [reading, setReading] = useState<{ id: number; goal: ReaderGoal | null; from?: "ask" | "study" } | null>(
    null,
  );
  const [selectedStar, setSelectedStar] = useState<number | null>(null);
  const [study, setStudy] = useState<{ docId: number; kind: "review" | GuideMode } | null>(null);
  const [aiReady, setAiReady] = useState<boolean | null>(null);
  const [conceptError, setConceptError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [askScope, setAskScope] = useState<number | null>(null);
  const [askHistory, setAskHistory] = useState<AskEntry[]>([]);
  const readerRef = useRef<DocumentReaderHandle>(null);
  const library = useLibrary();
  const concepts = useConcepts();
  const desktop = isDesktop();
  const topbarHidden = useAutoHide(paletteOpen || updateOpen);

  const docPlanets = useMemo(() => documentPlanets(library.docs), [library.docs]);
  // Con documentos, el universo los muestra; sin ellos, solo el ejemplo si lo pides.
  const usingExample = docPlanets.length === 0 && showExample;
  const planets = docPlanets.length > 0 ? docPlanets : usingExample ? EXAMPLE_PLANETS : [];
  const selected = planets.find((p) => p.id === selectedId) ?? null;
  const readingDoc = reading ? library.docs.find((d) => d.id === reading.id) ?? null : null;
  const studyDoc = study ? library.docs.find((d) => d.id === study.docId) ?? null : null;

  // Estrellas de cada planeta: sus conceptos aprobados, en orden.
  const conceptsByDoc = useMemo(() => {
    const map = new Map<number, Concept[]>();
    for (const c of concepts.concepts) {
      const list = map.get(c.documentId) ?? [];
      list.push(c);
      map.set(c.documentId, list);
    }
    return map;
  }, [concepts.concepts]);
  const starMap = useMemo(() => {
    const map = new Map<string, { id: number; name: string; level: number | null }[]>();
    for (const [docId, list] of conceptsByDoc)
      map.set(`doc-${docId}`, list.map((c) => ({ id: c.id, name: c.name, level: null })));
    return map;
  }, [conceptsByDoc]);
  const star = selectedStar !== null ? concepts.concepts.find((c) => c.id === selectedStar) ?? null : null;
  const starPlanet = star ? planets.find((p) => p.id === `doc-${star.documentId}`) ?? null : null;

  // Saber si la IA está lista, para ofrecer proponer conceptos.
  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const check = () =>
      aiStatus()
        .then((s) => alive && setAiReady(Boolean(s?.installed)))
        .catch(() => alive && setAiReady(false));
    check();
    let stop: (() => void) | undefined;
    onAiChange(check).then((s) => {
      if (alive) stop = s;
      else s();
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, [desktop]);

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

  const openDocument = useCallback((id: number, goal: ReaderGoal | null = null, from?: "ask" | "study") => {
    setReading({ id, goal, from });
    setSelectedId(null);
    setSelectedStar(null);
    if (!from || from === "ask") setStudy(null);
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

  const switchView = useCallback(() => {
    setStudy(null);
    setView((v) => (v === "universe" ? "reader" : "universe"));
  }, []);
  const askAbout = useCallback((documentId: number | null) => {
    setAskScope(documentId);
    setSelectedId(null);
    setView("ask");
  }, []);
  const openSource = useCallback(
    (s: Source) => openDocument(s.documentId, { page: s.page ?? undefined, block: s.block ?? undefined }, "ask"),
    [openDocument],
  );
  const closePanel = useCallback(() => setSelectedId(null), []);
  const closeStar = useCallback(() => setSelectedStar(null), []);
  const selectPlanet = useCallback((id: string) => {
    setSelectedStar(null);
    setSelectedId(id);
  }, []);
  const selectStar = useCallback((id: number) => {
    setSelectedId(null);
    setSelectedStar(id);
  }, []);
  /** Ver una estrella en el universo, desde el lector o una guía. */
  const showStar = useCallback((id: number) => {
    setStudy(null);
    setReading(null);
    setSelectedId(null);
    setSelectedStar(id);
    setView("universe");
  }, []);
  const changeView = useCallback((v: View) => {
    setStudy(null);
    setView(v);
  }, []);
  const readSource = useCallback(
    (c: Concept, s: SourceRef, from?: "study") =>
      openDocument(c.documentId, { page: s.page ?? undefined, block: s.blockStart ?? undefined }, from),
    [openDocument],
  );
  const propose = useCallback((documentId: number) => {
    setConceptError(null);
    conceptsPropose(documentId)
      .then(concepts.refresh)
      .catch((e: unknown) => setConceptError(String(e)));
  }, [concepts.refresh]);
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

  function planetAi(documentId: number) {
    const list = conceptsByDoc.get(documentId) ?? [];
    const job = concepts.jobs.find((j) => j.documentId === documentId);
    const pending = concepts.proposals.filter((p) => p.documentId === documentId).length;
    const available: Partial<Record<GuideKind, boolean>> = {
      summary: Boolean(job && (job.nextPart > 0 || job.status === "done")),
      guide: list.length > 0,
    };
    return {
      ready: aiReady,
      concepts: list,
      pending,
      job,
      available,
      error: conceptError,
      onPropose: () => propose(documentId),
      onPause: () => void conceptsPause(documentId).then(concepts.refresh),
      onReview: () => setStudy({ docId: documentId, kind: "review" }),
      onOpenGuide: (kind: GuideKind) => {
        if (kind === "summary" || kind === "guide") setStudy({ docId: documentId, kind });
      },
      onSetupAi: () => askAbout(documentId),
    };
  }

  return (
    <div className="shell">
      <TopBar
        hidden={topbarHidden}
        view={view}
        onChangeView={changeView}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenUpdate={() => setUpdateOpen(true)}
      />
      {view === "universe" && study && studyDoc ? (
        study.kind === "review" ? (
          <ConceptReview
            doc={studyDoc}
            proposals={concepts.proposals.filter((p) => p.documentId === studyDoc.id)}
            job={concepts.jobs.find((j) => j.documentId === studyDoc.id)}
            onApprove={(id, name, summary) => proposalApprove(id, name, summary).then(concepts.refresh)}
            onReject={(id) => proposalReject(id).then(concepts.refresh)}
            onOpenPage={(page) => openDocument(studyDoc.id, { page }, "study")}
            onBack={() => setStudy(null)}
          />
        ) : (
          <StudyGuide
            doc={studyDoc}
            mode={study.kind}
            concepts={conceptsByDoc.get(studyDoc.id) ?? []}
            onMode={(kind) => setStudy({ docId: studyDoc.id, kind })}
            onOpenPage={(goal) => openDocument(studyDoc.id, goal, "study")}
            onOpenStar={showStar}
            onBack={() => setStudy(null)}
          />
        )
      ) : view === "universe" ? (
        <div className="universe-screen">
          <UniverseView
            planets={planets}
            isExample={usingExample}
            selectedId={selected?.id ?? null}
            onSelect={selectPlanet}
            stars={usingExample ? undefined : starMap}
            selectedStar={selectedStar}
            onSelectStar={selectStar}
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
              ai={desktop && selected.document ? planetAi(selected.document.id) : undefined}
            />
          )}
          {!selected && star && starPlanet && (
            <ConceptPanel
              concept={star}
              planetName={starPlanet.name}
              hue={starPlanet.hue}
              onClose={closeStar}
              onOpenPlanet={() => selectPlanet(starPlanet.id)}
              onRead={(s) => readSource(star, s)}
              onUpdate={(name, summary) => conceptUpdate(star.id, name, summary).then(concepts.refresh)}
              onDelete={() =>
                conceptDelete(star.id).then(() => {
                  setSelectedStar(null);
                  concepts.refresh();
                })
              }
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
          backTo={reading?.from === "ask" ? "ask" : reading?.from === "study" ? "study" : "library"}
          concepts={conceptsByDoc.get(readingDoc.id)}
          onOpenStar={showStar}
          onBack={() => {
            if (reading?.from === "ask") setView("ask");
            if (reading?.from === "study") setView("universe");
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
