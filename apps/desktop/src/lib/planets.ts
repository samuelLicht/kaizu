import type { DocumentSummary } from "./backend";

export type Hue = "violeta" | "turquesa" | "ambar" | "coral";

/** Un planeta del universo: un documento (o una materia) con sus módulos como lunas. */
export interface Planet {
  id: string;
  name: string;
  /** Color del planeta, de la paleta del universo. */
  hue: Hue;
  modules: string[];
  /** Conceptos aprobados. Llegan con la IA en la fase 3. */
  concepts: number;
  /** Tamaño relativo, de 0 a 30. */
  weight: number;
  /** El documento que representa, si no es de ejemplo. */
  document?: DocumentSummary;
}

export interface PlacedPlanet extends Planet {
  x: number;
  y: number;
  r: number;
  orbitRx: number;
  orbitRy: number;
  moons: { x: number; y: number; r: number }[];
}

/** Tamaño del lienzo del universo. */
export const SKY = { width: 1000, height: 640 } as const;

/**
 * Universo de ejemplo para probar cómo se abren los planetas antes de
 * importar documentos. Se muestra marcado como ejemplo.
 */
export const EXAMPLE_PLANETS: Planet[] = [
  {
    id: "bases-de-datos",
    name: "Bases de datos",
    hue: "violeta",
    modules: ["Modelo relacional", "SQL", "Normalización"],
    concepts: 18,
    weight: 18,
  },
  {
    id: "redes",
    name: "Redes de computadores",
    hue: "turquesa",
    modules: ["Modelo OSI", "TCP/IP", "Enrutamiento", "Seguridad"],
    concepts: 24,
    weight: 24,
  },
  {
    id: "calculo",
    name: "Cálculo integral",
    hue: "ambar",
    modules: ["Integral definida", "Sustitución", "Áreas y volúmenes"],
    concepts: 15,
    weight: 15,
  },
  {
    id: "ingenieria-software",
    name: "Ingeniería de software",
    hue: "coral",
    modules: ["Requisitos", "Patrones de diseño"],
    concepts: 11,
    weight: 11,
  },
];

const HUES: Hue[] = ["violeta", "turquesa", "ambar", "coral"];

/** Lunas que se dibujan como mucho alrededor de un planeta. */
const MAX_MOONS = 6;

/**
 * Cada documento importado es un planeta. Su tamaño crece con la cantidad de
 * palabras (con escala logarítmica, para que un libro no tape a unos apuntes)
 * y sus lunas son las secciones de primer nivel.
 */
export function documentPlanets(docs: DocumentSummary[]): Planet[] {
  return docs.map((doc) => ({
    id: `doc-${doc.id}`,
    name: doc.title,
    hue: HUES[doc.id % HUES.length]!,
    modules: doc.topSections.slice(0, MAX_MOONS),
    concepts: 0,
    weight: Math.round(Math.min(30, Math.max(4, (Math.log10(Math.max(doc.wordCount, 10)) - 2) * 10))),
    document: doc,
  }));
}

/**
 * Reparte los planetas en órbitas elípticas alrededor del centro. El tamaño
 * crece con la cantidad de conceptos. Siempre da el mismo resultado.
 */
export function placePlanets(planets: Planet[]): PlacedPlanet[] {
  const cx = SKY.width / 2;
  const cy = SKY.height / 2;
  const n = planets.length;
  return planets.map((planet, i) => {
    const orbitRx = 150 + i * (n > 1 ? 230 / (n - 1) : 0);
    const orbitRy = orbitRx * 0.52;
    // Ángulos repartidos para que no queden alineados ni encimados.
    const angle = -Math.PI / 2.6 + i * ((2 * Math.PI) / n) * 1.07;
    const x = cx + orbitRx * Math.cos(angle);
    const y = cy + orbitRy * Math.sin(angle);
    const r = 16 + Math.min(planet.weight, 30) * 0.55;
    const moons = planet.modules.map((_, m) => {
      const a = (m / planet.modules.length) * 2 * Math.PI + i;
      const d = r + 12;
      return { x: x + d * Math.cos(a), y: y + d * Math.sin(a), r: 3.2 };
    });
    return { ...planet, x, y, r, orbitRx, orbitRy, moons };
  });
}
