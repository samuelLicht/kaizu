import { SKY, type PlacedPlanet, type PlacedStar } from "./planets";

/**
 * Pasa el mapa plano al espacio 3D. En 2D las órbitas son elipses porque se
 * ven de lado; en 3D son círculos sobre el plano y la cámara les da la
 * perspectiva. El eje y es la altura.
 */
export const FLATTEN = 0.52;
/** En 2D la espiral de estrellas se aplasta un poco en vertical. */
const STAR_FLATTEN = 0.8;

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export function planetPosition(p: Pick<PlacedPlanet, "x" | "y">): Point3 {
  return { x: p.x - SKY.width / 2, y: 0, z: (p.y - SKY.height / 2) / FLATTEN };
}

/** Altura fija entre -1 y 1 para cada concepto, para que no cambie entre visitas. */
export function heightOf(id: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** La estrella queda alrededor de su planeta, a la misma distancia que en 2D y a cierta altura. */
export function starPosition(star: Pick<PlacedStar, "id" | "x" | "y">, planet: Pick<PlacedPlanet, "x" | "y">): Point3 {
  const center = planetPosition(planet);
  const dx = star.x - planet.x;
  const dz = (star.y - planet.y) / STAR_FLATTEN;
  const spread = Math.hypot(dx, dz) * 0.45;
  return { x: center.x + dx, y: heightOf(star.id) * spread, z: center.z + dz };
}

/** Las lunas giran sobre el plano del planeta. */
export function moonPosition(moon: { x: number; y: number }, planet: Pick<PlacedPlanet, "x" | "y">): Point3 {
  const center = planetPosition(planet);
  return { x: center.x + (moon.x - planet.x), y: 0, z: center.z + (moon.y - planet.y) };
}
