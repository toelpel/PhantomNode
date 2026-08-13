/**
 * Sigil — deterministic generative "sigil" system.
 *
 * Turns a server (or a faction) into a serializable geometry + colour
 * structure that a dumb SVG renderer can draw. This module is PURE: no DOM,
 * no React, no store access. Seed everything through mulberry32(hashString(id))
 * so a given server id always yields the identical sigil across save/load and
 * across every place it is rendered.
 *
 * Coordinate space is a fixed 48×48 box, centre (24,24). The renderer scales
 * it to whatever size it wants via an SVG viewBox — geometry here is always in
 * the 48-unit space.
 */

import { mulberry32, hashString } from './rng';
import type { ServerType, SecurityLevel } from '../types/network';

// ── Geometry space ─────────────────────────────────────────────────────────
export const SIGIL_SIZE = 48;
const CENTER = 24;

export interface Point {
  x: number;
  y: number;
}

export interface Edge {
  /** Index into `vertices`. */
  a: number;
  /** Index into `vertices`. */
  b: number;
}

/**
 * The outer form is locked to server type for at-a-glance legibility. Each
 * form is a serializable descriptor the renderer knows how to draw.
 */
export type OuterFormKind =
  | 'hexagon' // corporate
  | 'concentric-squares' // bank
  | 'triangle-lattice' // government
  | 'circle' // academic
  | 'broken-ring' // darknet
  | 'dotted-mesh' // iot
  | 'diamond' // gateway
  | 'chevron-stack' // isp
  | 'cloud-lobes' // cloud
  | 'pentagon' // exchange
  | 'octagon'; // mesh

export interface OuterForm {
  kind: OuterFormKind;
  /** Ring/polygon points in the 48-space (for polygon-ish forms). */
  points: Point[];
  /** For concentric / nested forms: successive radii. */
  radii?: number[];
  /** Angular gap span in radians for broken-ring darknet. */
  gap?: number;
  /** Dot centres for dotted-mesh iot. */
  dots?: Point[];
}

export interface OverlayMarker {
  kind: 'breached' | 'hardened';
  /** danger red slash, or trace-warm amber dot. */
  color: string;
}

export interface SigilColors {
  /** Main stroke colour (owner/faction hue, saturation scaled by security). */
  stroke: string;
  /** Dimmer fill/interior colour. */
  fill: string;
  /** Accent for interior edges. */
  edge: string;
}

/**
 * Interior motif family. Every family is built geometrically and is symmetric
 * about the centre — the mark has to read as a *designed emblem* at 20px on the
 * NetMap, which a random point cloud never does.
 */
export type InteriorMotif = 'ring' | 'star' | 'cross' | 'nested' | 'bars';

export interface Sigil {
  /** Stable source id the sigil was generated from. */
  id: string;
  size: number;
  outer: OuterForm;
  /** Interior vertices — motif geometry, not a random scatter. */
  vertices: Point[];
  /** Interior edges — the motif's connections. */
  edges: Edge[];
  /** Which motif family the interior was built from. */
  motif: InteriorMotif;
  /** Line-only motifs suppress the per-vertex dots so they stay clean. */
  hideVertexDots: boolean;
  colors: SigilColors;
  overlay: OverlayMarker | null;
  /** Distinguishes a server sigil from a faction emblem. */
  variant: 'server' | 'faction';
}

// ── Type → outer-form mapping ────────────────────────────────────────────────
const TYPE_FORM: Record<ServerType, OuterFormKind> = {
  corporate: 'hexagon',
  bank: 'concentric-squares',
  government: 'triangle-lattice',
  academic: 'circle',
  darknet: 'broken-ring',
  iot: 'dotted-mesh',
  gateway: 'diamond',
  isp: 'chevron-stack',
  cloud: 'cloud-lobes',
  exchange: 'pentagon',
  mesh: 'octagon',
};

export function outerFormForType(type: ServerType): OuterFormKind {
  return TYPE_FORM[type];
}

