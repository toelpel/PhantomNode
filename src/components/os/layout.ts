/**
 * Desktop layout geometry — the single source of truth for "where things go".
 *
 * Before this module, three places invented their own numbers: `App.tsx` hard
 * coded the boot cockpit at 1600×900 coordinates, `TraceHUD` parked itself at
 * `vw - 216`, and `Window` clamped drags against its own constants. On a 1080p
 * screen the HUD and the contracts window overlapped by ~200px on every single
 * boot, and on anything larger the cockpit just left a growing black margin.
 *
 * Everything here works in CSS pixels — i.e. the coordinate space *after* the
 * `zoom` from `useScreenZoom` is divided out. Callers pass the zoom in.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** News ticker (22) + the OS identity line under it. */
export const TOP_RESERVED = 30;
/** Taskbar height. */
export const BOTTOM_RESERVED = 36;
/** Gutter between cockpit windows and against the screen edges. */
export const GUTTER = 10;

/**
 * TraceHUD footprint — reserved so no window is ever placed underneath it.
 * HEIGHT is the *measured* rendered height of the instrument (header rail +
 * two meters + the hops/heat footer), not an estimate: under-reserving is what
 * made the HUD clip the contracts window's title bar on every boot.
 */
export const HUD_WIDTH = 208;
export const HUD_HEIGHT = 94;
/** Height of the idle (collapsed) HUD — the header rail plus its border. */
export const HUD_COLLAPSED_HEIGHT = 20;
export const HUD_MARGIN = 12;

// ── DOM edge ────────────────────────────────────────────────────────────────
// Everything below this pair is pure arithmetic taking a viewport in CSS
// pixels. Only these two functions touch the DOM, which is what lets the whole
// module be unit-tested in the node environment without jsdom.

