/** Cámara del mapa del universo: dónde mira y cuánto se acerca. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Camera {
  /** Centro de la vista, en coordenadas del mapa. */
  cx: number;
  cy: number;
  /** 1 es el mapa entero; 4 es cuatro veces más cerca. */
  zoom: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export function home(base: Box): Camera {
  return { cx: base.x + base.w / 2, cy: base.y + base.h / 2, zoom: 1 };
}

export function parseBox(viewBox: string): Box {
  const [x = 0, y = 0, w = 1, h = 1] = viewBox.split(/\s+/).map(Number);
  return { x, y, w, h };
}

/** El centro no puede salir del mapa, así que siempre queda algo a la vista. */
function clamp(base: Box, cam: Camera): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom));
  const halfW = base.w / zoom / 2;
  const halfH = base.h / zoom / 2;
  const fit = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  return {
    zoom,
    cx: fit(cam.cx, base.x + halfW, base.x + base.w - halfW),
    cy: fit(cam.cy, base.y + halfH, base.y + base.h - halfH),
  };
}

export function viewBoxOf(base: Box, cam: Camera): string {
  const w = base.w / cam.zoom;
  const h = base.h / cam.zoom;
  return `${cam.cx - w / 2} ${cam.cy - h / 2} ${w} ${h}`;
}

/** Acerca o aleja dejando quieto el punto `at` (bajo el cursor). */
export function zoomAt(base: Box, cam: Camera, factor: number, at?: { x: number; y: number }): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * factor));
  const p = at ?? { x: cam.cx, y: cam.cy };
  const k = cam.zoom / zoom;
  return clamp(base, { zoom, cx: p.x + (cam.cx - p.x) * k, cy: p.y + (cam.cy - p.y) * k });
}

/** Mueve la vista; dx y dy en coordenadas del mapa. */
export function panBy(base: Box, cam: Camera, dx: number, dy: number): Camera {
  return clamp(base, { ...cam, cx: cam.cx - dx, cy: cam.cy - dy });
}
