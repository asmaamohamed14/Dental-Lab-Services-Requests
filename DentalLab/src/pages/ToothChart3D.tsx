/**
 * Interactive 3D dental study model. Front view by default — drag to rotate,
 * click a tooth to select it (a glowing pin marks the selection).
 * Fully procedural (no external asset) — crowns are lathe-turned per tooth type.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';

interface Props {
  selected: Set<string>;
  onToggle: (tooth: string) => void;
}

const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

const RX = 2.95; // narrower → rounded horseshoe, not a wide flat fan
const RZ = 3.05; // deeper front-to-back, like a real dental arch
const GAP = -0.05; // slight overlap so rounded crowns meet at broad contact points, like real teeth
const GUM_A = 1.78; // half-angle the gum ridge sweeps
const GUM_LINE = 0.72; // y where crowns emerge from the gum (raise → wider open bite)
const EXPOSED = 0.56; // visible crown height below the gum line

type ToothType = 'incisor' | 'canine' | 'premolar' | 'molar';

function toothMeta(i: number): { type: ToothType; w: number; h: number; d: number } {
  if (i < 3 || i > 12) return { type: 'molar', w: 0.72, h: 0.94, d: 0.64 };
  if ((i >= 3 && i <= 4) || (i >= 11 && i <= 12)) return { type: 'premolar', w: 0.56, h: 0.9, d: 0.52 };
  if (i === 5 || i === 10) return { type: 'canine', w: 0.5, h: 1.06, d: 0.5 };
  if (i === 7 || i === 8) return { type: 'incisor', w: 0.55, h: 0.98, d: 0.4 }; // centrals
  return { type: 'incisor', w: 0.44, h: 0.86, d: 0.36 }; // laterals
}

// deterministic per-index jitter so the arch never looks perfectly machine-made
function jitter(i: number): number {
  return (((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1 - 0.5;
}

/* ---- lathe-turned crown silhouettes: neck → bulge → biting surface ---- */
const PROFILE: Record<ToothType, [number, number][]> = {
  incisor: [
    [0.05, -0.5], [0.15, -0.34], [0.25, -0.16], [0.33, 0.02],
    [0.36, 0.2], [0.33, 0.36], [0.24, 0.46], [0.12, 0.5], [0.0, 0.5],
  ],
  canine: [
    [0.05, -0.5], [0.16, -0.32], [0.3, -0.08], [0.37, 0.14],
    [0.33, 0.34], [0.22, 0.5], [0.1, 0.62], [0.0, 0.7],
  ],
  premolar: [
    [0.07, -0.5], [0.2, -0.3], [0.35, -0.04], [0.41, 0.18],
    [0.37, 0.36], [0.26, 0.46], [0.12, 0.5], [0.0, 0.47],
  ],
  molar: [
    [0.09, -0.5], [0.24, -0.28], [0.41, -0.02], [0.47, 0.2],
    [0.43, 0.36], [0.3, 0.45], [0.14, 0.48], [0.0, 0.45],
  ],
};

const CROWN_CACHE: Partial<Record<ToothType, THREE.LatheGeometry>> = {};
function crown(type: ToothType): THREE.LatheGeometry {
  const cached = CROWN_CACHE[type];
  if (cached) return cached;
  const pts = PROFILE[type].map(([r, y]) => new THREE.Vector2(Math.max(r, 0.001), y));
  const g = new THREE.LatheGeometry(pts, 28);
  g.computeVertexNormals();
  CROWN_CACHE[type] = g;
  return g;
}

interface Placed {
  num: number;
  upper: boolean;
  pos: [number, number, number];
  rot: [number, number, number];
  m: ReturnType<typeof toothMeta>;
}

// local arc-length radius of the elliptical arch at angle u
function archR(u: number): number {
  return Math.hypot(RX * Math.cos(u), RZ * Math.sin(u));
}

function seat(num: number, i: number, u: number, upper: boolean): Placed {
  const m = toothMeta(i);
  // upper arch sits slightly forward of the lower → natural overbite
  const zShift = upper ? 0.1 : -0.04;
  const x = RX * Math.sin(u);
  const z = -RZ * Math.cos(u) + zShift;
  const mag = GUM_LINE - EXPOSED + m.h / 2 + jitter(i) * 0.02;
  const y = upper ? mag : -mag;
  const tilt = (upper ? 0.04 : -0.04) + jitter(i) * 0.03;
  return { num, upper, pos: [x, y, z], rot: [tilt, u, jitter(num) * 0.04], m };
}

