/**
 * Tiny seeded PRNG (mulberry32). Deterministic given a seed — used so loot
 * IDs, procgen mission ids, and audit picks remain stable across save/load.
 */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a base36 token from a numeric seed — short, no Date.now() race. */
export function shortToken(seed: number, len = 5): string {
  const rng = mulberry32(seed);
  let s = '';
  while (s.length < len) {
    s += rng().toString(36).slice(2);
  }
  return s.slice(0, len);
}
