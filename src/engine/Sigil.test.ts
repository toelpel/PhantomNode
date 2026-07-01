import { describe, it, expect } from 'vitest';
import {
  generateSigil,
  generateFactionEmblem,
  destabilizeSigil,
  outerFormForType,
  hueKeyForServer,
  saturationForSecurity,
  SIGIL_SIZE,
} from './Sigil';
import type { ServerType, SecurityLevel } from '../types/network';

function base(over: Partial<Parameters<typeof generateSigil>[0]> = {}) {
  return generateSigil({
    id: 'corp-vantage',
    type: 'corporate',
    securityLevel: 3,
    owner: 'Vantage Systems',
    ...over,
  });
}

describe('generateSigil determinism', () => {
  it('same id yields an identical structure', () => {
    const a = generateSigil({
      id: 'bank-helios',
      type: 'bank',
      securityLevel: 4,
      owner: 'Helios Bank',
    });
    const b = generateSigil({
      id: 'bank-helios',
      type: 'bank',
      securityLevel: 4,
      owner: 'Helios Bank',
    });
    expect(a).toEqual(b);
  });

  it('different ids yield different geometry', () => {
    const a = base({ id: 'aaa' });
    const b = base({ id: 'bbb' });
    expect(a.vertices).not.toEqual(b.vertices);
  });

  it('stamps the source id and fixed 48 size', () => {
    const s = base({ id: 'gov-fsb' });
    expect(s.id).toBe('gov-fsb');
    expect(s.size).toBe(SIGIL_SIZE);
    expect(SIGIL_SIZE).toBe(48);
  });
});

describe('type → outer-form mapping', () => {
  const cases: Array<[ServerType, string]> = [
    ['corporate', 'hexagon'],
    ['bank', 'concentric-squares'],
    ['government', 'triangle-lattice'],
    ['academic', 'circle'],
    ['darknet', 'broken-ring'],
    ['iot', 'dotted-mesh'],
    ['gateway', 'diamond'],
    ['isp', 'chevron-stack'],
    ['cloud', 'cloud-lobes'],
    ['exchange', 'pentagon'],
    ['mesh', 'octagon'],
  ];

  it.each(cases)('%s → %s', (type, kind) => {
    expect(outerFormForType(type)).toBe(kind);
    const s = generateSigil({
      id: `x-${type}`,
      type,
      securityLevel: 2,
      owner: 'Someone',
    });
    expect(s.outer.kind).toBe(kind);
  });

  it('gives distinct forms across all types', () => {
    const kinds = cases.map(([t]) => outerFormForType(t));
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});

describe('vertex / edge count tracks security 1..5', () => {
  ([1, 2, 3, 4, 5] as SecurityLevel[]).forEach((sec) => {
    it(`security ${sec} produces ${sec} vertices and ${sec} edges`, () => {
      const s = base({ id: `sec-${sec}`, securityLevel: sec });
      expect(s.vertices).toHaveLength(sec);
      expect(s.edges).toHaveLength(sec);
    });
  });

  it('all interior vertices sit within the 48 box', () => {
    const s = base({ id: 'bounds', securityLevel: 5 });
    for (const v of s.vertices) {
      expect(v.x).toBeGreaterThanOrEqual(0);
      expect(v.x).toBeLessThanOrEqual(48);
      expect(v.y).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeLessThanOrEqual(48);
    }
  });
});

describe('owner / faction → hue mapping', () => {
  it('maps HELIX owner to the cyan (helix) family', () => {
    expect(hueKeyForServer('HELIX Industries', 'corporate')).toBe('helix');
  });
  it('maps VANCE owner to the amber (vance) family', () => {
    expect(hueKeyForServer('VANCE Corporation', 'corporate')).toBe('vance');
  });
  it('maps darknet type to violet', () => {
    expect(hueKeyForServer('Unknown', 'darknet')).toBe('darknet');
  });
  it('falls back to independent green', () => {
    expect(hueKeyForServer('Helios Bank', 'bank')).toBe('independent');
  });

  it('HELIX vs VANCE servers get different stroke colours', () => {
    const helix = base({ id: 'h', owner: 'HELIX Industries' });
    const vance = base({ id: 'v', owner: 'VANCE Corporation' });
    expect(helix.colors.stroke).not.toBe(vance.colors.stroke);
  });
});

describe('saturation scales with security', () => {
  it('is monotonic non-decreasing over 1..5', () => {
    const vals = [1, 2, 3, 4, 5].map(saturationForSecurity);
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]!).toBeGreaterThan(vals[i - 1]!);
    }
  });
  it('clamps out-of-range security', () => {
    expect(saturationForSecurity(0)).toBe(saturationForSecurity(1));
    expect(saturationForSecurity(99)).toBe(saturationForSecurity(5));
  });
  it('a sec-5 sigil is more saturated than a sec-1 sigil', () => {
    const lo = base({ id: 'lo', securityLevel: 1 });
    const hi = base({ id: 'hi', securityLevel: 5 });
    expect(lo.colors.stroke).not.toBe(hi.colors.stroke);
  });
});

