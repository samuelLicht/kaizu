import { describe, expect, it } from "vitest";
import { EXAMPLE_PLANETS, SKY, placePlanets, placeStars } from "./planets";
import { heightOf, planetPosition, starPosition } from "./space";

describe("universo en 3D", () => {
  const placed = placePlanets(EXAMPLE_PLANETS);

  it("cada planeta queda sobre un círculo del radio de su órbita", () => {
    for (const p of placed) {
      const pos = planetPosition(p);
      expect(pos.y).toBe(0);
      expect(Math.hypot(pos.x, pos.z)).toBeCloseTo(p.orbitRx, 3);
    }
  });

  it("el centro del mapa es el centro del espacio", () => {
    expect(planetPosition({ x: SKY.width / 2, y: SKY.height / 2 })).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("la altura de un concepto no cambia y queda entre -1 y 1", () => {
    for (let id = 1; id < 200; id++) {
      const h = heightOf(id);
      expect(h).toBe(heightOf(id));
      expect(Math.abs(h)).toBeLessThanOrEqual(1);
    }
    expect(new Set([1, 2, 3, 4, 5].map(heightOf)).size).toBe(5);
  });

  it("las estrellas quedan cerca de su planeta", () => {
    const p = placed[0]!;
    const center = planetPosition(p);
    for (const s of placeStars(p, [1, 2, 3, 4, 5, 6, 7, 8])) {
      const pos = starPosition(s, p);
      expect(Math.hypot(pos.x - center.x, pos.y - center.y, pos.z - center.z)).toBeLessThan(p.r + 80);
    }
  });
});