// pack teeth edge-to-edge along the arch, walking outward from the midline
function placeArch(nums: number[], upper: boolean): Placed[] {
  const out: Placed[] = [];
  for (const dir of [1, -1]) {
    let u = 0;
    const range = dir === 1 ? [8, 9, 10, 11, 12, 13, 14, 15] : [7, 6, 5, 4, 3, 2, 1, 0];
    for (const i of range) {
      const halfW = toothMeta(i).w / 2 + GAP / 2;
      u += dir * (halfW / archR(u));
      out.push(seat(nums[i], i, u, upper));
      u += dir * (halfW / archR(u));
    }
  }
  return out;
}

/* ---- gum: a slim rounded ridge following the arch ---- */
function gumRidgeGeometry(): THREE.ExtrudeGeometry {
  const W = 0.34; // half band width
  const A = GUM_A;
  const N = 64;
  const shape = new THREE.Shape();
  for (let s = 0; s <= N; s++) {
    const u = -A + (2 * A * s) / N;
    const x = (RX + W) * Math.sin(u);
    const y = (RZ + W) * Math.cos(u);
    if (s === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let s = N; s >= 0; s--) {
    const u = -A + (2 * A * s) / N;
    shape.lineTo((RX - W) * Math.sin(u), (RZ - W) * Math.cos(u));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.17,
    bevelSize: 0.16,
    bevelSegments: 6,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.17, 0);
  geo.computeVertexNormals();
  return geo;
}

function GumRidge({ upper }: { upper: boolean }) {
  const geo = useMemo(() => gumRidgeGeometry(), []);
  return (
    <group position={[0, upper ? GUM_LINE : -GUM_LINE, 0]} scale={[1, upper ? 1 : -1, 1]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#e7a9ae"
          roughness={0.42}
          clearcoat={0.45}
          clearcoatRoughness={0.38}
          sheen={0.7}
          sheenColor="#ffc9d0"
          emissive="#5a2529"
          emissiveIntensity={0.12}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function Tooth({
  p,
  selected,
  onToggle,
  onHover,
}: {
  p: Placed;
  selected: boolean;
  onToggle: (n: string) => void;
  onHover: (n: number | null) => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const getThree = useThree((s) => s.get);
  const setOrbit = (on: boolean) => {
    const c = getThree().controls as { enabled: boolean } | null;
    if (c) c.enabled = on;
  };
  const target = selected ? 1.1 : 1;
  useFrame(() => {
    if (ref.current) {
      const s = ref.current.scale.x + (target - ref.current.scale.x) * 0.2;
      ref.current.scale.setScalar(s);
    }
  });
  const front = p.m.type === 'incisor' || p.m.type === 'canine';
  // lathe profile is ~0.9 across and ~1.0 tall → fit to the tooth box, flatten depth.
  // crowns are scaled a touch wider than their slot so their rounded flanks meet flush.
  const sx = p.m.w / 0.78;
  const sy = p.m.h / 1.0;
  const sz = (p.m.d / 0.9) * 0.82;
  return (
    <group ref={ref} position={p.pos} rotation={p.rot}>
      <mesh
        geometry={crown(p.m.type)}
        scale={[sx, sy, sz]}
        rotation={p.upper ? [Math.PI, 0, 0] : [0, 0, 0]}
        castShadow
        receiveShadow
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          // stop OrbitControls from treating the press as a drag-to-rotate
          e.stopPropagation();
          setOrbit(false);
        }}
        onPointerUp={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setOrbit(true);
          onToggle(String(p.num));
        }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          onHover(p.num);
        }}
        onPointerOut={() => onHover(null)}
      >
        <meshPhysicalMaterial
          color={selected ? '#c3a2ee' : '#f7f2e8'}
          roughness={selected ? 0.28 : 0.34}
          clearcoat={0.95}
          clearcoatRoughness={0.15}
          metalness={0}
          sheen={0.5}
          sheenColor={selected ? '#e7d4ff' : '#fffdf7'}
          transmission={front && !selected ? 0.16 : 0}
          thickness={0.45}
          ior={1.6}
          emissive={selected ? '#7b52c9' : '#241d12'}
          emissiveIntensity={selected ? 0.42 : 0.04}
        />
      </mesh>
    </group>
  );
}

const FIT_TARGET = new THREE.Vector3(0, 0, -0.4);
// default framing shown when the popup opens: a straight-on FRONT view at eye
// level from OUTSIDE the mouth (negative Z), so you see the outer/labial faces
// of the teeth — not looking into the open side of the arch.
const DEFAULT_CAM = new THREE.Vector3(0, 0.9, -16);

/* Reset to the default framing whenever the canvas is (re)mounted or resized,
   but NOT on a tooth click — selecting a tooth must not snap the view. */
function FitCamera() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const getThree = useThree((s) => s.get);
  const done = useRef(false);
  useEffect(() => {
    // run once the canvas has a real size; re-run only on genuine resizes
    if (size.width < 2 || size.height < 2) return;
    if (done.current) return;
    done.current = true;
    camera.position.copy(DEFAULT_CAM);
    camera.lookAt(FIT_TARGET);
    camera.updateProjectionMatrix();
    const c = getThree().controls as { target: THREE.Vector3; update: () => void } | null;
    if (c) {
      c.target.copy(FIT_TARGET);
      c.update();
    }
  }, [camera, size, getThree]);
  return null;
}

