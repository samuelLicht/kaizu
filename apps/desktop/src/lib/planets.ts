/** Un planeta del universo: una materia con sus módulos (lunas). */
export interface Planet {
  id: string;
  name: string;
  /** Color del planeta, de la paleta del universo. */
  hue: "violeta" | "turquesa" | "ambar" | "coral";
  modules: string[];
  concepts: number;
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
  },
  {
    id: "redes",
    name: "Redes de computadores",
    hue: "turquesa",
    modules: ["Modelo OSI", "TCP/IP", "Enrutamiento", "Seguridad"],
    concepts: 24,
  },
  {
    id: "calculo",
    name: "Cálculo integral",
    hue: "ambar",
    modules: ["Integral definida", "Sustitución", "Áreas y volúmenes"],
    concepts: 15,
  },
  {
    id: "ingenieria-software",
    name: "Ingeniería de software",
    hue: "coral",
    modules: ["Requisitos", "Patrones de diseño"],
    concepts: 11,
  },
];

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
    const r = 16 + Math.min(planet.concepts, 30) * 0.55;
    const moons = planet.modules.map((_, m) => {
      const a = (m / planet.modules.length) * 2 * Math.PI + i;
      const d = r + 12;
      return { x: x + d * Math.cos(a), y: y + d * Math.sin(a), r: 3.2 };
    });
    return { ...planet, x, y, r, orbitRx, orbitRy, moons };
  });
}
