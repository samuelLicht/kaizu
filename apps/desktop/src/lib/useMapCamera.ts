import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { MAX_ZOOM, MIN_ZOOM, home, panBy, parseBox, viewBoxOf, zoomAt, type Box, type Camera } from "./camera";

const STEP = 1.5;
/** Píxeles que hay que mover el puntero para que cuente como arrastre y no como clic. */
const DRAG_START = 5;
const ANIM_MS = 200;

type Point = { x: number; y: number };

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Acercar con la rueda o los botones, arrastrar con el mouse o un dedo y
 * pellizcar con dos. `baseViewBox` es la vista entera del mapa.
 */
export function useMapCamera(baseViewBox: string) {
  const base: Box = useMemo(() => parseBox(baseViewBox), [baseViewBox]);
  const [cam, setCam] = useState<Camera>(() => home(base));
  const [dragging, setDragging] = useState(false);
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  svgRef.current = svg;
  const camRef = useRef(cam);
  camRef.current = cam;
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(0);
  const dragged = useRef(false);
  const anim = useRef<number | null>(null);
  const baseRef = useRef(base);
  baseRef.current = base;

  const stopAnim = useCallback(() => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  }, []);

  // Si cambia el mapa (otro tamaño de pantalla o planetas nuevos), se vuelve a la vista entera.
  useEffect(() => {
    stopAnim();
    setCam(home(base));
  }, [base, stopAnim]);

  useEffect(() => stopAnim, [stopAnim]);

  /** Pasa un punto de la pantalla a coordenadas del mapa. */
  const toMap = useCallback((clientX: number, clientY: number): Point | undefined => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (!svg || !ctm) return undefined;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const scale = useCallback(() => svgRef.current?.getScreenCTM?.()?.a || 1, []);

  const animateTo = useCallback(
    (target: Camera) => {
      stopAnim();
      if (reducedMotion()) {
        setCam(target);
        return;
      }
      const from = camRef.current;
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / ANIM_MS);
        const e = 1 - (1 - t) ** 3;
        setCam({
          cx: from.cx + (target.cx - from.cx) * e,
          cy: from.cy + (target.cy - from.cy) * e,
          zoom: from.zoom * (target.zoom / from.zoom) ** e,
        });
        anim.current = t < 1 ? requestAnimationFrame(tick) : null;
      };
      anim.current = requestAnimationFrame(tick);
    },
    [stopAnim],
  );

  // La rueda necesita un oyente no pasivo para que la página no se desplace.
  useEffect(() => {
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnim();
      const at = toMap(e.clientX, e.clientY);
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      setCam((c) => zoomAt(baseRef.current, c, factor, at));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [svg, toMap, stopAnim]);

  const handlers = {
    onPointerDown(e: PointerEvent<SVGSVGElement>) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      stopAnim();
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 1) {
        moved.current = 0;
        dragged.current = false;
      }
    },
    onPointerMove(e: PointerEvent<SVGSVGElement>) {
      const prev = pointers.current.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      if (pointers.current.size >= 2) {
        const [a, b] = [...pointers.current.entries()].map(([id, p]) => (id === e.pointerId ? next : p));
        const [pa, pb] = [...pointers.current.values()];
        const before = Math.hypot(pa!.x - pb!.x, pa!.y - pb!.y);
        const after = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (before > 0) {
          const at = toMap((a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
          setCam((c) => zoomAt(base, c, after / before, at));
        }
        dragged.current = true;
      } else {
        moved.current += Math.hypot(next.x - prev.x, next.y - prev.y);
        if (!dragged.current && moved.current >= DRAG_START) {
          dragged.current = true;
          setDragging(true);
          // Solo al arrastrar se captura el puntero, para que un clic siga llegando al planeta.
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        if (dragged.current) {
          const k = scale();
          setCam((c) => panBy(base, c, (next.x - prev.x) / k, (next.y - prev.y) / k));
        }
      }
      pointers.current.set(e.pointerId, next);
    },
    onPointerUp(e: PointerEvent<SVGSVGElement>) {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) setDragging(false);
    },
    onPointerCancel(e: PointerEvent<SVGSVGElement>) {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size === 0) setDragging(false);
    },
    // Soltar después de arrastrar no debe abrir el planeta que quedó debajo.
    onClickCapture(e: MouseEvent<SVGSVGElement>) {
      if (dragged.current) {
        e.stopPropagation();
        e.preventDefault();
        dragged.current = false;
      }
    },
  };

  const zoomIn = () => animateTo(zoomAt(base, cam, STEP));
  const zoomOut = () => animateTo(zoomAt(base, cam, 1 / STEP));
  const reset = () => animateTo(home(base));

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, [contenteditable='true']") || e.ctrlKey || e.metaKey || e.altKey) return;
    const span = Math.min(base.w, base.h) / cam.zoom / 6;
    const move: Record<string, [number, number]> = {
      ArrowLeft: [span, 0],
      ArrowRight: [-span, 0],
      ArrowUp: [0, span],
      ArrowDown: [0, -span],
    };
    if (e.key === "+" || e.key === "=") zoomIn();
    else if (e.key === "-" || e.key === "_") zoomOut();
    else if (e.key === "0") reset();
    else if (move[e.key] && cam.zoom > 1) animateTo(panBy(base, cam, ...move[e.key]!));
    else return;
    e.preventDefault();
  }

  const homeCam = home(base);
  return {
    ref: setSvg,
    viewBox: viewBoxOf(base, cam),
    dragging,
    handlers,
    onKeyDown,
    zoomIn,
    zoomOut,
    reset,
    canZoomIn: cam.zoom < MAX_ZOOM - 1e-6,
    canZoomOut: cam.zoom > MIN_ZOOM + 1e-6,
    atHome:
      Math.abs(cam.zoom - homeCam.zoom) < 1e-6 &&
      Math.abs(cam.cx - homeCam.cx) < 0.5 &&
      Math.abs(cam.cy - homeCam.cy) < 0.5,
  };
}
