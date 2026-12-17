import { EXAMPLE_PLANETS, SKY, placePlanets } from "./planets";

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