function Scene({ selected, onToggle }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const teeth = useMemo(() => [...placeArch(UPPER, true), ...placeArch(LOWER, false)], []);
  const hoverPos = hover != null ? teeth.find((t) => t.num === hover)?.pos : undefined;
  const picked = teeth.filter((t) => selected.has(String(t.num)));
  const getThree = useThree((s) => s.get);

  // safety net: always restore orbit control after any pointer release
  useEffect(() => {
    const restore = () => {
      const c = getThree().controls as { enabled: boolean } | null;
      if (c) c.enabled = true;
    };
    window.addEventListener('pointerup', restore);
    window.addEventListener('pointercancel', restore);
    return () => {
      window.removeEventListener('pointerup', restore);
      window.removeEventListener('pointercancel', restore);
    };
  }, [getThree]);

  return (
    <>
      <FitCamera />
      <ambientLight intensity={0.58} />
      <hemisphereLight args={['#fbf7ff', '#efd9d6', 0.7]} />
      {/* key — on the camera side (negative Z) */}
      <directionalLight
        position={[5, 8, -12]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0005}
      >
        <orthographicCamera attach="shadow-camera" args={[-9, 9, 9, -9, 0.1, 30]} />
      </directionalLight>
      {/* cool fill (matches the lavender backdrop) */}
      <directionalLight position={[-7, 2, -6]} intensity={0.5} color="#e9e4ff" />
      {/* rim / back */}
      <directionalLight position={[0, 4, 10]} intensity={0.7} color="#fff2ea" />
      {/* overhead catchlight */}
      <directionalLight position={[0, 10, -3]} intensity={0.32} color="#ffffff" />
      <pointLight position={[0, 1, -8]} intensity={0.45} distance={22} decay={2} />

      <group rotation={[0.015, 0, 0]}>
        <GumRidge upper />
        <GumRidge upper={false} />
        {teeth.map((p) => (
          <Tooth
            key={p.num}
            p={p}
            selected={selected.has(String(p.num))}
            onToggle={onToggle}
            onHover={setHover}
          />
        ))}
      </group>

      {picked.map((t) => (
        <Html
          key={t.num}
          position={[t.pos[0], t.pos[1] + (t.upper ? 0.08 : -0.08), t.pos[2] - 0.7]}
          center
          zIndexRange={[20, 0]}
        >
          <button
            type="button"
            className="tc3d-pin"
            title={`Deselect tooth ${t.num}`}
            onClick={() => onToggle(String(t.num))}
          >
            <span className="tc3d-pin-dot">{t.num}</span>
          </button>
        </Html>
      ))}

      {hoverPos && !selected.has(String(hover)) && (
        <Html
          position={[hoverPos[0], hoverPos[1] + 0.5, hoverPos[2] - 0.2]}
          center
          style={{ pointerEvents: 'none' }}
        >
          <div className="tc3d-tip">{hover}</div>
        </Html>
      )}

      <ContactShadows position={[0, -1.9, 0]} opacity={0.26} scale={16} blur={2.8} far={5} />
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={5}
        maxDistance={22}
        minPolarAngle={0.1}
        maxPolarAngle={2.3}
        target={[0, 0, -0.4]}
      />
    </>
  );
}

export function ToothChart({ selected, onToggle }: Props) {
  return (
    <div className="tc3d-wrap">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.9, -16], fov: 32 }}
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <Scene selected={selected} onToggle={onToggle} />
      </Canvas>
      <span className="tc3d-hint">Drag to rotate · scroll to zoom · click a tooth</span>
    </div>
  );
}
