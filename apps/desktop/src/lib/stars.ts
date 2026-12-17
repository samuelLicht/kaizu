export interface Star {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

/** Generador pseudoaleatorio con semilla: el cielo vacío se ve igual cada vez. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Estrellas de fondo en coordenadas 0..100. */
export function backgroundStars(count: number, seed = 7): Star[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const big = rand() > 0.94;
    return {
      x: rand() * 100,
      y: rand() * 100,
      r: big ? 0.22 + rand() * 0.14 : 0.06 + rand() * 0.1,
      opacity: big ? 0.7 + rand() * 0.3 : 0.18 + rand() * 0.42,
    };
  });
}