// ── Owner / faction → hue ─────────────────────────────────────────────────────
// Base hues on the HSL wheel. Concrete colours are computed so the renderer
// stays dumb — no CSS var resolution required.
const HUE = {
  helix: 190, // cyan  (accent #00c8ff family)
  vance: 40, // amber (vance #e0a020 family)
  independent: 152, // green (primary family)
  darknet: 258, // violet
  neutral: 152,
} as const;

export type SigilHueKey = keyof typeof HUE;

/**
 * Resolve which hue family a server belongs to. Faction/owner drives it:
 * HELIX-owned → cyan, VANCE-owned → amber, darknet → violet, everything else
 * (independent corps / banks / gov / academic / isp) → green.
 */
export function hueKeyForServer(owner: string, type: ServerType): SigilHueKey {
  const o = owner.toUpperCase();
  if (o.includes('HELIX')) return 'helix';
  if (o.includes('VANCE')) return 'vance';
  if (type === 'darknet') return 'darknet';
  return 'independent';
}

/**
 * Saturation scales with security (1..5) so mil-grade nodes read as more
 * intense/saturated at a glance. Range ~45%..92%.
 */
export function saturationForSecurity(security: number): number {
  const s = clamp(security, 1, 5);
  return Math.round(45 + ((s - 1) / 4) * 47);
}

function hsl(h: number, s: number, l: number): string {
  return `hsl(${h} ${s}% ${l}%)`;
}

function colorsFor(hueKey: SigilHueKey, security: number): SigilColors {
  const h = HUE[hueKey];
  const sat = saturationForSecurity(security);
  return {
    stroke: hsl(h, sat, 62),
    fill: hsl(h, Math.round(sat * 0.55), 10),
    edge: hsl(h, sat, 46),
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function polygon(sides: number, radius: number, rotation = -Math.PI / 2): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * Math.PI * 2;
    pts.push({
      x: round(CENTER + Math.cos(a) * radius),
      y: round(CENTER + Math.sin(a) * radius),
    });
  }
  return pts;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Outer-form builders ───────────────────────────────────────────────────────
function buildOuterForm(kind: OuterFormKind, rng: () => number): OuterForm {
  const R = 21;
  switch (kind) {
    case 'hexagon':
      return { kind, points: polygon(6, R) };
    case 'pentagon':
      return { kind, points: polygon(5, R) };
    case 'octagon':
      return { kind, points: polygon(8, R) };
    case 'diamond':
      return { kind, points: polygon(4, R) };
    case 'triangle-lattice':
      return { kind, points: polygon(3, R) };
    case 'circle':
      // Circle stored as a dense polygon so the renderer can treat it uniformly,
      // plus radii for a possible ring.
      return { kind, points: polygon(24, R), radii: [R] };
    case 'concentric-squares':
      return {
        kind,
        points: polygon(4, R, Math.PI / 4),
        radii: [R, R * 0.66, R * 0.34],
      };
    case 'broken-ring': {
      // Gapped ring — the gap angle is seeded so each darknet node breaks
      // differently but deterministically.
      const gap = 0.6 + rng() * 0.9;
      return { kind, points: polygon(24, R), radii: [R], gap };
    }
    case 'dotted-mesh': {
      // A scatter of dots on a coarse grid — deterministic mesh.
      const dots: Point[] = [];
      const cols = 4;
      const rows = 4;
      const step = (R * 2) / (cols - 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Drop ~25% of the grid so the mesh looks organic, seeded.
          if (rng() < 0.25) continue;
          dots.push({
            x: round(CENTER - R + c * step),
            y: round(CENTER - R + r * step),
          });
        }
      }
      return { kind, points: polygon(4, R, Math.PI / 4), dots };
    }
    case 'chevron-stack': {
      // Two stacked chevrons — ISP relay feel.
      return { kind, points: polygon(3, R) };
    }
    case 'cloud-lobes': {
      // Three overlapping lobe centres for a cloud silhouette.
      const dots: Point[] = [
        { x: CENTER - 8, y: CENTER + 2 },
        { x: CENTER, y: CENTER - 4 },
        { x: CENTER + 8, y: CENTER + 2 },
      ];
      return { kind, points: polygon(12, R), dots };
    }
    default:
      return { kind: 'circle', points: polygon(24, R), radii: [R] };
  }
}

