/**
 * Sigil — thin presentational SVG renderer. NO generation logic here; it just
 * draws a Sigil structure produced by engine/Sigil.ts at an arbitrary size.
 */
import { useMemo } from 'react';
import { motion, type Variants } from 'framer-motion';
import { reducedMotion } from '../../store/settings';
import {
  generateSigil,
  generateFactionEmblem,
  SIGIL_SIZE,
  type Sigil as SigilData,
  type OuterForm,
  type SigilServerInput,
  type FactionEmblemKey,
} from '../../engine/Sigil';

interface SigilProps {
  sigil: SigilData;
  size?: number;
  /** Extra opacity for masked/ghost rendering (renderer only, no reveal). */
  opacity?: number;
  className?: string;
  /** Optional glow filter id already defined in the parent <svg> <defs>. */
  glowFilterId?: string;
  /**
   * When true, the sigil's strokes draw themselves in via a framer-motion
   * `pathLength` 0→1 sweep, staggered per element (~0.6s total). Respects
   * `prefers-reduced-motion` by rendering static. Default false — every
   * existing static call site is unaffected.
   */
  draw?: boolean;
}

// Shared draw-on variants. Parent staggers children; each stroke sweeps its
// pathLength 0→1. Motion designers' bezier for a crisp terminal reveal.
const DRAW_CONTAINER: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
};
const DRAW_STROKE: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  visible: {
    pathLength: 1,
    opacity: 1,
    transition: { duration: 0.6, ease: [0.2, 0, 0, 1] },
  },
};

function ptsAttr(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function OuterShape({
  outer,
  stroke,
  fill,
  filterId,
  draw,
}: {
  outer: OuterForm;
  stroke: string;
  fill: string;
  filterId?: string;
  draw?: boolean;
}) {
  const filter = filterId ? `url(#${filterId})` : undefined;
  const C = SIGIL_SIZE / 2;
  // When drawing, strokes are motion elements bound to DRAW_STROKE variants;
  // otherwise they are plain SVG elements (identical static output as before).
  const V = draw ? DRAW_STROKE : undefined;

  switch (outer.kind) {
    case 'circle': {
      const r = outer.radii?.[0] ?? 21;
      const Circle = draw ? motion.circle : 'circle';
      return (
        <Circle
          cx={C}
          cy={C}
          r={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.4}
          filter={filter}
          variants={V}
        />
      );
    }
    case 'concentric-squares': {
      const radii = outer.radii ?? [21];
      const Poly = draw ? motion.polygon : 'polygon';
      return (
        <g filter={filter}>
          {radii.map((r, i) => (
            <Poly
              key={i}
              points={ptsAttr([
                { x: C - r, y: C - r },
                { x: C + r, y: C - r },
                { x: C + r, y: C + r },
                { x: C - r, y: C + r },
              ])}
              fill={i === 0 ? fill : 'none'}
              stroke={stroke}
              strokeWidth={1.4 - i * 0.3}
              opacity={1 - i * 0.18}
              variants={V}
            />
          ))}
        </g>
      );
    }
    case 'broken-ring': {
      const r = outer.radii?.[0] ?? 21;
      const gap = outer.gap ?? 0.9;
      // Draw the ring as an arc that stops short of a full circle to leave a gap.
      const start = -Math.PI / 2 + gap / 2;
      const end = start + (Math.PI * 2 - gap);
      const x1 = C + Math.cos(start) * r;
      const y1 = C + Math.sin(start) * r;
      const x2 = C + Math.cos(end) * r;
      const y2 = C + Math.sin(end) * r;
      const large = Math.PI * 2 - gap > Math.PI ? 1 : 0;
      const Path = draw ? motion.path : 'path';
      return (
        <g filter={filter}>
          <Path
            d={`M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`}
            fill="none"
            stroke={stroke}
            strokeWidth={1.4}
            variants={V}
          />
        </g>
      );
    }
    case 'dotted-mesh': {
      const dots = outer.dots ?? [];
      const Circle = draw ? motion.circle : 'circle';
      return (
        <g filter={filter}>
          {dots.map((d, i) => (
            <Circle key={i} cx={d.x} cy={d.y} r={1.4} fill={stroke} variants={V} />
          ))}
        </g>
      );
    }
    case 'cloud-lobes': {
      const dots = outer.dots ?? [];
      const Circle = draw ? motion.circle : 'circle';
      return (
        <g filter={filter}>
          {dots.map((d, i) => (
            <Circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={7}
              fill={fill}
              stroke={stroke}
              strokeWidth={1.2}
              variants={V}
            />
          ))}
        </g>
      );
    }
    case 'triangle-lattice': {
      // Triangle + its point-reflection = a lattice star. Without the second
      // triangle a government node was indistinguishable from an ISP chevron.
      const Poly = draw ? motion.polygon : 'polygon';
      const mirrored = outer.points.map((p) => ({
        x: round2(SIGIL_SIZE - p.x),
        y: round2(SIGIL_SIZE - p.y),
      }));
      return (
        <g filter={filter}>
          <Poly
            points={ptsAttr(outer.points)}
            fill={fill}
            stroke={stroke}
            strokeWidth={1.6}
            variants={V}
          />
          <Poly
            points={ptsAttr(mirrored)}
            fill="none"
            stroke={stroke}
            strokeWidth={1.3}
            opacity={0.8}
            variants={V}
          />
        </g>
      );
    }
    case 'chevron-stack': {
      // Two stacked chevrons — a relay pushing traffic along. Drawn as open
      // polylines, not the polygon fallback that made it read as a triangle.
      const Path = draw ? motion.path : 'path';
      const w = 14;
      const rows = [C - 7, C + 4];
      return (
        <g filter={filter}>
          {rows.map((y, i) => (
            <Path
              key={i}
              d={`M ${C - w} ${y} L ${C} ${y + 9} L ${C + w} ${y}`}
              fill="none"
              stroke={stroke}
              strokeWidth={1.8}
              opacity={i === 0 ? 1 : 0.75}
              variants={V}
            />
          ))}
        </g>
      );
    }
    default: {
      // Polygon-ish forms: hexagon, pentagon, octagon, diamond.
      const Poly = draw ? motion.polygon : 'polygon';
      return (
        <Poly
          points={ptsAttr(outer.points)}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.6}
          filter={filter}
          variants={V}
        />
      );
    }
  }
}

