import { clampSplit, DEFAULT_SPLIT, startsWithUniverse } from "./layout";

describe("clampSplit", () => {
  it("deja la lectura con al menos 560 px", () => {
    const split = clampSplit(0.9, 1440);
    expect(1440 * (1 - split)).toBeCloseTo(560);
  });

  it("deja el universo con al menos 280 px", () => {
    expect(1440 * clampSplit(0, 1440)).toBeCloseTo(280);
  });

  it("respeta un valor dentro del rango", () => {
    expect(clampSplit(0.5, 1440)).toBe(0.5);
  });

  it("vuelve al valor por defecto si no es un número", () => {
    expect(clampSplit(Number.NaN, 1440)).toBe(DEFAULT_SPLIT);
  });
});

describe("startsWithUniverse", () => {
  it("oculta el universo en pantallas angostas", () => {
    expect(startsWithUniverse(1100)).toBe(false);
    expect(startsWithUniverse(2560)).toBe(true);
  });
});
