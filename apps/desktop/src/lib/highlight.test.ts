import { describe, expect, it } from "vitest";
import { highlight, searchTerms, snippetParts } from "./highlight";

describe("snippetParts", () => {
  it("convierte las marcas del núcleo en pedazos resaltados", () => {
    expect(snippetParts("la \uE000tercera\uE001 forma")).toEqual([
      { text: "la ", mark: false },
      { text: "tercera", mark: true },
      { text: " forma", mark: false },
    ]);
  });
});

describe("highlight", () => {
  it("encuentra sin tildes y por el comienzo de la palabra", () => {
    const parts = highlight("El área bajo la curva y el arealito", searchTerms("AREA"));
    expect(parts.filter((p) => p.mark).map((p) => p.text)).toEqual(["área", "arealito"]);
  });

  it("no marca la mitad de una palabra", () => {
    const parts = highlight("normalización anormal", searchTerms("normal"));
    expect(parts.filter((p) => p.mark).map((p) => p.text)).toEqual(["normalización"]);
  });

  it("los símbolos de la búsqueda no rompen nada", () => {
    expect(searchTerms("(a+b)*")).toEqual(["a", "b"]);
    expect(highlight("texto", [])).toEqual([{ text: "texto", mark: false }]);
  });
});
