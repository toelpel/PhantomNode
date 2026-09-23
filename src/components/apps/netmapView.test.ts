import { describe, expect, it } from 'vitest';
import {
  meetOffset,
  meetScale,
  screenToWorld,
  worldUnitsPerPx,
  type Camera,
  type ViewportSize,
} from './netmapView';

/**
 * NetMap screen ↔ world geometry.
 *
 * These pin the property the old per-axis conversion broke: under
 * `preserveAspectRatio="xMidYMid meet"` there is ONE scale, so a pointer delta
 * converts to world units by the same factor on both axes. Getting that wrong
 * made a dragged node track the cursor at 78.6% horizontally and 100%
 * vertically on a freshly opened map — the card slid out from under the
 * pointer, slower and beside it.
 */

const rect = (width: number, height: number): ViewportSize => ({ width, height });
const cam = (w: number, h: number, x = 0, y = 0): Camera => ({ x, y, w, h });

describe('meetScale', () => {
  it('takes the axis that runs out of room first', () => {
    // Camera 960×620 (aspect 1.548) in a 1455×739 box (aspect 1.969): the box
    // is relatively wider, so height limits. This is the real case measured in
    // the browser.
    expect(meetScale(cam(960, 620), rect(1455, 739))).toBeCloseTo(739 / 620, 10);
    // Mirrored: a tall box is limited by width.
    expect(meetScale(cam(960, 620), rect(700, 780))).toBeCloseTo(700 / 960, 10);
  });

  it('is the exact ratio when the aspects already match', () => {
    expect(meetScale(cam(1000, 500), rect(2000, 1000))).toBeCloseTo(2, 10);
  });

  it('returns 0 for a viewport or camera with no area', () => {
    expect(meetScale(cam(960, 620), rect(0, 739))).toBe(0);
    expect(meetScale(cam(960, 620), rect(1455, 0))).toBe(0);
    expect(meetScale(cam(0, 620), rect(1455, 739))).toBe(0);
    expect(meetScale(cam(960, 0), rect(1455, 739))).toBe(0);
  });
});

describe('worldUnitsPerPx', () => {
  it('is one factor for both axes, whatever the aspects are', () => {
    // The regression: the old code used cam.w/rect.width on x and
    // cam.h/rect.height on y. Here those differ by a factor of ~1.27, which is
    // exactly the lag the player felt.
    const c = cam(960, 620);
    const r = rect(1455, 739);
    const perPx = worldUnitsPerPx(c, r);
    expect(perPx).toBeCloseTo(620 / 739, 10);
    // The old per-axis x factor was smaller — hence "slower".
    expect(c.w / r.width).toBeLessThan(perPx);
    expect(c.w / r.width / perPx).toBeCloseTo(0.786, 3);
  });

  it('moves a node exactly as far as the pointer, on both axes', () => {
    // Drive the conversion the drag handler performs, over a spread of camera
    // and viewport aspects, and check the node's SCREEN displacement equals the
    // pointer's. This is the property the feature is judged on.
    const cams = [cam(960, 620), cam(1205, 612), cam(400, 1200), cam(2200, 500)];
    const rects = [rect(1455, 739), rect(700, 780), rect(1400, 420), rect(900, 900)];
    for (const c of cams) {
      for (const r of rects) {
        const perPx = worldUnitsPerPx(c, r);
        const scale = meetScale(c, r);
        for (const [dxPx, dyPx] of [
          [200, 120],
          [-340, 45],
          [0, -260],
        ]) {
          // Handler: world position moves by the pointer delta × perPx.
          const worldDx = dxPx * perPx;
          const worldDy = dyPx * perPx;
          // Renderer: world units come back to screen px at the uniform scale.
          expect(worldDx * scale).toBeCloseTo(dxPx, 8);
          expect(worldDy * scale).toBeCloseTo(dyPx, 8);
        }
      }
    }
  });

  it('is 0 rather than Infinity for an unmeasured viewport', () => {
    // A map that has not been laid out yet must not teleport a node.
    expect(worldUnitsPerPx(cam(960, 620), rect(0, 0))).toBe(0);
  });
});

describe('meetOffset', () => {
  it('leaves dead margin on exactly one axis', () => {
    const wide = meetOffset(cam(960, 620), rect(1455, 739));
    expect(wide.y).toBeCloseTo(0, 8);
    expect(wide.x).toBeGreaterThan(0);

    const tall = meetOffset(cam(960, 620), rect(700, 780));
    expect(tall.x).toBeCloseTo(0, 8);
    expect(tall.y).toBeGreaterThan(0);
  });

  it('is zero on both axes when the aspects match', () => {
    // What `fitBox` produces: the camera's aspect is derived from the box, so
    // a fitted map has no dead margin at all.
    const r = rect(1455, 739);
    const w = 1205.0573585065224;
    const off = meetOffset(cam(w, w / (r.width / r.height)), r);
    expect(off.x).toBeCloseTo(0, 6);
    expect(off.y).toBeCloseTo(0, 6);
  });
});

describe('screenToWorld', () => {
  it('maps the centre of the element to the centre of the camera', () => {
    const c = cam(960, 620, -192, 74);
    const r = rect(1455, 739);
    const p = screenToWorld(c, r, r.width / 2, r.height / 2);
    expect(p.x).toBeCloseTo(c.x + c.w / 2, 8);
    expect(p.y).toBeCloseTo(c.y + c.h / 2, 8);
  });

  it('keeps the point under the cursor fixed across a zoom', () => {
    // The anchor property the wheel handler relies on: re-deriving the camera
    // so that screenToWorld(before) === screenToWorld(after) at the cursor.
    const r = rect(1455, 739);
    const before = cam(960, 620, 40, 12);
    const cx = 320;
    const cy = 590;
    const anchor = screenToWorld(before, r, cx, cy);

    const newW = before.w * 0.7;
    const newH = newW * (before.h / before.w);
    const provisional = { x: before.x, y: before.y, w: newW, h: newH };
    const after = screenToWorld(provisional, r, cx, cy);
    const corrected = {
      ...provisional,
      x: before.x + (anchor.x - after.x),
      y: before.y + (anchor.y - after.y),
    };

    const settled = screenToWorld(corrected, r, cx, cy);
    expect(settled.x).toBeCloseTo(anchor.x, 8);
    expect(settled.y).toBeCloseTo(anchor.y, 8);
  });

  it('falls back to the camera origin when nothing is rendered', () => {
    const c = cam(960, 620, 5, 7);
    expect(screenToWorld(c, rect(0, 0), 100, 100)).toEqual({ x: 5, y: 7 });
  });
});
