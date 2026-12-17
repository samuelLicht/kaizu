import { EXAMPLE_PLANETS, SKY, documentPlanets, placePlanets } from "./planets";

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
});
