/** Parte del ancho que ocupa el universo (0 a 1). */
export const DEFAULT_SPLIT = 0.48;
export const MIN_UNIVERSE_PX = 280;
export const MIN_READER_PX = 560;
/** Debajo de este ancho la app arranca con el universo oculto. */
export const COMPACT_WIDTH = 1280;

const STORAGE_KEY = "kaizu.split";

/** Ajusta la proporción para que ningún panel quede por debajo de su mínimo. */
export function clampSplit(split: number, totalPx: number): number {
  if (!Number.isFinite(split)) return DEFAULT_SPLIT;
  if (totalPx <= MIN_UNIVERSE_PX + MIN_READER_PX) {
    return MIN_UNIVERSE_PX / Math.max(totalPx, 1);
  }
  const min = MIN_UNIVERSE_PX / totalPx;
  const max = 1 - MIN_READER_PX / totalPx;
  return Math.min(max, Math.max(min, split));
}

export function startsWithUniverse(widthPx: number): boolean {
  return widthPx >= COMPACT_WIDTH;
}

export function loadSplit(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 && value < 1 ? value : DEFAULT_SPLIT;
  } catch {
    return DEFAULT_SPLIT;
  }
}

export function saveSplit(split: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, split.toFixed(4));
  } catch {
    // Sin almacenamiento no pasa nada: se usa el valor por defecto.
  }
}