describe('state-overlay marker', () => {
  it('none by default', () => {
    expect(base().overlay).toBeNull();
  });
  it('breached → danger slash', () => {
    const s = base({ breached: true });
    expect(s.overlay?.kind).toBe('breached');
    expect(s.overlay?.color).toBe('#ff3355');
  });
  it('hardened → trace-warm dot', () => {
    const s = base({ hardened: true });
    expect(s.overlay?.kind).toBe('hardened');
    expect(s.overlay?.color).toBe('#ffaa00');
  });
  it('breached takes precedence over hardened', () => {
    const s = base({ breached: true, hardened: true });
    expect(s.overlay?.kind).toBe('breached');
  });
});

describe('destabilizeSigil (GHOST_7)', () => {
  const ghost = () =>
    generateSigil({
      id: 'ghost-7',
      type: 'darknet',
      securityLevel: 5,
      owner: 'GHOST_7',
    });

  function maxDisplacement(hostility: number, time = 42): number {
    const base = ghost();
    const d = destabilizeSigil(base, time, hostility);
    let max = 0;
    for (let i = 0; i < base.vertices.length; i++) {
      const dx = d.vertices[i]!.x - base.vertices[i]!.x;
      const dy = d.vertices[i]!.y - base.vertices[i]!.y;
      max = Math.max(max, Math.hypot(dx, dy));
    }
    return max;
  }

  it('is deterministic for a fixed (time, hostility)', () => {
    const a = destabilizeSigil(ghost(), 17, 60);
    const b = destabilizeSigil(ghost(), 17, 60);
    expect(a).toEqual(b);
  });

  it('leaves vertices untouched at hostility 0', () => {
    const base = ghost();
    const d = destabilizeSigil(base, 123, 0);
    expect(d.vertices).toEqual(base.vertices);
    expect(d.outer.points).toEqual(base.outer.points);
  });

  it('actually moves vertices once hostility > 0', () => {
    const base = ghost();
    const d = destabilizeSigil(base, 5, 50);
    expect(d.vertices).not.toEqual(base.vertices);
  });

  it('does not mutate the input sigil', () => {
    const base = ghost();
    const snapshot = JSON.parse(JSON.stringify(base));
    destabilizeSigil(base, 9, 90);
    expect(base).toEqual(snapshot);
  });

  it('displacement magnitude grows monotonically with hostility', () => {
    const levels = [0, 20, 40, 60, 80, 100];
    const maxes = levels.map((h) => maxDisplacement(h));
    for (let i = 1; i < maxes.length; i++) {
      // Higher hostility → strictly larger displacement cap. Because the same
      // seed stream is scaled by amp, a larger amp yields a strictly larger
      // per-vertex magnitude wherever the raw jitter is non-zero.
      expect(maxes[i]!).toBeGreaterThan(maxes[i - 1]!);
    }
  });

  it('preserves structural fields (id, colors, edges, overlay)', () => {
    const base = ghost();
    const d = destabilizeSigil(base, 3, 70);
    expect(d.id).toBe(base.id);
    expect(d.colors).toEqual(base.colors);
    expect(d.edges).toEqual(base.edges);
    expect(d.vertices).toHaveLength(base.vertices.length);
  });
});

describe('faction emblems', () => {
  it('HELIX is deterministic', () => {
    expect(generateFactionEmblem('helix')).toEqual(
      generateFactionEmblem('helix'),
    );
  });
  it('VANCE is deterministic', () => {
    expect(generateFactionEmblem('vance')).toEqual(
      generateFactionEmblem('vance'),
    );
  });
  it('HELIX and VANCE produce distinct structures', () => {
    const h = generateFactionEmblem('helix');
    const v = generateFactionEmblem('vance');
    expect(h.outer.kind).not.toBe(v.outer.kind);
    expect(h.vertices).not.toEqual(v.vertices);
    expect(h.colors.stroke).not.toBe(v.colors.stroke);
  });
  it('are tagged as faction variant', () => {
    expect(generateFactionEmblem('helix').variant).toBe('faction');
    expect(generateFactionEmblem('vance').variant).toBe('faction');
  });
});
