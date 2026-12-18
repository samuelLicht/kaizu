import { describe, expect, it } from "vitest";
import { home, panBy, parseBox, viewBoxOf, zoomAt } from "./camera";

const base = parseBox("0 0 1000 600");

describe("cámara del universo", () => {
  it("empieza mostrando el mapa entero", () => {
    expect(viewBoxOf(base, home(base))).toBe("0 0 1000 600");
  });

  it("acerca dejando quieto el punto bajo el cursor", () => {
    const cam = zoomAt(base, home(base), 2, { x: 250, y: 150 });
    expect(cam.zoom).toBe(2);
    // El punto (250, 150) sigue en el mismo sitio relativo de la vista.
    const [x, y, w, h] = viewBoxOf(base, cam).split(" ").map(Number);
    expect((250 - x!) / w!).toBeCloseTo(0.25);
    expect((150 - y!) / h!).toBeCloseTo(0.25);
  });

  it("no aleja más allá del mapa entero ni acerca sin límite", () => {
    expect(zoomAt(base, home(base), 0.2).zoom).toBe(1);
    expect(zoomAt(base, home(base), 100).zoom).toBe(4);
  });

  it("no deja arrastrar el mapa fuera de la vista", () => {
    expect(panBy(base, home(base), 300, 0)).toEqual(home(base));
    const near = zoomAt(base, home(base), 2);
    const moved = panBy(base, near, 10_000, 10_000);
    expect(viewBoxOf(base, moved)).toBe("0 0 500 300");
  });
});
