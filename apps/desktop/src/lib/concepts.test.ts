import { byChapter, conceptsByBlock, conceptsOnPage, firstSource, type Concept } from "./concepts";

const concept = (id: number, chapter: string, sources: [number | null, number | null][]): Concept => ({
  id,
  documentId: 1,
  chapter,
  name: `C${id}`,
  summary: "",
  sources: sources.map(([page, block], i) => ({ chunkId: id * 10 + i, page, blockStart: block, blockEnd: block })),
});

describe("conceptos", () => {
  const list = [
    concept(1, "Parte uno", [[3, 10]]),
    concept(2, "Parte uno", [
      [3, 12],
      [5, 20],
    ]),
    concept(3, "Parte dos", [[9, 40]]),
  ];

  it("agrupa por capítulo en el orden del documento", () => {
    expect(byChapter(list).map((g) => [g.chapter, g.items.map((c) => c.id)])).toEqual([
      ["Parte uno", [1, 2]],
      ["Parte dos", [3]],
    ]);
  });

  it("sabe qué estrellas nacen en cada página y bloque", () => {
    expect([...conceptsOnPage(list, 3)]).toEqual([1, 2]);
    expect([...conceptsOnPage(list, 5)]).toEqual([2]);
    expect(conceptsByBlock(list).get(20)?.map((c) => c.id)).toEqual([2]);
    expect(firstSource(list[1]!)).toEqual({ page: 3, block: 12 });
    expect(firstSource(concept(4, "x", []))).toEqual({});
  });
});
