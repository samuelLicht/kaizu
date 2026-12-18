import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, type MutableRefObject } from "react";
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  SRGBColorSpace,
  Vector3,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { labelLines, type PlacedPlanet } from "../lib/planets";
import { moonPosition, planetPosition, starPosition } from "../lib/space";

export interface Star3 {
  id: number;
  planetId: string;
  x: number;
  y: number;
  r: number;
  name: string;
  level: number | null;
}

/** Lo que los botones de la vista le piden a la cámara 3D. */
export interface SpaceControls {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

interface Props {
  planets: PlacedPlanet[];
  stars: Star3[];
  selectedId: string | null;
  selectedStar: number | null;
  onSelect: (id: string) => void;
  onSelectStar?: (id: number) => void;
  controls: MutableRefObject<SpaceControls | null>;
}

/** Un clic que movió el puntero más que esto fue un giro de cámara, no una selección. */
const CLICK_SLOP = 5;
const HOME = new Vector3(0, 430, 720);

function token(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** El nombre del planeta como textura, en una o dos líneas. */
function labelTexture(name: string, color: string): { map: CanvasTexture; aspect: number; height: number } {
  const lines = labelLines(name);
  const size = 44;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = `500 ${size}px "IBM Plex Sans", system-ui, sans-serif`;
  ctx.font = font;
  const width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 24;
  canvas.width = width;
  canvas.height = Math.ceil(lines.length * size * 1.25 + 16);
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  ctx.lineWidth = 10;
  ctx.strokeStyle = token("--u-bg", "#0e0b1f");
  ctx.fillStyle = color;
  lines.forEach((line, i) => {
    ctx.strokeText(line, width / 2, 8 + i * size * 1.25);
    ctx.fillText(line, width / 2, 8 + i * size * 1.25);
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return { map, aspect: canvas.width / canvas.height, height: canvas.height };
}

/** Un círculo sobre el plano, para dibujar una órbita. */
function circle(radius: number): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * Math.PI * 2;
    points.push(radius * Math.cos(a), 0, radius * Math.sin(a));
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
}

function glowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

function Controls({ controls }: { controls: MutableRefObject<SpaceControls | null> }) {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.minDistance = 120;
    orbit.maxDistance = 1800;
    orbit.zoomToCursor = true;
    const onChange = () => invalidate();
    orbit.addEventListener("change", onChange);
    const dolly = (factor: number) => {
      camera.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target);
      orbit.update();
    };
    controls.current = {
      zoomIn: () => dolly(1 / 1.5),
      zoomOut: () => dolly(1.5),
      reset: () => {
        orbit.target.set(0, 0, 0);
        camera.position.copy(HOME);
        orbit.update();
      },
    };
    return () => {
      orbit.removeEventListener("change", onChange);
      orbit.dispose();
      controls.current = null;
    };
  }, [camera, gl, invalidate, controls]);
  return null;
}

function Backdrop({ color }: { color: string }) {
  const geometry = useMemo(() => {
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const points: number[] = [];
    for (let i = 0; i < 700; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = 1900 + rand() * 600;
      const s = Math.sqrt(1 - u * u);
      points.push(r * s * Math.cos(a), r * u, r * s * Math.sin(a));
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(points, 3));
    return g;
  }, []);
  return (
    <points geometry={geometry}>
      <pointsMaterial color={color} size={1.6} sizeAttenuation={false} transparent opacity={0.55} />
    </points>
  );
}

