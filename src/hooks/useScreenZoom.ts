import { useEffect } from 'react';

/**
 * Scales the entire UI based on viewport width using CSS `zoom` on <html>.
 * Designed around a 1600px reference width; clamps to [1.0, 2.4].
 *
 *   1600px → 1.0   (1080p)
 *   1920px → 1.2   (1080p FHD)
 *   2560px → 1.6   (1440p)
 *   3000px → 1.875 (3K)
 *   3840px → 2.4   (4K)
 *
 * `zoom` is now standard in all evergreen browsers (Chrome, Edge, Safari,
 * Firefox 126+, May 2024). Drag math and fixed-positioned chrome stay correct
 * because the property scales descendants uniformly.
 */
export function useScreenZoom(
  opts: { designWidth?: number; min?: number; max?: number } = {},
) {
  const designWidth = opts.designWidth ?? 1600;
  const min = opts.min ?? 1;
  const max = opts.max ?? 2.4;

  useEffect(() => {
    const apply = () => {
      const w = window.innerWidth;
      const z = Math.max(min, Math.min(max, w / designWidth));
      document.documentElement.style.setProperty('zoom', String(z));
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, [designWidth, min, max]);
}
