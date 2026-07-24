import { describe, it, expect } from 'vitest';
import { MISSION_WEIGHTS, weightFor } from '../data/missionCurriculum';
import { MissionEngine } from './MissionEngine';
import { mulberry32 } from './rng';
import type { MissionType } from '../types/game';

/**
 * The curriculum is the content curve: early tiers teach steal/read; the nasty,
 * lucrative verbs stay near zero until high reputation, then ramp. These tests
 * assert the table's shape and that the weighted picker respects it — the
 * per-tier verb distribution, not any UI.
 */

describe('mission curriculum — table shape', () => {
  it('holds back the lucrative/nasty verbs at tier 1', () => {
    expect(weightFor('bank_transfer', 1)).toBe(0);
    expect(weightFor('lan_infil', 1)).toBe(0);
  });

  it('ramps the nasty verbs up with tier and fades the staples', () => {
    expect(weightFor('bank_transfer', 5)).toBeGreaterThan(weightFor('bank_transfer', 2));
    expect(weightFor('lan_infil', 5)).toBeGreaterThan(weightFor('lan_infil', 3));
    // Staples fade as the board matures.
    expect(weightFor('steal_file', 1)).toBeGreaterThan(weightFor('steal_file', 5));
  });

  it('clamps out-of-range tiers to the table bounds', () => {
    expect(weightFor('steal_file', 0)).toBe(MISSION_WEIGHTS.steal_file[0]);
    expect(weightFor('steal_file', 99)).toBe(MISSION_WEIGHTS.steal_file[4]);
  });
});

describe('MissionEngine.pickWeightedType', () => {
  const ALL: MissionType[] = [
    'steal_file',
    'delete_record',
    'bank_transfer',
    'lan_infil',
    'sabotage',
    'phish',
  ];

  it('never spawns a zero-weight verb at tier 1 when positive verbs exist', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 500; i++) {
      const t = MissionEngine.pickWeightedType(ALL, 1, rng);
      expect(t).not.toBe('bank_transfer'); // weight 0 at tier 1
      expect(t).not.toBe('lan_infil'); // weight 0 at tier 1
    }
  });

  it('does spawn the lucrative verbs once the tier opens them', () => {
    const rng = mulberry32(7);
    const seen = new Set<MissionType>();
    for (let i = 0; i < 1000; i++) seen.add(MissionEngine.pickWeightedType(ALL, 5, rng));
    expect(seen.has('bank_transfer')).toBe(true);
    expect(seen.has('lan_infil')).toBe(true);
  });

  it('roughly tracks the weights (steal beats sabotage at tier 1)', () => {
    const rng = mulberry32(123);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const t = MissionEngine.pickWeightedType(['steal_file', 'sabotage'], 1, rng);
      counts[t] = (counts[t] ?? 0) + 1;
    }
    // steal_file weight 40 vs sabotage 4 at tier 1 → steal dominates.
    expect(counts.steal_file!).toBeGreaterThan(counts.sabotage! * 3);
  });

  it('falls back to a uniform pick if every candidate is zero-weight', () => {
    const rng = mulberry32(1);
    // Both zero at tier 1 → must still return one of them, never undefined.
    const t = MissionEngine.pickWeightedType(['bank_transfer', 'lan_infil'], 1, rng);
    expect(['bank_transfer', 'lan_infil']).toContain(t);
  });
});
