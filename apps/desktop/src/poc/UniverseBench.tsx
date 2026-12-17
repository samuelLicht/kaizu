import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { buildGraph, frameStats, type BenchGraph } from "./graph";

const CONCEPTS = 2000;
const SECONDS_3D = 15;
const SECONDS_IDLE = 10;
const SECONDS_2D = 10;

type Phase = "layout" | "3d" | "idle" | "2d" | "done";

interface Result {
  layoutMs: number;
  renderer: string;
  fps3d: ReturnType<typeof frameStats> | null;
  idleFrames: number;
  fps2d: ReturnType<typeof frameStats> | null;
}

const SCALE = { discipline: 3.2, module: 1.6, concept: 0.45 } as const;

function Universe({ graph, phase, onFrame }: { graph: BenchGraph; phase: Phase; onFrame: (ms: number) => void }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const angle = useRef(0);

  const lines = useMemo(() => {
    const positions = new Float32Array(graph.links.length * 6);
    graph.links.forEach((l, i) => {
      const a = graph.nodes[l.source];
      const b = graph.nodes[l.target];
      positions.set([a?.x ?? 0, a?.y ?? 0, a?.z ?? 0, b?.x ?? 0, b?.y ?? 0, b?.z ?? 0], i * 6);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [graph]);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    graph.nodes.forEach((n, i) => {
      const s = SCALE[n.kind];
      matrix.makeScale(s, s, s).setPosition(n.x ?? 0, n.y ?? 0, n.z ?? 0);
      m.setMatrixAt(i, matrix);
      // Brillo simulado: en la app real sale de la retención de cada concepto.
      const glow = n.kind === "concept" ? 0.35 + ((i * 37) % 100) / 154 : 1;
      color.set(n.kind === "concept" ? "#e6e1fa" : "#b9a6ff").multiplyScalar(glow);
      m.setColorAt(i, color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [graph]);

  useFrame((_, delta) => {
    if (phase === "idle") onFrame(-1);
    if (phase !== "3d") return;
    angle.current += delta * 0.25;
    camera.position.set(Math.sin(angle.current) * 260, 60, Math.cos(angle.current) * 260);
    camera.lookAt(0, 0, 0);
    onFrame(delta * 1000);
  });

  return (
    <>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#2c2552" />
      </lineSegments>
      <instancedMesh ref={mesh} args={[undefined, undefined, graph.nodes.length]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

function Universe2D({ graph, onFrame, onDone }: { graph: BenchGraph; onFrame: (ms: number) => void; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Las funciones van en refs para que un render del panel no reinicie la medición.
  const frameRef = useRef(onFrame);
  const doneRef = useRef(onDone);
  frameRef.current = onFrame;
  doneRef.current = onDone;
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = el.clientWidth * dpr;
    el.height = el.clientHeight * dpr;
    // Escala según lo lejos que quedó la estrella más alejada del centro.
    const reach = Math.max(1, ...graph.nodes.map((n) => Math.hypot(n.x ?? 0, n.y ?? 0, n.z ?? 0)));
    const start = performance.now();
    let last = start;
    let raf = 0;
    function draw(now: number) {
      if (!el || !ctx) return;
      frameRef.current(now - last);
      last = now;
      const a = ((now - start) / 1000) * 0.25;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const k = (Math.min(el.width, el.height) * 0.45) / reach;
      const cx = el.width / 2;
      const cy = el.height / 2;
      const px = (n: BenchGraph["nodes"][number]) => cx + ((n.x ?? 0) * cos - (n.z ?? 0) * sin) * k;
      const py = (n: BenchGraph["nodes"][number]) => cy + (n.y ?? 0) * k;
      ctx.fillStyle = "#0e0b1f";
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.strokeStyle = "#2c2552";
      ctx.beginPath();
      for (const l of graph.links) {
        const s = graph.nodes[l.source];
        const t = graph.nodes[l.target];
        if (!s || !t) continue;
        ctx.moveTo(px(s), py(s));
        ctx.lineTo(px(t), py(t));
      }
      ctx.stroke();
      for (const n of graph.nodes) {
        ctx.fillStyle = n.kind === "concept" ? "#e6e1fa" : "#b9a6ff";
        const r = SCALE[n.kind] * k * 0.8;
        ctx.beginPath();
        ctx.arc(px(n), py(n), Math.max(r, 1), 0, Math.PI * 2);
        ctx.fill();
      }
      if (now - start < SECONDS_2D * 1000) raf = requestAnimationFrame(draw);
      else doneRef.current();
    }
    raf = requestAnimationFrame((t) => {
      last = t;
      raf = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(raf);
  }, [graph]);
  return <canvas ref={canvas} className="bench-canvas" />;
}

function report(r: Result): string {
  const f = (s: Result["fps3d"]) => (s ? `${s.avgFps} cuadros/s de promedio, ${s.low1Fps} en el 1 % más lento (${s.frames} cuadros)` : "sin medir");
  return [
    "Kaizu, prueba 2: universo en WebView2",
    `Estrellas: ${CONCEPTS}, con 6 disciplinas y 36 módulos`,
    `Tarjeta que dibuja: ${r.renderer}`,
    `Pantalla: ${window.screen.width}x${window.screen.height}, escala ${window.devicePixelRatio}`,
    `Cálculo de posiciones (300 pasos): ${Math.round(r.layoutMs)} ms`,
    `3D girando ${SECONDS_3D} s: ${f(r.fps3d)}`,
    `Cuadros dibujados en reposo (${SECONDS_IDLE} s): ${r.idleFrames}`,
    `2D girando ${SECONDS_2D} s: ${f(r.fps2d)}`,
  ].join("\n");
}

export default function UniverseBench({ onClose }: { onClose: () => void }) {
  const [graph, setGraph] = useState<BenchGraph | null>(null);
  const [phase, setPhase] = useState<Phase>("layout");
  const [result, setResult] = useState<Result>({ layoutMs: 0, renderer: "?", fps3d: null, idleFrames: 0, fps2d: null });
  const [copied, setCopied] = useState(false);
  const frames3d = useRef<number[]>([]);
  const frames2d = useRef<number[]>([]);
  const idle = useRef(0);

  useEffect(() => {
    if (phase === "layout") {
      // Se calcula después de pintar el panel, para que se vea qué está pasando.
      const t = window.setTimeout(() => {
        const g = buildGraph(CONCEPTS);
        setGraph(g);
        setResult((r) => ({ ...r, layoutMs: g.layoutMs }));
        setPhase("3d");
      }, 120);
      return () => window.clearTimeout(t);
    }
    if (phase === "3d") {
      // El primer segundo se descarta: incluye subir la geometría a la tarjeta.
      const warm = window.setTimeout(() => (frames3d.current = []), 1000);
      const t = window.setTimeout(() => {
        setResult((r) => ({ ...r, fps3d: frameStats(frames3d.current) }));
        setPhase("idle");
      }, (SECONDS_3D + 1) * 1000);
      return () => {
        window.clearTimeout(warm);
        window.clearTimeout(t);
      };
    }
    if (phase === "idle") {
      idle.current = 0;
      const t = window.setTimeout(() => {
        setResult((r) => ({ ...r, idleFrames: idle.current }));
        setPhase("2d");
      }, SECONDS_IDLE * 1000);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [phase]);

  const text = report(result);
  const status: Record<Phase, string> = {
    layout: "Calculando dónde va cada estrella…",
    "3d": `Girando el universo 3D durante ${SECONDS_3D} s…`,
    idle: `En reposo ${SECONDS_IDLE} s: mira la columna GPU de Kaizu en el Administrador de tareas.`,
    "2d": `Probando la vista 2D durante ${SECONDS_2D} s…`,
    done: "Listo. Copia el resultado y mándamelo.",
  };

  return (
    <div className="bench" role="dialog" aria-modal="true" aria-label="Prueba del universo">
      <div className="bench-stage">
        {!graph ? null : phase === "2d" ? (
          <Universe2D
            graph={graph}
            onFrame={(ms) => frames2d.current.push(ms)}
            onDone={() => {
              setResult((r) => ({ ...r, fps2d: frameStats(frames2d.current.slice(30)) }));
              setPhase("done");
            }}
          />
        ) : (
          <Canvas
            frameloop={phase === "3d" ? "always" : "demand"}
            dpr={[1, 2]}
            camera={{ position: [0, 60, 260], fov: 50, near: 0.5, far: 2000 }}
            gl={{ antialias: true, powerPreference: "high-performance" }}
            onCreated={({ gl, scene }) => {
              scene.background = new THREE.Color("#0e0b1f");
              const ctx = gl.getContext();
              const ext = ctx.getExtension("WEBGL_debug_renderer_info");
              const renderer = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
              setResult((r) => ({ ...r, renderer }));
            }}
          >
            <Universe
              graph={graph}
              phase={phase}
              onFrame={(ms) => {
                if (ms < 0) idle.current += 1;
                else frames3d.current.push(ms);
              }}
            />
          </Canvas>
        )}
      </div>
      <aside className="bench-panel">
        <p className="bench-status" role="status">
          {status[phase]}
        </p>
        <pre className="bench-result">{text}</pre>
        <div className="bench-actions">
          <button
            type="button"
            className="ghost-button"
            disabled={phase !== "done"}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => setCopied(true));
            }}
          >
            {copied ? "Copiado" : "Copiar resultado"}
          </button>
          <button type="button" className="ghost-button" onClick={onClose}>
            Cerrar prueba
          </button>
        </div>
      </aside>
    </div>
  );
}