export function Sigil({
  sigil,
  size = 48,
  opacity = 1,
  className,
  glowFilterId,
  draw = false,
}: SigilProps) {
  const C = SIGIL_SIZE / 2;
  const { outer, vertices, edges, colors, overlay, hideVertexDots } = sigil;

  // Reduced-motion (or draw off) → render static, exactly as before.
  const animate = draw && !reducedMotion();

  const Svg = animate ? motion.svg : 'svg';
  const Line = animate ? motion.line : 'line';
  const VertexCircle = animate ? motion.circle : 'circle';
  const V = animate ? DRAW_STROKE : undefined;
  const motionProps = animate
    ? ({
        variants: DRAW_CONTAINER,
        initial: 'hidden' as const,
        animate: 'visible' as const,
      } as const)
    : {};

  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${SIGIL_SIZE} ${SIGIL_SIZE}`}
      className={className}
      style={{ opacity, display: 'block', overflow: 'visible' }}
      aria-hidden
      {...motionProps}
    >
      <OuterShape
        outer={outer}
        stroke={colors.stroke}
        fill={colors.fill}
        filterId={glowFilterId}
        draw={animate}
      />

      {/* Interior edges — the "cage". Single-vertex self-loop draws a spoke. */}
      {edges.map((e, i) => {
        const a = vertices[e.a];
        const b = vertices[e.b];
        if (!a) return null;
        if (e.a === e.b) {
          return (
            <Line
              key={i}
              x1={C}
              y1={C}
              x2={a.x}
              y2={a.y}
              stroke={colors.edge}
              strokeWidth={1.7}
              opacity={0.95}
              variants={V}
            />
          );
        }
        if (!b) return null;
        return (
          <Line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={colors.edge}
            strokeWidth={1.7}
            opacity={0.95}
            variants={V}
          />
        );
      })}

      {/* Interior vertices. Line-only motifs (nested rings, stacked bars)
          suppress them — dots on every corner turned the mark into noise. */}
      {!hideVertexDots &&
        vertices.map((v, i) => (
          <VertexCircle
            key={i}
            cx={v.x}
            cy={v.y}
            r={1.9}
            fill={colors.stroke}
            variants={V}
          />
        ))}

      {/* State overlay. */}
      {overlay?.kind === 'breached' && (
        <line
          x1={9}
          y1={39}
          x2={39}
          y2={9}
          stroke={overlay.color}
          strokeWidth={2}
          opacity={0.95}
        />
      )}
      {overlay?.kind === 'hardened' && (
        <circle cx={SIGIL_SIZE - 7} cy={7} r={3.2} fill={overlay.color} />
      )}
    </Svg>
  );
}

// ── Convenience wrappers that generate + render in one shot ──────────────────
// (Generation still lives in the engine; these just call it.)

export function ServerSigil({
  input,
  size,
  opacity,
  className,
  glowFilterId,
  draw,
}: {
  input: SigilServerInput;
  size?: number;
  opacity?: number;
  className?: string;
  glowFilterId?: string;
  draw?: boolean;
}) {
  // Generation is a cheap deterministic pure call — no memo needed.
  return (
    <Sigil
      sigil={generateSigil(input)}
      size={size}
      opacity={opacity}
      className={className}
      glowFilterId={glowFilterId}
      draw={draw}
    />
  );
}

export function FactionEmblem({
  faction,
  size,
  className,
  glowFilterId,
}: {
  faction: FactionEmblemKey;
  size?: number;
  className?: string;
  glowFilterId?: string;
}) {
  const sigil = useMemo(() => generateFactionEmblem(faction), [faction]);
  return (
    <Sigil
      sigil={sigil}
      size={size}
      className={className}
      glowFilterId={glowFilterId}
    />
  );
}
