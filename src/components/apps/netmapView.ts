/**
 * Screen ↔ world geometry for the NetMap camera.
 *
 * The map's <svg> renders with `preserveAspectRatio="xMidYMid meet"`, which
 * fits the viewBox inside the element at ONE uniform scale and letterboxes the
 * slack. So the conversion factor between screen pixels and world units is a
 * single scalar shared by both axes — it is NOT `cam.w / rect.width` on x and
 * `cam.h / rect.height` on y.
 *
 * Using the per-axis form is the bug this module exists to make unrepeatable:
 * whenever the camera's aspect differs from the element's, the letterboxed axis
 * gets a factor that is too small, and a dragged node tracks the pointer at a
 * fraction of its speed while the other axis tracks it exactly. Measured in the
 * browser before the fix: a node followed the cursor at 78.6% horizontally and
 * 100% vertically on a freshly opened map, and at 54% after the window was
 * resized. The card slides out from under the pointer, which is what "the box
 * moves next to the cursor, and slower" describes.
 *
 * Pure arithmetic, no React — unit-tested in `netmapView.test.ts`, the same
 * treatment `components/os/layout.ts` gets for the shell's geometry.
 */

/** The viewBox: the world rectangle the camera is framing. */
export interface Camera {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The on-screen box of the <svg>, in CSS px (a `DOMRect` satisfies this). */
export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Screen px per world unit under `meet` — the uniform scale the browser picks,
 * i.e. the axis that runs out of room first. 0 for a degenerate viewport (a
 * window mid-open, a display:none tab), which callers read as "don't move".
 */
export function meetScale(cam: Camera, rect: ViewportSize): number {
  if (cam.w <= 0 || cam.h <= 0) return 0;
  if (rect.width <= 0 || rect.height <= 0) return 0;
  return Math.min(rect.width / cam.w, rect.height / cam.h);
}

/**
 * World units per screen px — the factor a pointer delta is multiplied by, the
 * same on both axes. 0 when nothing is rendered, so a drag against an unmeasured
 * map is a no-op rather than a jump to Infinity.
 */
export function worldUnitsPerPx(cam: Camera, rect: ViewportSize): number {
  const s = meetScale(cam, rect);
  return s > 0 ? 1 / s : 0;
}

/**
 * The dead margin `meet` leaves on each side, in screen px. Non-zero on exactly
 * one axis: the one with room to spare.
 */
export function meetOffset(
  cam: Camera,
  rect: ViewportSize,
): { x: number; y: number } {
  const s = meetScale(cam, rect);
  if (s <= 0) return { x: 0, y: 0 };
  return {
    x: (rect.width - cam.w * s) / 2,
    y: (rect.height - cam.h * s) / 2,
  };
}

/**
 * A point inside the <svg> (px relative to its top-left) as world coordinates.
 * Used to anchor a zoom under the cursor — without the letterbox offset the
 * anchor drifts, so the map creeps sideways as you zoom.
 */
export function screenToWorld(
  cam: Camera,
  rect: ViewportSize,
  px: number,
  py: number,
): { x: number; y: number } {
  const perPx = worldUnitsPerPx(cam, rect);
  if (perPx === 0) return { x: cam.x, y: cam.y };
  const off = meetOffset(cam, rect);
  return {
    x: cam.x + (px - off.x) * perPx,
    y: cam.y + (py - off.y) * perPx,
  };
}
