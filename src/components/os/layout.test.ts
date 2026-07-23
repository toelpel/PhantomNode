import { describe, expect, it } from 'vitest';
import {
  BOTTOM_RESERVED,
  HUD_HEIGHT,
  HUD_WIDTH,
  SNAP_MARGIN,
  TOP_RESERVED,
  cockpitLayoutFor,
  contentRectFor,
  desktopRectFor,
  hudDefaultPosFor,
  hudRectFor,
  overlaps,
  rectForZone,
  zoneFor,
  type Rect,
  type SnapZone,
} from './layout';

/**
 * Desktop layout geometry.
 *
 * This module exists because three places used to invent their own viewport
 * maths, and the result was a TraceHUD that overlapped the contracts window by
 * ~200px on every single boot (CLAUDE.md §8a.16, Phase 5.12). These tests pin
 * that invariant so it cannot come back silently — in particular the
 * hand-measured `HUD_HEIGHT`, which is the one number here that a change to the
 * TraceHUD's own markup could invalidate.
 *
 * Everything under test is pure viewport-in / rects-out arithmetic, so it runs
 * in the default node environment with no jsdom.
 */

/** Real viewports the game is actually played at, in CSS pixels after zoom. */
const VIEWPORTS: Array<[label: string, vw: number, vh: number]> = [
  ['design reference 1600×900', 1600, 900],
  ['1080p @ zoom 1.2', 1600, 900],
  ['1440p @ zoom 1.6', 1600, 900],
  ['4K @ zoom 2.4', 1600, 900],
  ['ultrawide 2560×1080 @ zoom 1.2', 2133, 900],
  ['unzoomed 1366×768 laptop', 1366, 768],
  ['tall/narrow window', 1100, 1300],
  ['short window (browser chrome eats height)', 1600, 620],
  ['very short window', 1280, 380],
];

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;

describe('desktopRectFor', () => {
  it('reserves the ticker strip above and the taskbar below', () => {
    const d = desktopRectFor(1600, 900);
    expect(d.y).toBe(TOP_RESERVED);
    expect(d.width).toBe(1600);
    expect(d.height).toBe(900 - TOP_RESERVED - BOTTOM_RESERVED);
  });

  it('never collapses to a negative height on a very short viewport', () => {
    // A hard floor matters: a negative height would make every derived rect
    // (cockpit, snap zones) nonsensical rather than merely cramped.
    const d = desktopRectFor(1280, 100);
    expect(d.height).toBeGreaterThan(0);
  });
});

describe('hudDefaultPosFor', () => {
  it('parks the HUD fully on screen at the top right', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const d = desktopRectFor(vw, vh);
      const hud = hudRectFor(vw, vh);
      expect(hud.x, label).toBeGreaterThanOrEqual(0);
      expect(right(hud), label).toBeLessThanOrEqual(d.width);
      expect(hud.y, label).toBeGreaterThanOrEqual(d.y);
    }
  });

  it('clamps to x=0 rather than going negative on a viewport narrower than the HUD', () => {
    const pos = hudDefaultPosFor(HUD_WIDTH - 40, 900);
    expect(pos.x).toBe(0);
  });
});

describe('cockpitLayoutFor', () => {
  it('never places a window under the TraceHUD — the Phase 5.12 regression', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const hud = hudRectFor(vw, vh);
      const cockpit = cockpitLayoutFor(vw, vh);
      for (const [name, rect] of Object.entries(cockpit)) {
        expect(overlaps(rect, hud), `${label} · ${name} overlaps the HUD`).toBe(
          false,
        );
      }
    }
  });

  it('keeps the right rail clear of the HUD by the full reserved height', () => {
    // Guards the specific mistake made mid-implementation: HUD_HEIGHT was set
    // to 72 against a real rendered 94, so the rail still clipped the HUD.
    const { missions } = cockpitLayoutFor(1600, 900);
    const hud = hudRectFor(1600, 900);
    expect(missions.y).toBeGreaterThanOrEqual(hud.y + HUD_HEIGHT);
  });

  it('keeps every window inside the desktop rect at every viewport', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const d = desktopRectFor(vw, vh);
      const cockpit = cockpitLayoutFor(vw, vh);
      for (const [name, r] of Object.entries(cockpit)) {
        const where = `${label} · ${name}`;
        expect(r.x, where).toBeGreaterThanOrEqual(d.x);
        expect(r.y, where).toBeGreaterThanOrEqual(d.y);
        expect(right(r), where).toBeLessThanOrEqual(right(d) + 0.01);
        expect(bottom(r), where).toBeLessThanOrEqual(bottom(d) + 0.01);
        expect(r.width, where).toBeGreaterThan(0);
        expect(r.height, where).toBeGreaterThan(0);
      }
    }
  });

  it('stacks contracts above mail without overlapping it', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const { missions, mail } = cockpitLayoutFor(vw, vh);
      expect(overlaps(missions, mail), label).toBe(false);
      expect(bottom(missions), label).toBeLessThanOrEqual(mail.y);
      expect(missions.x, label).toBe(mail.x);
      expect(missions.width, label).toBe(mail.width);
    }
  });

  it('never lets the map overlap the right rail', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const { netmap, missions, mail } = cockpitLayoutFor(vw, vh);
      expect(overlaps(netmap, missions), label).toBe(false);
      expect(overlaps(netmap, mail), label).toBe(false);
    }
  });

  it('grows the map, not the margins, as the screen widens', () => {
    // The pre-5.12 cockpit was hardcoded at 1600×900, so a wider screen only
    // grew the black border. The rail is capped, so extra width must land on
    // the map.
    const narrow = cockpitLayoutFor(1400, 900).netmap.width;
    const wide = cockpitLayoutFor(2600, 900).netmap.width;
    expect(wide).toBeGreaterThan(narrow + 900);
  });
});

