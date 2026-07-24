import { describe, it, expect } from 'vitest';
import { EthicsEngine, ETHICS_DELTA } from './EthicsEngine';
import type { MissionType } from '../types/game';

/**
 * The ethics axis never gates content — these tests only pin the direction and
 * that every verb has a delta, so a new verb can't silently contribute nothing.
 */
describe('EthicsEngine', () => {
  it('rewards anti-corporate destruction and punishes betrayal', () => {
    expect(EthicsEngine.deltaFor('sabotage')).toBeGreaterThan(0);
    expect(EthicsEngine.deltaFor('trace_hacker')).toBeLessThan(0);
    expect(EthicsEngine.deltaFor('plant_evidence')).toBeLessThan(0);
    // Betraying an operator stings more than a bit of theft.
    expect(EthicsEngine.deltaFor('trace_hacker')).toBeLessThan(
      EthicsEngine.deltaFor('steal_file'),
    );
  });

  it('covers every mission verb', () => {
    const ALL: MissionType[] = [
      'steal_file',
      'delete_record',
      'plant_evidence',
      'bank_transfer',
      'sabotage',
      'trace_hacker',
      'phish',
      'lan_infil',
    ];
    for (const t of ALL) expect(ETHICS_DELTA[t]).toBeTypeOf('number');
  });
});
