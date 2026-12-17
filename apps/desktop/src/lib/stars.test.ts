import { backgroundStars } from "./stars";

describe("backgroundStars", () => {
  it("da el mismo cielo con la misma semilla", () => {
    expect(backgroundStars(20, 3)).toEqual(backgroundStars(20, 3));
  });

  it("mantiene las estrellas dentro del lienzo", () => {
    for (const s of backgroundStars(200)) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(100);
      expect(s.opacity).toBeLessThanOrEqual(1);
    }
  });
});
