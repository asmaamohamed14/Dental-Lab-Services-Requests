/**
 * FDI dental chart (2D). Two wide arches — upper (∪) and lower (∩) — meeting at
 * the bite line, teeth tilted to follow each curve. Selecting a tooth only
 * recolours it (never moves); large forgiving hit-areas.
 *
 * The chart fills its container and supports scroll/pinch-to-zoom plus
 * drag-to-pan (mirroring the 3D view's controls) by manipulating the SVG
 * viewBox directly — no extra rendering library needed.
 */
import { useEffect, useRef, useState } from 'react';

interface Props {
  selected: Set<string>;
  onToggle: (tooth: string) => void;
}

const W = 1040;
const H = 620;
const CX = W / 2;
const MIDY = H / 2;
const RX = 410; // arch width radius
const RY = 300; // arch height radius (molars rise toward the corners → round arch)
const GAP = 13;
const FRONT_UP = MIDY - 22;
const FRONT_LOW = MIDY + 22;

const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

type ToothType = 'incisor' | 'canine' | 'premolar' | 'molar';

function meta(i: number): { w: number; h: number } {
  if (i < 3 || i > 12) return { w: 46, h: 44 };
  if ((i >= 3 && i <= 4) || (i >= 11 && i <= 12)) return { w: 42, h: 42 };
  if (i === 5 || i === 10) return { w: 40, h: 46 };
  return { w: 36, h: 42 };
}
function ttype(i: number): ToothType {
  if (i < 3 || i > 12) return 'molar';
  if ((i >= 3 && i <= 4) || (i >= 11 && i <= 12)) return 'premolar';
  if (i === 5 || i === 10) return 'canine';
  return 'incisor';
}

interface Placed {
  num: number;
  i: number;
  x: number;
  y: number;
  rot: number;
}

function pack(nums: number[], upper: boolean): Placed[] {
  const front = upper ? FRONT_UP : FRONT_LOW;
  const s = upper ? -1 : 1; // molars go up for upper, down for lower
  const curve = (th: number): [number, number] => [
    CX + RX * Math.sin(th),
    front + s * RY * (1 - Math.cos(th)),
  ];
  const speed = (th: number) => Math.hypot(RX * Math.cos(th), RY * Math.sin(th));
  // tangent tilt (deg) — reversed so teeth fan out along the arch like the ref
  const slope = (th: number) =>
    (-s * Math.atan2(RY * Math.sin(th), RX * Math.cos(th)) * 180) / Math.PI;

  const out: Placed[] = [];
  for (const dir of [1, -1] as const) {
    let th = 0;
    const range = dir === 1 ? [8, 9, 10, 11, 12, 13, 14, 15] : [7, 6, 5, 4, 3, 2, 1, 0];
    for (const i of range) {
      const half = meta(i).w / 2 + GAP / 2;
      th += dir * (half / speed(th));
      const [x, y] = curve(th);
      out.push({ num: nums[i], i, x, y, rot: slope(th) });
      th += dir * (half / speed(th));
    }
  }
  return out;
}

