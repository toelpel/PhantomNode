import { useEffect } from 'react';

/**
 * Scales the entire UI using CSS `zoom` on <html>, fitting a 1600×900 design
 * reference into the viewport. The zoom is the SMALLER of the width- and
 * height-derived ratios, so the fixed bottom taskbar never scales past the
 * visible area (a width-only zoom over-magnifies on wide-but-short screens —
 * e.g. ultrawide 2560×1080 or a 1080p window shortened by browser chrome —
 * and pushes `position: fixed; bottom: 0` below the fold). Clamps to [1.0, 2.4].
 *
 *   1600×900  → 1.0   (reference)
 *   1920×1080 → 1.2   (1080p FHD)
 *   2560×1440 → 1.6   (1440p)
 *   3840×2160 → 2.4   (4K)
 *   2560×1080 → 1.2   (ultrawide — height-limited, was 1.6 and clipped)
 *
 * `zoom` is now standard in all evergreen browsers (Chrome, Edge, Safari,
 * Firefox 126+, May 2024). Drag math and fixed-positioned chrome stay correct
 * because the property scales descendants uniformly.
 */
export function useScreenZoom(
  opts: {
    designWidth?: number;
    designHeight?: number;
    min?: number;
    max?: number;
  } = {},
) {
  const designWidth = opts.designWidth ?? 1600;
  const designHeight = opts.designHeight ?? 900;
  const min = opts.min ?? 1;
  const max = opts.max ?? 2.4;

  useEffect(() => {
    const apply = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const ratio = Math.min(w / designWidth, h / designHeight);
      const z = Math.max(min, Math.min(max, ratio));
      document.documentElement.style.setProperty('zoom', String(z));
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, [designWidth, designHeight, min, max]);
}