export function readZoom(): number {
  if (typeof document === 'undefined') return 1;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1');
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/** The live viewport in CSS pixels (i.e. with `zoom` already divided out). */
export function readViewport(zoom = readZoom()): { vw: number; vh: number } {
  if (typeof window === 'undefined') return { vw: 1600, vh: 900 };
  return { vw: window.innerWidth / zoom, vh: window.innerHeight / zoom };
}

// ── Pure geometry ───────────────────────────────────────────────────────────

/** The usable desktop rectangle for a given viewport, in CSS pixels. */
export function desktopRectFor(vw: number, vh: number): Rect {
  return {
    x: 0,
    y: TOP_RESERVED,
    width: vw,
    height: Math.max(200, vh - TOP_RESERVED - BOTTOM_RESERVED),
  };
}

/** Default TraceHUD position for a given viewport — top-right, in the strip. */
export function hudDefaultPosFor(vw: number, vh: number): { x: number; y: number } {
  const d = desktopRectFor(vw, vh);
  return {
    x: Math.max(0, d.width - HUD_WIDTH - HUD_MARGIN),
    y: d.y + 2,
  };
}

/** The rectangle the TraceHUD occupies — what the cockpit must stay clear of. */
export function hudRectFor(vw: number, vh: number): Rect {
  const p = hudDefaultPosFor(vw, vh);
  return { x: p.x, y: p.y, width: HUD_WIDTH, height: HUD_HEIGHT };
}

/**
 * The desktop rectangle MINUS the TraceHUD strip — what a window may occupy
 * when the shell places it, as opposed to where the player may drag it.
 *
 * `desktopRect` reserved nothing, so maximising or snapping a window ran it
 * straight under the HUD: measurably, the window's own close button ended up
 * beneath the HUD's header and became unclickable. The boot cockpit dodged this
 * with its own ad-hoc offset; every other placement did not.
 *
 * The HUD sits top-right, so the cheapest honest answer is to push the whole
 * content area down past it — a full-width window then starts below the strip
 * and a left-half window loses a little height it does not need. Splitting the
 * rect horizontally instead would make `max` an L-shape, which no window can be.
 */
export function contentRectFor(vw: number, vh: number): Rect {
  const d = desktopRectFor(vw, vh);
  const hud = hudRectFor(vw, vh);
  const top = hud.y + hud.height + GUTTER;
  return {
    x: d.x,
    y: top,
    width: d.width,
    height: Math.max(200, d.y + d.height - top),
  };
}

/** The placement area for the live viewport (see `contentRectFor`). */
export function contentRect(zoom = readZoom()): Rect {
  const { vw, vh } = readViewport(zoom);
  return contentRectFor(vw, vh);
}

// ── Live-viewport convenience wrappers ──────────────────────────────────────

/** The usable desktop rectangle, in CSS pixels. */
export function desktopRect(zoom = readZoom()): Rect {
  const { vw, vh } = readViewport(zoom);
  return desktopRectFor(vw, vh);
}

/** Default TraceHUD position — top-right, inside the reserved strip. */
export function hudDefaultPos(zoom = readZoom()): { x: number; y: number } {
  const { vw, vh } = readViewport(zoom);
  return hudDefaultPosFor(vw, vh);
}

/**
 * The boot cockpit: NetMap on the left as the primary surface, contracts and
 * mail stacked in a right rail. The right rail starts *below* the TraceHUD so
 * the two can never collide, and every dimension is derived from the viewport
 * so the layout fills a 4K screen as completely as it fills the 1600×900
 * reference.
 */
export function cockpitLayoutFor(
  vw: number,
  vh: number,
): {
  netmap: Rect;
  missions: Rect;
  mail: Rect;
} {
  const d = desktopRectFor(vw, vh);
  const left = d.x + GUTTER;
  const top = d.y + GUTTER;
  const usableW = d.width - GUTTER * 2;
  const usableH = d.height - GUTTER * 2;

  // Right rail: roughly a third, floored so contracts stay readable and capped
  // so an ultrawide doesn't hand it half the screen.
  const railW = Math.round(Math.max(360, Math.min(560, usableW * 0.32)));
  const mapW = usableW - railW - GUTTER;

  // The rail clears the HUD strip; the map does not need to.
  const railTop = top + HUD_HEIGHT - GUTTER + HUD_MARGIN;
  const railH = d.y + d.height - GUTTER - railTop;
  // Contracts is the app the player reads most, so it gets the larger share.
  const missionsH = Math.round(railH * 0.62) - Math.round(GUTTER / 2);

  return {
    netmap: { x: left, y: top, width: mapW, height: usableH },
    missions: {
      x: left + mapW + GUTTER,
      y: railTop,
      width: railW,
      height: missionsH,
    },
    mail: {
      x: left + mapW + GUTTER,
      y: railTop + missionsH + GUTTER,
      width: railW,
      height: railH - missionsH - GUTTER,
    },
  };
}

/** The boot cockpit for the live viewport. */
export function cockpitLayout(zoom = readZoom()): {
  netmap: Rect;
  missions: Rect;
  mail: Rect;
} {
  const { vw, vh } = readViewport(zoom);
  return cockpitLayoutFor(vw, vh);
}

/** Do two rectangles overlap at all? Used by the layout tests. */
export function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

// ── Snap zones ──────────────────────────────────────────────────────────────
// Lives here rather than in `Window` because it is screen geometry, and this
// module owns screen geometry (see CLAUDE.md §8a.16).

/** How close to an edge the pointer must get before a snap zone arms. */
export const SNAP_MARGIN = 26;

export type SnapZone = 'left' | 'right' | 'max' | 'tl' | 'tr' | 'bl' | 'br' | null;

/**
 * Which snap zone (if any) the pointer is in. Corners win over edges, because a
 * pointer in a corner is inside two edge bands at once.
 */
export function zoneFor(px: number, py: number, d: Rect): SnapZone {
  const nearL = px <= d.x + SNAP_MARGIN;
  const nearR = px >= d.x + d.width - SNAP_MARGIN;
  const nearT = py <= d.y + SNAP_MARGIN;
  const nearB = py >= d.y + d.height - SNAP_MARGIN;
  if (nearT && nearL) return 'tl';
  if (nearT && nearR) return 'tr';
  if (nearB && nearL) return 'bl';
  if (nearB && nearR) return 'br';
  if (nearT) return 'max';
  if (nearL) return 'left';
  if (nearR) return 'right';
  return null;
}

/**
 * The geometry a zone resolves to. Halves and quarters are complementary by
 * construction — the second half takes `width - hw`, not `hw` — so a tiled pair
 * always covers the desktop exactly, with no seam and no overlap on odd widths.
 */
export function rectForZone(zone: Exclude<SnapZone, null>, d: Rect): Rect {
  const hw = Math.floor(d.width / 2);
  const hh = Math.floor(d.height / 2);
  switch (zone) {
    case 'max':
      return { ...d };
    case 'left':
      return { x: d.x, y: d.y, width: hw, height: d.height };
    case 'right':
      return { x: d.x + hw, y: d.y, width: d.width - hw, height: d.height };
    case 'tl':
      return { x: d.x, y: d.y, width: hw, height: hh };
    case 'tr':
      return { x: d.x + hw, y: d.y, width: d.width - hw, height: hh };
    case 'bl':
      return { x: d.x, y: d.y + hh, width: hw, height: d.height - hh };
    case 'br':
      return {
        x: d.x + hw,
        y: d.y + hh,
        width: d.width - hw,
        height: d.height - hh,
      };
  }
}
