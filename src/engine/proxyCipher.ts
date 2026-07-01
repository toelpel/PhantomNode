/**
 * Substitution-cipher helpers for the ProxyBreaker minigame. Kept out of the
 * component file so it stays pure + testable (and doesn't trip fast-refresh).
 */

/** Build a cyclic substitution over `syms` — guaranteed no fixed points. */
export function buildKey(syms: string[]): Record<string, string> {
  const key: Record<string, string> = {};
  for (let i = 0; i < syms.length; i++) {
    key[syms[i]!] = syms[(i + 1) % syms.length]!;
  }
  return key;
}
