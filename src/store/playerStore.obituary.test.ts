import { beforeEach, describe, it, expect } from 'vitest';
import { usePlayerStore } from './playerStore';
import { ObituaryEngine } from '../engine/ObituaryEngine';
import type { MissionType } from '../types/game';

/** The three obituary counters increment at the right verbs, and only there. */

const counters = () => {
  const p = usePlayerStore.getState();
  return {
    people: p.peopleBurned,
    systems: p.systemsDestroyed,
    hard: p.highSecBreaches,
  };
};

describe('playerStore obituary counters', () => {
  beforeEach(() => {
    usePlayerStore.getState().resetAll();
  });

  it('start at zero', () => {
    expect(counters()).toEqual({ people: 0, systems: 0, hard: 0 });
  });

  it('a framing job burns a person and destroys nothing', () => {
    usePlayerStore.getState().recordDeed('frame_user');
    expect(counters()).toEqual({ people: 1, systems: 0, hard: 0 });
  });

  it('sabotage destroys a system and burns nobody', () => {
    usePlayerStore.getState().recordDeed('sabotage');
    expect(counters()).toEqual({ people: 0, systems: 1, hard: 0 });
  });

  it('ordinary theft moves neither', () => {
    usePlayerStore.getState().recordDeed('steal_file');
    expect(counters()).toEqual({ people: 0, systems: 0, hard: 0 });
  });

  it('counts once per deed, and accumulates', () => {
    usePlayerStore.getState().recordDeed('trace_hacker');
    usePlayerStore.getState().recordDeed('trace_hacker');
    expect(counters().people).toBe(2);
  });

  it('a hard target counts, a soft one does not', () => {
    usePlayerStore.getState().recordBreach(ObituaryEngine.HIGH_SECURITY_AT);
    usePlayerStore.getState().recordBreach(1);
    expect(counters().hard).toBe(1);
  });

  it('agrees with the engine for every verb — no drift between map and store', () => {
    const verbs: MissionType[] = [
      'steal_file',
      'delete_record',
      'plant_evidence',
      'bank_transfer',
      'sabotage',
      'trace_hacker',
      'phish',
      'lan_infil',
      'trace_transfer',
      'clear_record',
      'boost_transcript',
      'mark_deceased',
      'resurrect',
      'frame_user',
    ];
    for (const v of verbs) {
      usePlayerStore.getState().resetAll();
      usePlayerStore.getState().recordDeed(v);
      expect(counters().people).toBe(ObituaryEngine.burnsAPerson(v) ? 1 : 0);
      expect(counters().systems).toBe(ObituaryEngine.destroysASystem(v) ? 1 : 0);
    }
  });

  it('a new identity clears them', () => {
    usePlayerStore.getState().recordDeed('frame_user');
    usePlayerStore.getState().recordBreach(5);
    usePlayerStore.getState().resetAll();
    expect(counters()).toEqual({ people: 0, systems: 0, hard: 0 });
  });
});