function PlanetBody({
  planet,
  selected,
  onSelect,
  text,
}: {
  planet: PlacedPlanet;
  selected: boolean;
  onSelect: (id: string) => void;
  text: string;
}) {
  const pos = planetPosition(planet);
  const base = token(`--planet-${planet.hue}`, "#6f58d6");
  const light = token(`--planet-${planet.hue}-light`, "#c9bbff");
  const label = useMemo(() => labelTexture(planet.name, text), [planet.name, text]);
  useEffect(() => () => label.map.dispose(), [label]);
  // Los nombres miden lo mismo en pantalla, estén cerca o lejos.
  const labelHeight = label.height * 0.0004;
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > CLICK_SLOP) return;
    e.stopPropagation();
    onSelect(planet.id);
  };
  return (
    <group>
      <mesh
        position={[pos.x, pos.y, pos.z]}
        onClick={click}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.dataset.spaceHover = "true";
        }}
        onPointerOut={() => {
          delete document.body.dataset.spaceHover;
        }}
      >
        <sphereGeometry args={[planet.r, 48, 32]} />
        <meshStandardMaterial color={base} emissive={light} emissiveIntensity={0.12} roughness={0.75} />
      </mesh>
      {selected && (
        <mesh position={[pos.x, pos.y, pos.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[planet.r + 6, planet.r + 8, 64]} />
          <meshBasicMaterial color={token("--u-accent", "#b9a6ff")} transparent opacity={0.9} />
        </mesh>
      )}
      {planet.moons.map((m, i) => {
        const mp = moonPosition(m, planet);
        return (
          <mesh key={i} position={[mp.x, mp.y, mp.z]}>
            <sphereGeometry args={[m.r, 16, 12]} />
            <meshStandardMaterial color={token("--u-text-2", "#b8b0d9")} roughness={0.9} />
          </mesh>
        );
      })}
      <sprite
        position={[pos.x, pos.y - planet.r - 6, pos.z]}
        center={[0.5, 1]}
        scale={[labelHeight * label.aspect, labelHeight, 1]}
        onClick={click}
      >
        <spriteMaterial map={label.map} transparent depthWrite={false} sizeAttenuation={false} />
      </sprite>
    </group>
  );
}

export default function Universe3D({ planets, stars, selectedId, selectedStar, onSelect, onSelectStar, controls }: Props) {
  const accent = token("--u-accent", "#b9a6ff");
  const text = token("--u-text", "#e6e1fa");
  const glow = useMemo(() => glowTexture(), []);
  const byId = useMemo(() => new Map(planets.map((p) => [p.id, p])), [planets]);
  const orbits = useMemo(() => planets.map((p) => ({ id: p.id, geometry: circle(p.orbitRx) })), [planets]);
  useEffect(() => () => orbits.forEach((o) => o.geometry.dispose()), [orbits]);
  useEffect(() => () => glow.dispose(), [glow]);

  useEffect(
    () => () => {
      delete document.body.dataset.spaceHover;
    },
    [],
  );

  return (
    <Canvas
      className="universe-space"
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ position: HOME.toArray(), fov: 45, near: 1, far: 6000 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
    >
      <Controls controls={controls} />
      <ambientLight intensity={0.55} />
      <pointLight position={[0, 0, 0]} intensity={2.2} decay={0} />
      <Backdrop color={text} />

      <mesh>
        <sphereGeometry args={[9, 24, 16]} />
        <meshBasicMaterial color={accent} />
      </mesh>
      <sprite scale={[130, 130, 1]}>
        <spriteMaterial map={glow} color={accent} transparent blending={AdditiveBlending} depthWrite={false} />
      </sprite>

      {orbits.map((o) => (
        <lineLoop key={`orbit-${o.id}`} geometry={o.geometry}>
          <lineBasicMaterial color={text} transparent opacity={0.16} />
        </lineLoop>
      ))}

      {planets.map((p) => (
        <PlanetBody key={p.id} planet={p} selected={selectedId === p.id} onSelect={onSelect} text={text} />
      ))}

      {stars.map((s) => {
        const planet = byId.get(s.planetId);
        if (!planet) return null;
        const pos = starPosition(s, planet);
        const studied = s.level !== null;
        const level = s.level ?? 0;
        const chosen = selectedStar === s.id;
        return (
          <mesh
            key={s.id}
            position={[pos.x, pos.y, pos.z]}
            onClick={(e) => {
              if (e.delta > CLICK_SLOP) return;
              e.stopPropagation();
              onSelectStar?.(s.id);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.dataset.spaceHover = "true";
            }}
            onPointerOut={() => {
          delete document.body.dataset.spaceHover;
        }}
          >
            <sphereGeometry args={[(chosen ? 4.2 : s.r) + (studied ? level * 1.6 : 0), 12, 8]} />
            <meshBasicMaterial
              color={chosen ? text : studied ? accent : text}
              transparent
              opacity={chosen ? 1 : studied ? 0.25 + 0.75 * level : 0.5}
            />
          </mesh>
        );
      })}
    </Canvas>
  );
}
