declare module "d3-force-3d" {
  export interface SimNode {
    index?: number;
    x?: number;
    y?: number;
    z?: number;
    vx?: number;
    vy?: number;
    vz?: number;
  }
  export interface Simulation<N extends SimNode> {
    force(name: string, force: unknown): Simulation<N>;
    stop(): Simulation<N>;
    tick(iterations?: number): Simulation<N>;
    nodes(): N[];
  }
  export function forceSimulation<N extends SimNode>(nodes: N[], numDimensions?: number): Simulation<N>;
  export function forceLink<N extends SimNode, L>(links: L[]): {
    id(fn: (n: N) => string | number): ReturnType<typeof forceLink<N, L>>;
    distance(d: number | ((l: L) => number)): ReturnType<typeof forceLink<N, L>>;
    strength(s: number | ((l: L) => number)): ReturnType<typeof forceLink<N, L>>;
  };
  export function forceManyBody(): { strength(s: number): ReturnType<typeof forceManyBody>; theta(t: number): ReturnType<typeof forceManyBody> };
  export function forceCenter(x?: number, y?: number, z?: number): unknown;
}