describe('contentRectFor', () => {
  it('clears the TraceHUD strip at every viewport', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const hud = hudRectFor(vw, vh);
      const c = contentRectFor(vw, vh);
      expect(overlaps(c, hud), `${label} · content area runs under the HUD`).toBe(
        false,
      );
    }
  });

  it('stays inside the desktop rect', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const d = desktopRectFor(vw, vh);
      const c = contentRectFor(vw, vh);
      expect(c.x, label).toBeGreaterThanOrEqual(d.x);
      expect(c.y, label).toBeGreaterThanOrEqual(d.y);
      expect(right(c), label).toBeLessThanOrEqual(right(d));
      expect(bottom(c), label).toBeLessThanOrEqual(bottom(d) + 0.01);
    }
  });
});

describe('snap placement', () => {
  const ZONES: Array<Exclude<SnapZone, null>> = [
    'max',
    'left',
    'right',
    'tl',
    'tr',
    'bl',
    'br',
  ];

  it('never places a snapped window under the TraceHUD', () => {
    // The regression this guards: `Window` resolved snap zones against
    // `desktopRect`, so maximising ran the window under the HUD and its own
    // close button stopped responding (measured via elementFromPoint).
    for (const [label, vw, vh] of VIEWPORTS) {
      const hud = hudRectFor(vw, vh);
      const place = contentRectFor(vw, vh);
      for (const z of ZONES) {
        const r = rectForZone(z, place);
        expect(overlaps(r, hud), `${label} · snap "${z}" overlaps the HUD`).toBe(
          false,
        );
      }
    }
  });
});

describe('zoneFor', () => {
  const d = desktopRectFor(1600, 900);

  it('returns null well inside the desktop', () => {
    expect(zoneFor(d.width / 2, d.y + d.height / 2, d)).toBeNull();
  });

  it('arms an edge zone within the margin', () => {
    expect(zoneFor(d.x + 2, d.y + d.height / 2, d)).toBe('left');
    expect(zoneFor(right(d) - 2, d.y + d.height / 2, d)).toBe('right');
    expect(zoneFor(d.width / 2, d.y + 2, d)).toBe('max');
  });

  it('lets corners win over the edges they sit inside', () => {
    expect(zoneFor(d.x + 1, d.y + 1, d)).toBe('tl');
    expect(zoneFor(right(d) - 1, d.y + 1, d)).toBe('tr');
    expect(zoneFor(d.x + 1, bottom(d) - 1, d)).toBe('bl');
    expect(zoneFor(right(d) - 1, bottom(d) - 1, d)).toBe('br');
  });

  it('does not arm just outside the margin', () => {
    expect(zoneFor(d.x + SNAP_MARGIN + 1, d.y + d.height / 2, d)).toBeNull();
  });
});

describe('rectForZone', () => {
  const ZONES: Array<Exclude<SnapZone, null>> = [
    'max',
    'left',
    'right',
    'tl',
    'tr',
    'bl',
    'br',
  ];

  it('keeps every zone inside the desktop at every viewport', () => {
    for (const [label, vw, vh] of VIEWPORTS) {
      const d = desktopRectFor(vw, vh);
      for (const z of ZONES) {
        const r = rectForZone(z, d);
        const where = `${label} · ${z}`;
        expect(r.x, where).toBeGreaterThanOrEqual(d.x);
        expect(r.y, where).toBeGreaterThanOrEqual(d.y);
        expect(right(r), where).toBeLessThanOrEqual(right(d));
        expect(bottom(r), where).toBeLessThanOrEqual(bottom(d));
      }
    }
  });

  it('tiles halves seamlessly, including on odd widths', () => {
    // 1601 is odd: floor(w/2) twice would leave a 1px seam. The right half
    // takes `width - hw` precisely so the pair covers the desktop exactly.
    for (const vw of [1600, 1601, 2133, 1366]) {
      const d = desktopRectFor(vw, 900);
      const l = rectForZone('left', d);
      const r = rectForZone('right', d);
      expect(overlaps(l, r), `${vw}`).toBe(false);
      expect(right(l), `${vw}`).toBe(r.x);
      expect(l.width + r.width, `${vw}`).toBe(d.width);
    }
  });

  it('tiles quarters seamlessly with no overlap and full coverage', () => {
    const d = desktopRectFor(1601, 901);
    const quarters = (['tl', 'tr', 'bl', 'br'] as const).map((z) =>
      rectForZone(z, d),
    );
    for (let i = 0; i < quarters.length; i++) {
      for (let j = i + 1; j < quarters.length; j++) {
        expect(overlaps(quarters[i]!, quarters[j]!), `${i}/${j}`).toBe(false);
      }
    }
    const area = quarters.reduce((a, r) => a + r.width * r.height, 0);
    expect(area).toBe(d.width * d.height);
  });

  it('maximises to exactly the desktop rect', () => {
    const d = desktopRectFor(1600, 900);
    expect(rectForZone('max', d)).toEqual(d);
  });
});