// ── Interior motif ────────────────────────────────────────────────────────────
const MOTIFS: readonly InteriorMotif[] = [
  'ring',
  'star',
  'cross',
  'nested',
  'bars',
];

/** How many sides a `nested` echo of the outer silhouette should use. */
function sidesForForm(kind: OuterFormKind): number {
  switch (kind) {
    case 'triangle-lattice':
    case 'chevron-stack':
      return 3;
    case 'diamond':
    case 'concentric-squares':
      return 4;
    case 'pentagon':
      return 5;
    case 'octagon':
      return 8;
    default:
      return 6;
  }
}

/** Snap rotation to 1/12 turns so a mark never looks accidentally askew. */
function quantizedRotation(rng: () => number): number {
  return (Math.round(rng() * 12) / 12) * Math.PI * 2;
}

/** Seeded size variation, quantized so it reads as intent, not jitter. */
function quantizedScale(rng: () => number): number {
  return Math.round((0.85 + rng() * 0.3) * 20) / 20;
}

function ringPoints(n: number, r: number, rot: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot - Math.PI / 2 + (i / n) * Math.PI * 2;
    pts.push({
      x: round(CENTER + Math.cos(a) * r),
      y: round(CENTER + Math.sin(a) * r),
    });
  }
  return pts;
}

/**
 * Build the interior mark. The family + rotation + scale come from the id seed
 * (so a server always wears the same emblem), while `security` drives DENSITY
 * within that family — a mil-grade node wears a visibly denser weave than a
 * soft target. Every family is centre-symmetric by construction.
 */
function buildInterior(
  formKind: OuterFormKind,
  security: number,
  rng: () => number,
): {
  vertices: Point[];
  edges: Edge[];
  motif: InteriorMotif;
  hideVertexDots: boolean;
} {
  const s = clamp(security, 1, 5);
  // Draw the seeded traits BEFORE any security branch so the same id keeps the
  // same emblem family as a server hardens.
  const motif = MOTIFS[Math.floor(rng() * MOTIFS.length)]!;
  const rot = quantizedRotation(rng);
  const k = quantizedScale(rng);

  const vertices: Point[] = [];
  const edges: Edge[] = [];
  let hideVertexDots = false;

  switch (motif) {
    case 'ring': {
      // Closed ring of nodes around a hub — density = security.
      const n = clamp(s + 2, 3, 7);
      vertices.push(...ringPoints(n, 10.5 * k, rot));
      for (let i = 0; i < n; i++) edges.push({ a: i, b: (i + 1) % n });
      vertices.push({ x: CENTER, y: CENTER });
      break;
    }
    case 'star': {
      // Chorded star — the chord skip widens at high security, so the weave
      // visibly tightens.
      const n = clamp(s + 4, 5, 7);
      const skip = s >= 4 ? 3 : 2;
      vertices.push(...ringPoints(n, 12 * k, rot));
      for (let i = 0; i < n; i++) edges.push({ a: i, b: (i + skip) % n });
      break;
    }
    case 'cross': {
      const arms = s >= 3 ? 8 : 4;
      vertices.push(...ringPoints(arms, 12 * k, rot));
      for (let i = 0; i < arms / 2; i++) edges.push({ a: i, b: i + arms / 2 });
      vertices.push({ x: CENTER, y: CENTER });
      break;
    }
    case 'nested': {
      // The mark echoes its own outer silhouette, one ring per two sec steps.
      const sides = sidesForForm(formKind);
      const rings = clamp(Math.ceil(s / 2), 1, 3);
      const radii = [12.5, 8, 4];
      for (let r = 0; r < rings; r++) {
        const base = vertices.length;
        // Alternate half-step rotation so the rings interlock.
        vertices.push(
          ...ringPoints(sides, radii[r]! * k, rot + (r % 2) * (Math.PI / sides)),
        );
        for (let i = 0; i < sides; i++) {
          edges.push({ a: base + i, b: base + ((i + 1) % sides) });
        }
      }
      hideVertexDots = true;
      break;
    }
    case 'bars': {
      // Stacked data bars, symmetric about the centre line.
      const rows = clamp(s, 2, 5);
      const widths = [12, 7, 10.5, 5, 9];
      const span = (rows - 1) * 5.5;
      for (let i = 0; i < rows; i++) {
        const y = round(CENTER - span / 2 + i * 5.5);
        const w = widths[i % widths.length]! * k;
        const base = vertices.length;
        vertices.push(
          { x: round(CENTER - w), y },
          { x: round(CENTER + w), y },
        );
        edges.push({ a: base, b: base + 1 });
      }
      hideVertexDots = true;
      break;
    }
  }

  return { vertices, edges, motif, hideVertexDots };
}

