import { describe, it, expect } from 'vitest';
import {
  ObituaryEngine,
  BURNS_A_PERSON,
  DESTROYS_A_SYSTEM,
  GRAVEYARD_CAP,
  HIGH_SECURITY_AT,
  type Obituary,
} from './ObituaryEngine';
import type { MissionType } from '../types/game';

const ALL_VERBS: MissionType[] = [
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

const base = {
  handle: 'AGENT_K',
  diedAt: 1_700_000_000_000,
  tick: 60 * 24 * 7 + 5,
  cause: 'Gateway seized',
  credits: 12345,
  rating: 42,
  ethics: -30,
  totalHacks: 19,
  totalTraceEscapes: 2,
  peopleBurned: 3,
  systemsDestroyed: 1,
  highSecBreaches: 4,
};

describe('ObituaryEngine verb maps', () => {
  it('decides for EVERY mission verb whether it burns a person', () => {
    for (const v of ALL_VERBS) {
      expect(BURNS_A_PERSON[v]).toBeTypeOf('boolean');
    }
  });

  it('decides for EVERY mission verb whether it destroys a system', () => {
    for (const v of ALL_VERBS) {
      expect(DESTROYS_A_SYSTEM[v]).toBeTypeOf('boolean');
    }
  });

  it('counts framing, tracing an operator and faking a death as burning somebody', () => {
    expect(ObituaryEngine.burnsAPerson('frame_user')).toBe(true);
    expect(ObituaryEngine.burnsAPerson('trace_hacker')).toBe(true);
    expect(ObituaryEngine.burnsAPerson('mark_deceased')).toBe(true);
  });

  it('does not count ordinary theft as burning somebody', () => {
    expect(ObituaryEngine.burnsAPerson('steal_file')).toBe(false);
    expect(ObituaryEngine.burnsAPerson('lan_infil')).toBe(false);
  });

  it('counts only sabotage as destroying a system', () => {
    expect(ObituaryEngine.destroysASystem('sabotage')).toBe(true);
    const others = ALL_VERBS.filter((v) => v !== 'sabotage');
    for (const v of others) expect(ObituaryEngine.destroysASystem(v)).toBe(false);
  });

  it('the two maps are not the same question', () => {
    // frame_user burns a person and destroys nothing; sabotage the reverse.
    expect(ObituaryEngine.burnsAPerson('frame_user')).toBe(true);
    expect(ObituaryEngine.destroysASystem('frame_user')).toBe(false);
    expect(ObituaryEngine.burnsAPerson('sabotage')).toBe(false);
    expect(ObituaryEngine.destroysASystem('sabotage')).toBe(true);
  });
});

describe('ObituaryEngine.isHighSecurity', () => {
  it('counts security 4 and above as a hard target', () => {
    expect(ObituaryEngine.isHighSecurity(HIGH_SECURITY_AT - 1)).toBe(false);
    expect(ObituaryEngine.isHighSecurity(HIGH_SECURITY_AT)).toBe(true);
    expect(ObituaryEngine.isHighSecurity(5)).toBe(true);
  });
});

describe('ObituaryEngine.evaluate', () => {
  it('maps a known state to a known record', () => {
    const o = ObituaryEngine.evaluate(base);
    expect(o.handle).toBe('AGENT_K');
    expect(o.rating).toBe(42);
    expect(o.peopleBurned).toBe(3);
    expect(o.systemsDestroyed).toBe(1);
    expect(o.highSecBreaches).toBe(4);
  });

  it('derives the day count the same way the game-over screen does', () => {
    expect(ObituaryEngine.evaluate({ ...base, tick: 60 * 24 * 7 + 5 }).dayCount).toBe(7);
    expect(ObituaryEngine.evaluate({ ...base, tick: 0 }).dayCount).toBe(1);
  });

  it('records who closed the run when a named hunter did', () => {
    const o = ObituaryEngine.evaluate({ ...base, closedBy: 'SHARD' });
    expect(o.closedBy).toBe('SHARD');
  });

  it('is pure — the same input gives the same record', () => {
    expect(ObituaryEngine.evaluate(base)).toEqual(ObituaryEngine.evaluate(base));
  });

  it('never reads a clock of its own — the stamp is what was passed in', () => {
    expect(ObituaryEngine.evaluate(base).diedAt).toBe(base.diedAt);
  });

  it('survives missing or nonsense values rather than writing a broken headstone', () => {
    const o = ObituaryEngine.evaluate({
      ...base,
      handle: '',
      cause: '',
      tick: -50,
      peopleBurned: -3,
      totalHacks: -1,
    });
    expect(o.handle).toBe('UNNAMED');
    expect(o.cause).toBeTruthy();
    expect(o.tick).toBe(0);
    expect(o.peopleBurned).toBe(0);
    expect(o.totalHacks).toBe(0);
  });

  it('carries an honesty mark when there is one, and nothing when there is not', () => {
    expect(ObituaryEngine.evaluate(base).mark).toBeUndefined();
    expect(
      ObituaryEngine.evaluate({ ...base, mark: 'compromised' }).mark,
    ).toBe('compromised');
  });
});

describe('ObituaryEngine.add', () => {
  const grave = (n: number): Obituary[] =>
    Array.from({ length: n }, (_, i) =>
      ObituaryEngine.evaluate({ ...base, handle: `A${i}` }),
    );

  it('puts the newest headstone first', () => {
    const next = ObituaryEngine.add(grave(2), ObituaryEngine.evaluate({ ...base, handle: 'NEW' }));
    expect(next[0]!.handle).toBe('NEW');
    expect(next).toHaveLength(3);
  });

  it('prunes the oldest past the cap', () => {
    const full = grave(GRAVEYARD_CAP);
    const next = ObituaryEngine.add(full, ObituaryEngine.evaluate({ ...base, handle: 'NEW' }));
    expect(next).toHaveLength(GRAVEYARD_CAP);
    expect(next[0]!.handle).toBe('NEW');
    expect(next.some((o) => o.handle === `A${GRAVEYARD_CAP - 1}`)).toBe(false);
  });

  it('does not mutate the list it was given', () => {
    const before = grave(2);
    const copy = [...before];
    ObituaryEngine.add(before, ObituaryEngine.evaluate(base));
    expect(before).toEqual(copy);
  });
});

describe('ObituaryEngine.epitaph', () => {
  it('says what the life did', () => {
    const o = ObituaryEngine.evaluate(base);
    const line = ObituaryEngine.epitaph(o);
    expect(line).toContain('4 hard targets');
    expect(line).toContain('1 system destroyed');
    expect(line).toContain('3 people burned');
  });

  it('gets its singulars right', () => {
    const o = ObituaryEngine.evaluate({
      ...base,
      peopleBurned: 1,
      systemsDestroyed: 1,
      highSecBreaches: 1,
    });
    const line = ObituaryEngine.epitaph(o);
    expect(line).toContain('1 person burned');
    expect(line).toContain('1 hard target ');
    expect(line).not.toContain('1 people');
  });

  it('has something to say about a life that did none of it', () => {
    const o = ObituaryEngine.evaluate({
      ...base,
      peopleBurned: 0,
      systemsDestroyed: 0,
      highSecBreaches: 0,
    });
    expect(ObituaryEngine.epitaph(o).length).toBeGreaterThan(0);
  });
});
