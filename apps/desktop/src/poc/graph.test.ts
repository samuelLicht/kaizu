import { buildGraph, frameStats } from "./graph";

describe("buildGraph", () => {
  it("arma 2.000 estrellas con posiciones en 3D", () => {
    const g = buildGraph(2000, 20);
    expect(g.nodes.filter((n) => n.kind === "concept")).toHaveLength(2000);
    expect(g.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.z))).toBe(true);
  });
});

describe("frameStats", () => {
  it("calcula promedio y el 1 % más lento", () => {
    const frames = [...Array<number>(99).fill(10), 50];
    const s = frameStats(frames);
    expect(s.avgFps).toBe(Math.round(100000 / 1040));
    expect(s.low1Fps).toBe(20);
  });
});
