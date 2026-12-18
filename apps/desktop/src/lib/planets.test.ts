import {
  EXAMPLE_PLANETS,
  LINE_LABEL,
  MAX_LABEL,
  SKY,
  documentPlanets,
  labelLines,
  placePlanets,
  placeStars,
  shortLabel,
} from "./planets";

describe("placePlanets", () => {
  const placed = placePlanets(EXAMPLE_PLANETS);

  it("deja cada planeta dentro del lienzo con margen para su nombre", () => {
    for (const p of placed) {
      expect(p.x - p.r).toBeGreaterThan(60);
      expect(p.x + p.r).toBeLessThan(SKY.width - 60);
      expect(p.y - p.r).toBeGreaterThan(20);
      expect(p.y + p.r + 30).toBeLessThan(SKY.height);
    }
  });

  it("no encima dos planetas", () => {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!;
        const b = placed[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r + 40);
      }
    }
  });

  it("pone una luna por módulo", () => {
    placed.forEach((p) => expect(p.moons).toHaveLength(p.modules.length));
  });
});

describe("documentPlanets", () => {
  const doc = (id: number, wordCount: number, topSections: string[] = []) => ({
    id,
    kind: "pdf" as const,
    title: `Doc ${id}`,
    originalName: "x.pdf",
    pageCount: 10,
    emptyPages: 0,
    sizeBytes: 1,
    importedAt: "2026-12-17 10:00:00",
    wordCount,
    topSections,
  });

  it("hace un planeta por documento, con sus secciones como lunas", () => {
    const sections = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const [planet] = documentPlanets([doc(7, 5000, sections)]);
    expect(planet!.id).toBe("doc-7");
    expect(planet!.document?.id).toBe(7);
    expect(planet!.modules).toEqual(sections.slice(0, 6));
  });

  it("un libro es más grande que unos apuntes, sin pasarse del tope", () => {
    const [notes, book, huge] = documentPlanets([doc(1, 800), doc(2, 80_000), doc(3, 50_000_000)]);
    expect(book!.weight).toBeGreaterThan(notes!.weight);
    expect(huge!.weight).toBeLessThanOrEqual(30);
    expect(notes!.weight).toBeGreaterThanOrEqual(4);
  });

  it("dice si es PDF o Word cuando dos documentos se llaman igual", () => {
    const pdf = { ...doc(1, 800), title: "Redes" };
    const word = { ...doc(2, 800), title: "redes", kind: "docx" as const };
    const other = { ...doc(3, 800), title: "Cálculo" };
    expect(documentPlanets([pdf, word, other]).map((p) => p.name)).toEqual([
      "Redes (PDF)",
      "redes (Word)",
      "Cálculo",
    ]);
  });
});

describe("shortLabel", () => {
  it("deja igual un nombre corto", () => {
    expect(shortLabel("Redes")).toBe("Redes");
  });

  it("acorta un nombre largo por una palabra y le pone puntos suspensivos", () => {
    const label = shortLabel("Práctica · Almacén de productos · DevOps");
    expect([...label].length).toBeLessThanOrEqual(MAX_LABEL);
    expect(label).toBe("Práctica · Almacén de…");
  });
});

describe("labelLines", () => {
  it("deja en una línea un nombre corto", () => {
    expect(labelLines("La célula y la energía")).toEqual(["La célula y la energía"]);
  });

  it("parte un nombre largo en dos líneas por palabras", () => {
    expect(labelLines("Redes de computadores: lo esencial")).toEqual(["Redes de computadores:", "lo esencial"]);
  });

  it("corta la segunda línea si el nombre no cabe en dos", () => {
    const lines = labelLines("Introducción a la programación orientada a objetos con Java y patrones");
    expect(lines).toHaveLength(2);
    for (const line of lines) expect([...line].length).toBeLessThanOrEqual(LINE_LABEL);
    expect(lines[1]!.endsWith("…")).toBe(true);
  });
});

describe("placeStars", () => {
  it("pone cada estrella fuera del planeta y siempre en el mismo sitio", () => {
    const [planet] = placePlanets(EXAMPLE_PLANETS);
    const a = placeStars(planet!, [1, 2, 3, 4]);
    const b = placeStars(planet!, [1, 2, 3, 4, 5]);
    expect(b.slice(0, 4)).toEqual(a);
    for (const s of a) {
      const d = Math.hypot(s.x - planet!.x, (s.y - planet!.y) / 0.8);
      expect(d).toBeGreaterThan(planet!.r + 20);
    }
  });
});
