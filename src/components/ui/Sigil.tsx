/**
 * Sigil — thin presentational SVG renderer. NO generation logic here; it just
 * draws a Sigil structure produced by engine/Sigil.ts at an arbitrary size.
 */
import { useMemo } from 'react';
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
}

function ptsAttr(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

function OuterShape({
  outer,
  stroke,
  fill,
  filterId,
}: {
  outer: OuterForm;
  stroke: string;
  fill: string;
  filterId?: string;
}) {
  const filter = filterId ? `url(#${filterId})` : undefined;
  const C = SIGIL_SIZE / 2;

  switch (outer.kind) {
    case 'circle': {
      const r = outer.radii?.[0] ?? 21;
      return (
        <circle
          cx={C}
          cy={C}
          r={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.4}
          filter={filter}
        />
      );
    }
    case 'concentric-squares': {
      const radii = outer.radii ?? [21];
      return (
        <g filter={filter}>
          {radii.map((r, i) => (
            <polygon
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
      return (
        <g filter={filter}>
          <path
            d={`M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`}
            fill="none"
            stroke={stroke}
            strokeWidth={1.4}
          />
        </g>
      );
    }
    case 'dotted-mesh': {
      const dots = outer.dots ?? [];
      return (
        <g filter={filter}>
          {dots.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={1.4} fill={stroke} />
          ))}
        </g>
      );
    }
    case 'cloud-lobes': {
      const dots = outer.dots ?? [];
      return (
        <g filter={filter}>
          {dots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={7}
              fill={fill}
              stroke={stroke}
              strokeWidth={1.2}
            />
          ))}
        </g>
      );
    }
    default: {
      // Polygon-ish forms: hexagon, pentagon, octagon, diamond,
      // triangle-lattice, chevron-stack.
      return (
        <polygon
          points={ptsAttr(outer.points)}
          fill={fill}
          stroke={stroke}
          strokeWidth={1.4}
          filter={filter}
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
}: SigilProps) {
  const C = SIGIL_SIZE / 2;
  const { outer, vertices, edges, colors, overlay } = sigil;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${SIGIL_SIZE} ${SIGIL_SIZE}`}
      className={className}
      style={{ opacity, display: 'block', overflow: 'visible' }}
      aria-hidden
    >
      <OuterShape
        outer={outer}
        stroke={colors.stroke}
        fill={colors.fill}
        filterId={glowFilterId}
      />

      {/* Interior edges — the "cage". Single-vertex self-loop draws a spoke. */}
      {edges.map((e, i) => {
        const a = vertices[e.a];
        const b = vertices[e.b];
        if (!a) return null;
        if (e.a === e.b) {
          return (
            <line
              key={i}
              x1={C}
              y1={C}
              x2={a.x}
              y2={a.y}
              stroke={colors.edge}
              strokeWidth={0.9}
              opacity={0.85}
            />
          );
        }
        if (!b) return null;
        return (
          <line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={colors.edge}
            strokeWidth={0.9}
            opacity={0.85}
          />
        );
      })}

      {/* Interior vertices. */}
      {vertices.map((v, i) => (
        <circle key={i} cx={v.x} cy={v.y} r={1.5} fill={colors.stroke} />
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
    </svg>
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
}: {
  input: SigilServerInput;
  size?: number;
  opacity?: number;
  className?: string;
  glowFilterId?: string;
}) {
  // Generation is a cheap deterministic pure call — no memo needed.
  return (
    <Sigil
      sigil={generateSigil(input)}
      size={size}
      opacity={opacity}
      className={className}
      glowFilterId={glowFilterId}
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
