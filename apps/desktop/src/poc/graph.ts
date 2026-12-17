import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimNode } from "d3-force-3d";

export type Kind = "discipline" | "module" | "concept";

export interface BenchNode extends SimNode {
  id: number;
  kind: Kind;
  parent: number | null;
}

export interface BenchGraph {
  nodes: BenchNode[];
  links: { source: number; target: number }[];
  layoutMs: number;
}

/** Universo sintético: 6 disciplinas, 36 módulos y `concepts` estrellas. */
export function buildGraph(concepts: number, ticks = 300): BenchGraph {
  const nodes: BenchNode[] = [];
  const links: { source: number; target: number }[] = [];
  let id = 0;
  const disciplines: number[] = [];
  const modules: number[] = [];
  for (let d = 0; d < 6; d++) {
    disciplines.push(id);
    nodes.push({ id: id++, kind: "discipline", parent: null });
  }
  for (let m = 0; m < 36; m++) {
    const parent = disciplines[m % disciplines.length] ?? 0;
    modules.push(id);
    links.push({ source: id, target: parent });
    nodes.push({ id: id++, kind: "module", parent });
  }
  for (let c = 0; c < concepts; c++) {
    const parent = modules[c % modules.length] ?? 0;
    links.push({ source: id, target: parent });
    nodes.push({ id: id++, kind: "concept", parent });
  }

  const start = performance.now();
  forceSimulation(nodes, 3)
    .force(
      "link",
      forceLink<BenchNode, { source: number; target: number }>(links)
        .id((n) => n.id)
        .distance(12)
        .strength(0.6),
    )
    .force("charge", forceManyBody().strength(-18).theta(0.9))
    .force("center", forceCenter(0, 0, 0))
    .stop()
    .tick(ticks);
  return { nodes, links, layoutMs: performance.now() - start };
}

/** Promedio y "1 % más lento" a partir de las duraciones de cada cuadro. */
export function frameStats(frameMs: number[]): { avgFps: number; low1Fps: number; frames: number } {
  if (frameMs.length === 0) return { avgFps: 0, low1Fps: 0, frames: 0 };
  const total = frameMs.reduce((a, b) => a + b, 0);
  const sorted = [...frameMs].sort((a, b) => b - a);
  const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
  const worstAvg = worst.reduce((a, b) => a + b, 0) / worst.length;
  return {
    avgFps: Math.round((1000 * frameMs.length) / total),
    low1Fps: Math.round(1000 / worstAvg),
    frames: frameMs.length,
  };
}
