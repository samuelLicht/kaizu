import { Suspense, lazy, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { SpaceControls } from "./Universe3D";
import { useTranslation } from "react-i18next";
import { SKY, labelLines, placePlanets, placeStars, type Planet } from "../lib/planets";
import { backgroundStars } from "../lib/stars";
import { useNarrow } from "../lib/useNarrow";
import { useMapCamera } from "../lib/useMapCamera";

// Three.js solo se descarga cuando alguien activa la vista 3D.
const Universe3D = lazy(() => import("./Universe3D"));
const VIEW_KEY = "kaizu.universo.vista";

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function savedView(): "2d" | "3d" {
  try {
    return localStorage.getItem(VIEW_KEY) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

interface Props {
  planets: Planet[];
  isExample: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onShowExample: () => void;
  onHideExample: () => void;
  canImport: boolean;
  onImport: () => void;
  /** Conceptos aprobados de cada planeta, en orden. */
  stars?: Map<string, { id: number; name: string; level?: number | null }[]>;
  selectedStar?: number | null;
  onSelectStar?: (id: number) => void;
}

export function UniverseView({
  planets,
  isExample,
  selectedId,
  onSelect,
  onShowExample,
  onHideExample,
  canImport,
  onImport,
  stars,
  selectedStar = null,
  onSelectStar,
}: Props) {
  const { t } = useTranslation();
  const sky = useMemo(() => backgroundStars(180), []);
  const placed = useMemo(() => placePlanets(planets), [planets]);
  const [showWeb, setShowWeb] = useState(false);
  const placedStars = useMemo(
    () =>
      placed.flatMap((p) => {
        const list = stars?.get(p.id) ?? [];
        return placeStars(
          p,
          list.map((c) => c.id),
        ).map((s, i) => ({ ...s, name: list[i]!.name, level: list[i]!.level ?? null }));
      }),
    [placed, stars],
  );
  const narrow = useNarrow();
  // El nombre va por debajo de las estrellas del planeta, para no taparlas.
  const labelY = useMemo(() => {
    const gap = narrow ? 36 : 22;
    const low = new Map<string, number>();
    for (const s of placedStars) low.set(s.planetId, Math.max(low.get(s.planetId) ?? 0, s.y));
    return new Map(placed.map((p) => [p.id, Math.max(p.y + p.r + 28, (low.get(p.id) ?? 0) + gap)]));
  }, [placed, placedStars, narrow]);
  // En una pantalla angosta se acerca la vista a los planetas en vez de mostrar el cielo entero.
  const viewBox = useMemo(() => {
    if (!narrow || placed.length === 0) return `0 0 ${SKY.width} ${SKY.height}`;
    // Media línea de nombre (24 letras a 30 px) a cada lado del planeta.
    const pad = 190;
    const minX = Math.min(...placed.map((p) => p.x - pad));
    const maxX = Math.max(...placed.map((p) => p.x + pad));
    const minY = Math.max(0, Math.min(...placed.map((p) => p.y - p.r - 50)));
    const maxY = Math.min(SKY.height, Math.max(...placed.map((p) => (labelY.get(p.id) ?? p.y) + 50)));
    return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;
  }, [narrow, placed, labelY]);
  const camera = useMapCamera(viewBox);
  const webgl = useMemo(supportsWebGL, []);
  const [view, setView] = useState<"2d" | "3d">(() => (webgl ? savedView() : "2d"));
  const space = useRef<SpaceControls | null>(null);
  const in3d = view === "3d";
  function toggleView() {
    const next = in3d ? "2d" : "3d";
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Sin almacenamiento la vista elegida dura hasta cerrar la app.
    }
  }
  function onMapKey(e: KeyboardEvent<HTMLElement>) {
    if (!in3d) return camera.onKeyDown(e);
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, [contenteditable='true']") || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = { "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", _: "zoomOut", "0": "reset" } as const;
    const name = act[e.key as keyof typeof act];
    if (!name) return;
    e.preventDefault();
    space.current?.[name]();
  }
  const activePlanet = selectedId ?? placedStars.find((s) => s.id === selectedStar)?.planetId ?? null;

  function onPlanetKey(e: KeyboardEvent<SVGGElement>, id: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  }

  return (
    <section
      className="universe"
      aria-label={t("universe.label")}
      data-has-selection={selectedId !== null || selectedStar !== null}
      onKeyDown={onMapKey}
      data-view={view}
    >
      <svg className="universe-sky" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {sky.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="var(--u-text)" opacity={s.opacity} />
        ))}
      </svg>

      {placed.length > 0 && in3d && (
        <>
          <Suspense fallback={<p className="universe-loading">{t("universe.loading3d")}</p>}>
            <Universe3D
              planets={placed}
              stars={placedStars}
              selectedId={selectedId}
              selectedStar={selectedStar}
              onSelect={onSelect}
              onSelectStar={onSelectStar}
              controls={space}
            />
          </Suspense>
          {/* La vista 3D no se recorre con el teclado: estos botones abren los mismos planetas. */}
          <ul className="visually-hidden" aria-label={t("universe.planets")}>
            {placed.map((p) => (
              <li key={p.id}>
                <button type="button" aria-pressed={selectedId === p.id} onClick={() => onSelect(p.id)}>
                  {p.document
                    ? t("universe.openDocument", { name: p.name })
                    : t("universe.openPlanet", { name: p.name, count: p.concepts })}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {placed.length > 0 && !in3d && (
        <svg
          ref={camera.ref}
          className="universe-map"
          viewBox={camera.viewBox}
          data-dragging={camera.dragging || undefined}
          {...camera.handlers}
          preserveAspectRatio="xMidYMid meet"
          role="group"
          aria-label={t("universe.planets")}
        >
          <defs>
            <radialGradient id="sun-glow">
              <stop offset="0%" stopColor="var(--u-accent)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--u-accent)" stopOpacity="0" />
            </radialGradient>
            {placed.map((p) => (
              <radialGradient key={p.id} id={`shade-${p.id}`} cx="35%" cy="30%" r="75%">
                <stop offset="0%" stopColor={`var(--planet-${p.hue}-light)`} />
                <stop offset="100%" stopColor={`var(--planet-${p.hue})`} />
              </radialGradient>
            ))}
          </defs>
          {placed.map((p) => (
            <ellipse
              key={`orbit-${p.id}`}
              className="orbit"
              cx={SKY.width / 2}
              cy={SKY.height / 2}
              rx={p.orbitRx}
              ry={p.orbitRy}
            />
          ))}
          <circle cx={SKY.width / 2} cy={SKY.height / 2} r={60} fill="url(#sun-glow)" />
          <circle className="core" cx={SKY.width / 2} cy={SKY.height / 2} r={9} />
          {placed.map((p) => (
            <g
              key={p.id}
              className="planet"
              role="button"
              tabIndex={0}
              aria-label={
                p.document
                  ? t("universe.openDocument", { name: p.name })
                  : t("universe.openPlanet", { name: p.name, count: p.concepts })
              }
              aria-pressed={selectedId === p.id}
              data-selected={selectedId === p.id}
              onClick={() => onSelect(p.id)}
              onKeyDown={(e) => onPlanetKey(e, p.id)}
            >
              <circle className="planet-halo" cx={p.x} cy={p.y} r={p.r + 7} />
              <circle className="planet-body" cx={p.x} cy={p.y} r={p.r} fill={`url(#shade-${p.id})`} />
              {p.moons.map((m, i) => (
                <circle key={i} className="moon" cx={m.x} cy={m.y} r={m.r} />
              ))}
              <title>{p.name}</title>
              <text className="planet-name" x={p.x} y={labelY.get(p.id)} textAnchor="middle">
                {labelLines(p.name).map((line, i) => (
                  <tspan key={i} x={p.x} dy={i === 0 ? 0 : "1.25em"}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
          {placedStars.length > 0 && (
            <g className="concept-stars" role="group" aria-label={t("universe.stars")}>
              {placedStars.map((s) => {
                const focusable = s.planetId === activePlanet;
                const studied = s.level !== null;
                return (
                  <g
                    key={s.id}
                    className="concept-star"
                    data-active-planet={focusable}
                    data-selected={selectedStar === s.id}
                    data-studied={studied}
                    role="button"
                    tabIndex={focusable ? 0 : -1}
                    aria-label={
                      studied
                        ? t("universe.starLevel", { name: s.name, percent: Math.round((s.level ?? 0) * 100) })
                        : t("universe.starNew", { name: s.name })
                    }
                    aria-pressed={selectedStar === s.id}
                    onClick={() => onSelectStar?.(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectStar?.(s.id);
                      }
                    }}
                  >
                    <circle className="star-hit" cx={s.x} cy={s.y} r={7} />
                    <circle
                      className="star-dot"
                      cx={s.x}
                      cy={s.y}
                      r={s.r + (studied ? (s.level ?? 0) * 1.6 : 0)}
                      style={studied ? { fillOpacity: 0.25 + 0.75 * (s.level ?? 0) } : undefined}
                    />
                    <title>{s.name}</title>
                  </g>
                );
              })}
            </g>
          )}
        </svg>
      )}

      {placed.length === 0 ? (
        <div className="universe-empty">
          <p className="kicker">{t("universe.kicker")}</p>
          <h1>{t("universe.emptyTitle")}</h1>
          <p>{t("universe.emptyBody")}</p>
          <div className="button-row">
            <button
              type="button"
              className="primary-button"
              aria-disabled={!canImport || undefined}
              aria-describedby={!canImport ? "universe-import-web" : undefined}
              onClick={() => (canImport ? onImport() : setShowWeb(true))}
            >
              {t("universe.import")}
            </button>
            <button type="button" className="secondary-button" onClick={onShowExample}>
              {t("universe.showExample")}
            </button>
          </div>
          {canImport && <p className="universe-drop-hint">{t("universe.dropHint")}</p>}
          <p
            id="universe-import-web"
            className={showWeb ? "note" : "visually-hidden"}
            role={showWeb ? "status" : undefined}
          >
            {t("universe.importWeb")}
          </p>
        </div>
      ) : (
        isExample && (
          <div className="example-chip">
            <span>{t("universe.exampleBadge")}</span>
            <button type="button" className="link-button" onClick={onHideExample}>
              {t("universe.hideExample")}
            </button>
          </div>
        )
      )}

      {placed.length > 0 && (
        <div className="map-controls" role="group" aria-label={t("universe.view")}>
          {webgl && (
            <button
              type="button"
              className="map-button map-mode"
              aria-pressed={in3d}
              aria-label={t("universe.view3d")}
              title={t("universe.view3d")}
              onClick={toggleView}
            >
              3D
            </button>
          )}
          <button
            type="button"
            className="map-button"
            aria-label={t("universe.zoomIn")}
            title={t("universe.zoomIn")}
            disabled={!in3d && !camera.canZoomIn}
            onClick={in3d ? () => space.current?.zoomIn() : camera.zoomIn}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3v10M3 8h10" />
            </svg>
          </button>
          <button
            type="button"
            className="map-button"
            aria-label={t("universe.zoomOut")}
            title={t("universe.zoomOut")}
            disabled={!in3d && !camera.canZoomOut}
            onClick={in3d ? () => space.current?.zoomOut() : camera.zoomOut}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 8h10" />
            </svg>
          </button>
          <button
            type="button"
            className="map-button"
            aria-label={t("universe.fit")}
            title={t("universe.fit")}
            disabled={!in3d && camera.atHome}
            onClick={in3d ? () => space.current?.reset() : camera.reset}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
            </svg>
          </button>
        </div>
      )}

      {placed.length > 0 && selectedId === null && <p className="universe-hint">{t(in3d ? "universe.hint3d" : "universe.hint")}</p>}
    </section>
  );
}