// ── Public API ─────────────────────────────────────────────────────────────────
export interface SigilServerInput {
  id: string;
  type: ServerType;
  securityLevel: SecurityLevel | number;
  owner: string;
  /** State overlay flags. */
  breached?: boolean;
  hardened?: boolean;
}

/**
 * Generate a server sigil. Deterministic in `id` — same id always yields the
 * identical structure. Colour comes from owner/faction; saturation from
 * security; overlay from breached/hardened flags.
 */
export function generateSigil(input: SigilServerInput): Sigil {
  const rng = mulberry32(hashString(input.id));
  const formKind = outerFormForType(input.type);
  const outer = buildOuterForm(formKind, rng);
  const { vertices, edges, motif, hideVertexDots } = buildInterior(
    formKind,
    input.securityLevel,
    rng,
  );
  const hueKey = hueKeyForServer(input.owner, input.type);
  const colors = colorsFor(hueKey, input.securityLevel);

  let overlay: OverlayMarker | null = null;
  if (input.breached) {
    overlay = { kind: 'breached', color: '#ff3355' };
  } else if (input.hardened) {
    overlay = { kind: 'hardened', color: 'rgb(var(--color-warn))' };
  }

  return {
    id: input.id,
    size: SIGIL_SIZE,
    outer,
    vertices,
    edges,
    motif,
    hideVertexDots,
    colors,
    overlay,
    variant: 'server',
  };
}

// ── Destabilization (Slice 10 — GHOST_7) ──────────────────────────────────────
/**
 * GHOST_7 is not a drawn avatar — it is a *destabilized* server sigil. This
 * pure helper displaces every interior vertex (and the outer polygon points)
 * by an amount driven by `time` and `hostility`, so a rAF loop can feed it a
 * changing `time` to make the form jitter and a rising `hostility` to make it
 * come apart.
 *
 * PURE + deterministic: identical `(sigil, time, hostility)` inputs always yield
 * identical output. No DOM, no React, no Math.random. The per-vertex seed mixes
 * the vertex index, a quantized `time`, and a hash of the sigil id so different
 * points drift independently but reproducibly.
 *
 * Displacement magnitude scales monotonically with `hostility` (0..100): at
 * hostility 0 nothing moves; higher hostility = larger max displacement.
 */
