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

const KIND_LABEL: Record<DocumentSummary["kind"], string> = { pdf: "PDF", docx: "Word" };

/** Caracteres que caben bajo un planeta sin chocar con los vecinos. */
export const MAX_LABEL = 28;

/** Caracteres por línea en el nombre de dos líneas. */
export const LINE_LABEL = 24;

/**
 * Parte un nombre en hasta dos líneas por palabras, para que quepa entero bajo
 * el planeta. Si no cabe en dos, la segunda línea termina en puntos suspensivos.
 */
export function labelLines(name: string, perLine = LINE_LABEL): string[] {
  if ([...name].length <= perLine) return [name];
  const words = name.split(/\s+/u);
  let first = "";
  let i = 0;
  while (i < words.length) {
    const next = first ? `${first} ${words[i]}` : words[i]!;
    if ([...next].length > perLine && first) break;
    first = next;
    i += 1;
  }
  if ([...first].length > perLine) return [shortLabel(name, perLine), ""].filter(Boolean);
  const rest = words.slice(i).join(" ");
  return rest ? [first, shortLabel(rest, perLine)] : [first];
}

/** Acorta un nombre largo para el universo; el nombre completo va aparte. */
export function shortLabel(name: string, max = MAX_LABEL): string {
  const chars = [...name];
  if (chars.length <= max) return name;
  const cut = chars.slice(0, max - 1).join("");
  // Corta en el último espacio si no se pierde demasiado.
  const space = cut.lastIndexOf(" ");
  const base = space >= max * 0.6 ? cut.slice(0, space) : cut;
  return `${base.replace(/[\s·,;:–-]+$/u, "")}…`;
}

/** Lunas que se dibujan como mucho alrededor de un planeta. */
const MAX_MOONS = 6;

/**
 * Cada documento importado es un planeta. Su tamaño crece con la cantidad de
 * palabras (con escala logarítmica, para que un libro no tape a unos apuntes)
 * y sus lunas son las secciones de primer nivel.
 */
export function documentPlanets(docs: DocumentSummary[]): Planet[] {
  const seen = new Map<string, number>();
  for (const doc of docs) {
    const key = doc.title.trim().toLocaleLowerCase("es");
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return docs.map((doc) => ({
    id: `doc-${doc.id}`,
    // Si dos documentos se llaman igual (el PDF y el Word de lo mismo), se
    // dice cuál es cuál para poder distinguirlos en el universo.
    name:
      (seen.get(doc.title.trim().toLocaleLowerCase("es")) ?? 0) > 1
        ? `${doc.title} (${KIND_LABEL[doc.kind]})`
        : doc.title,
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

/** Una estrella: un concepto aprobado, alrededor de su planeta. */
export interface PlacedStar {
  id: number;
  planetId: string;
  x: number;
  y: number;
  r: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Pone los conceptos de un planeta en una espiral alrededor de él, por fuera
 * de las lunas. Cada estrella queda siempre en el mismo sitio y una nueva no
 * mueve a las demás, porque su lugar depende solo de su orden.
 */
export function placeStars(planet: PlacedPlanet, ids: number[]): PlacedStar[] {
  return ids.map((id, i) => {
    const d = planet.r + 24 + 5.2 * Math.sqrt(i);
    const a = i * GOLDEN + planet.x * 0.01;
    return {
      id,
      planetId: planet.id,
      x: Math.min(SKY.width - 6, Math.max(6, planet.x + d * Math.cos(a))),
      y: Math.min(SKY.height - 6, Math.max(6, planet.y + d * Math.sin(a) * 0.8)),
      r: 2.6,
    };
  });
}