function gumPath(upper: boolean): string {
  const front = upper ? FRONT_UP : FRONT_LOW;
  const s = upper ? -1 : 1;
  const pts: string[] = [];
  const A = 1.5;
  for (let k = 0; k <= 44; k++) {
    const th = -A + (2 * A * k) / 44;
    const x = CX + (RX + 20) * Math.sin(th);
    const y = front + s * (RY + 20) * (1 - Math.cos(th)) + s * 34;
    pts.push(`${k === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function crown(type: ToothType, w: number, h: number): string {
  const x = w / 2;
  const y = h / 2;
  const rt = Math.min(w, h) * 0.24;
  const rb = type === 'incisor' || type === 'canine' ? Math.min(w, h) * 0.14 : rt;
  return [
    `M ${-x + rt} ${-y}`,
    `L ${x - rt} ${-y}`,
    `Q ${x} ${-y} ${x} ${-y + rt}`,
    `L ${x} ${y - rb}`,
    `Q ${x} ${y} ${x - rb} ${y}`,
    `L ${-x + rb} ${y}`,
    `Q ${-x} ${y} ${-x} ${y - rb}`,
    `L ${-x} ${-y + rt}`,
    `Q ${-x} ${-y} ${-x + rt} ${-y}`,
    'Z',
  ].join(' ');
}

function row(nums: number[], upper: boolean, selected: Set<string>, onToggle: (t: string) => void) {
  return (
    <g key={upper ? 'u' : 'l'}>
      <path
        d={gumPath(upper)}
        fill="none"
        stroke="#f4b9c1"
        strokeWidth={30}
        strokeLinecap="round"
        opacity={0.5}
        pointerEvents="none"
      />
      {pack(nums, upper).map((t) => {
        const m = meta(t.i);
        const type = ttype(t.i);
        const sel = selected.has(String(t.num));
        return (
          <g
            key={t.num}
            className={`tc-tooth${sel ? ' sel' : ''}`}
            transform={`translate(${t.x.toFixed(1)},${t.y.toFixed(1)}) rotate(${t.rot.toFixed(1)})`}
            role="button"
            tabIndex={0}
            aria-pressed={sel}
            aria-label={`Tooth ${t.num}`}
            onClick={() => onToggle(String(t.num))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggle(String(t.num));
              }
            }}
          >
            <circle r={Math.max(m.w, m.h) * 0.82} fill="#fff" fillOpacity={0.001} pointerEvents="all" />
            <path
              className="tc-body"
              d={crown(type, m.w, m.h)}
              fill={sel ? '#c69a63' : '#fbfaf6'}
              stroke={sel ? '#a97e4c' : '#ddd6c8'}
              strokeWidth={1.25}
              strokeLinejoin="round"
              filter="url(#tcSh)"
              pointerEvents="none"
            />
            <text
              x={0}
              y={0}
              transform={`rotate(${(-t.rot).toFixed(1)})`}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={13}
              fontWeight={800}
              fontFamily="'JetBrains Mono', monospace"
              fill={sel ? '#ffffff' : '#41506a'}
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              {t.num}
            </text>
          </g>
        );
      })}
    </g>
  );
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL_BOX: Box = { x: 0, y: 0, w: W, h: H };
const MAX_SCALE = 4; // how far in a user can zoom (viewBox shrinks to W/MAX_SCALE)
const DRAG_THRESHOLD = 3; // px of pointer movement before a press counts as a pan, not a click

function clampBox(b: Box): Box {
  const w = Math.min(W, Math.max(W / MAX_SCALE, b.w));
  const h = (w * H) / W;
  const x = Math.min(W - w, Math.max(0, b.x));
  const y = Math.min(H - h, Math.max(0, b.y));
  return { x, y, w, h };
}

export function ToothChart({ selected, onToggle }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState<Box>(FULL_BOX);
  const boxRef = useRef(box);
  useEffect(() => {
    boxRef.current = box;
  }, [box]);

  const dragState = useRef<{ startX: number; startY: number; boxX: number; boxY: number; moved: boolean } | null>(
    null,
  );
  const pinchState = useRef<{ dist: number; box: Box } | null>(null);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const wasDragRef = useRef(false);

  // wheel zoom needs preventDefault(), which React's synthetic (passive) wheel
  // handler can't do — attach a native, non-passive listener instead.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      setBox((prev) => {
        const pt = { x: prev.x + rx * prev.w, y: prev.y + ry * prev.h };
        const next = clampBox({ x: 0, y: 0, w: prev.w / factor, h: prev.h / factor });
        return clampBox({ x: pt.x - rx * next.w, y: pt.y - ry * next.h, w: next.w, h: next.h });
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomFromBox = (base: Box, clientX: number, clientY: number, factor: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    const pt = { x: base.x + rx * base.w, y: base.y + ry * base.h };
    const next = clampBox({ x: 0, y: 0, w: base.w / factor, h: base.h / factor });
    setBox(clampBox({ x: pt.x - rx * next.w, y: pt.y - ry * next.h, w: next.w, h: next.h }));
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      dragState.current = {
        startX: e.clientX,
        startY: e.clientY,
        boxX: boxRef.current.x,
        boxY: boxRef.current.y,
        moved: false,
      };
      pinchState.current = null;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchState.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, box: boxRef.current };
      dragState.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size >= 2 && pinchState.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const factor = dist / pinchState.current.dist;
      zoomFromBox(pinchState.current.box, (a.x + b.x) / 2, (a.y + b.y) / 2, factor);
      return;
    }

    const drag = dragState.current;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD) drag.moved = true;
    const b = boxRef.current;
    const scaleX = b.w / rect.width;
    const scaleY = b.h / rect.height;
    setBox(clampBox({ x: drag.boxX - dx * scaleX, y: drag.boxY - dy * scaleY, w: b.w, h: b.h }));
  };

  const endPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (dragState.current?.moved) wasDragRef.current = true;
    if (pointers.current.size < 2) pinchState.current = null;
    if (pointers.current.size === 0) dragState.current = null;
  };

  // swallow the click a browser fires after a pointer drag, so panning never
  // also toggles whatever tooth happened to be under the cursor
  const onClickCapture = (e: React.MouseEvent<SVGSVGElement>) => {
    if (wasDragRef.current) {
      e.stopPropagation();
      wasDragRef.current = false;
    }
  };

  const zoomed = box.w < W - 0.5;

  return (
    <div ref={wrapRef} className="tc2d-wrap">
      <svg
        ref={svgRef}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="tooth-chart-svg"
        role="group"
        aria-label="Dental chart — select teeth"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onClickCapture={onClickCapture}
        onDoubleClick={() => setBox(FULL_BOX)}
      >
        <defs>
          <filter id="tcSh" x="-45%" y="-45%" width="190%" height="190%">
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.4" floodColor="#8a7a6a" floodOpacity="0.24" />
          </filter>
        </defs>

        <line x1={CX} y1={14} x2={CX} y2={H - 14} stroke="#e6ded0" strokeWidth={1} strokeDasharray="4 6" />
        <line x1={14} y1={MIDY} x2={W - 14} y2={MIDY} stroke="#e6ded0" strokeWidth={1} strokeDasharray="4 6" />

        {(
          [
            { t: 'UPPER', x: 22, y: 26, anchor: 'start' as const },
            { t: 'R', x: 22, y: MIDY - 10, anchor: 'start' as const },
            { t: 'L', x: W - 22, y: MIDY - 10, anchor: 'end' as const },
            { t: 'LOWER', x: 22, y: H - 18, anchor: 'start' as const },
            { t: 'R', x: 22, y: MIDY + 14, anchor: 'start' as const },
            { t: 'L', x: W - 22, y: MIDY + 14, anchor: 'end' as const },
          ] as const
        ).map((l, k) => (
          <text
            key={k}
            x={l.x}
            y={l.y}
            textAnchor={l.anchor}
            fontSize={12}
            fontWeight={800}
            letterSpacing="1.5"
            fill="#c2b7a8"
            fontFamily="'Outfit', sans-serif"
            style={{ pointerEvents: 'none', userSelect: 'none' }}
          >
            {l.t}
          </text>
        ))}

        {row(UPPER, true, selected, onToggle)}
        {row(LOWER, false, selected, onToggle)}
      </svg>

      {zoomed && (
        <button type="button" className="tc2d-reset" onClick={() => setBox(FULL_BOX)}>
          <i className="fa-solid fa-compress" aria-hidden="true" /> Reset zoom
        </button>
      )}
      <span className="tc3d-hint">Scroll to zoom · drag to pan · click a tooth</span>
    </div>
  );
}