export function destabilizeSigil(
  sigil: Sigil,
  time: number,
  hostility: number,
): Sigil {
  const h = clamp(hostility, 0, 100) / 100;
  // Max displacement (in the 48-unit space) grows linearly with hostility.
  const amp = h * 9;
  if (amp === 0) {
    // Nothing to displace — return a structurally-equal clone so callers can
    // treat the result uniformly without mutating the source.
    return {
      ...sigil,
      vertices: sigil.vertices.map((v) => ({ ...v })),
      outer: { ...sigil.outer, points: sigil.outer.points.map((p) => ({ ...p })) },
    };
  }

  // Quantize time so consecutive frames differ but the function stays a stable,
  // reproducible function of its inputs (no reliance on float identity).
  const t = Math.floor(time);
  const idHash = hashString(sigil.id);

  const jitter = (index: number, axis: number): number => {
    // Fresh deterministic stream per (vertex, axis, time-frame).
    const seed =
      (idHash ^ (index * 2654435761) ^ (axis * 40503) ^ (t * 2246822519)) >>> 0;
    const r = mulberry32(seed)();
    return (r - 0.5) * 2 * amp; // ∈ [-amp, +amp]
  };

  const vertices = sigil.vertices.map((v, i) => ({
    x: round(v.x + jitter(i, 0)),
    y: round(v.y + jitter(i, 1)),
  }));

  // Displace the outer form points too (offset the index space so they don't
  // share streams with the interior vertices), scaled down so the silhouette
  // wobbles but doesn't fully disintegrate.
  const outerPoints = sigil.outer.points.map((p, i) => ({
    x: round(p.x + jitter(i + 1000, 0) * 0.6),
    y: round(p.y + jitter(i + 1000, 1) * 0.6),
  }));

  return {
    ...sigil,
    vertices,
    outer: { ...sigil.outer, points: outerPoints },
  };
}

// ── Faction emblems (Slice 7) ─────────────────────────────────────────────────
export type FactionEmblemKey = 'helix' | 'vance';

/**
 * HELIX = recursive nested-hexagon lattice in cyan.
 * VANCE = radial spike-burst with rng-jittered spoke lengths in amber.
 *
 * Same module, different params, still deterministic. The emblem seeds off a
 * stable per-faction string so it renders identically everywhere.
 */
export function generateFactionEmblem(faction: FactionEmblemKey): Sigil {
  const seedId = `faction:${faction}`;
  const rng = mulberry32(hashString(seedId));

  if (faction === 'helix') {
    // Recursive nested hexagons — three rings, each seeded a small rotation.
    const radii = [21, 14, 7];
    const rot = -Math.PI / 2 + (rng() - 0.5) * 0.3;
    const outer: OuterForm = {
      kind: 'hexagon',
      points: polygon(6, radii[0]!, rot),
      radii,
    };
    // Interior vertices are the inner hexagon corners so the lattice reads.
    const vertices = polygon(6, radii[1]!, rot);
    const edges: Edge[] = [];
    for (let i = 0; i < 6; i++) {
      edges.push({ a: i, b: (i + 2) % 6 }); // skip-one lattice chords
    }
    return {
      id: seedId,
      size: SIGIL_SIZE,
      outer,
      vertices,
      edges,
      motif: 'nested',
      hideVertexDots: false,
      colors: colorsFor('helix', 5),
      overlay: null,
      variant: 'faction',
    };
  }

  // VANCE — radial spike-burst, rng-jittered lengths.
  const spikes = 10;
  const vertices: Point[] = [];
  for (let i = 0; i < spikes; i++) {
    const a = -Math.PI / 2 + (i / spikes) * Math.PI * 2;
    const len = 10 + rng() * 12; // jittered spoke length, deterministic
    vertices.push({
      x: round(CENTER + Math.cos(a) * len),
      y: round(CENTER + Math.sin(a) * len),
    });
  }
  // Spokes from centre to each spike tip. Represent centre as vertex-to-itself
  // pattern is avoided: outer holds a small hub circle; edges connect
  // consecutive tips into a jagged burst ring.
  const edges: Edge[] = [];
  for (let i = 0; i < spikes; i++) {
    edges.push({ a: i, b: (i + 1) % spikes });
  }
  const outer: OuterForm = {
    kind: 'broken-ring',
    points: polygon(spikes, 21),
    radii: [4], // hub
  };
  return {
    id: seedId,
    size: SIGIL_SIZE,
    outer,
    vertices,
    edges,
    motif: 'star',
    hideVertexDots: false,
    colors: colorsFor('vance', 5),
    overlay: null,
    variant: 'faction',
  };
}
