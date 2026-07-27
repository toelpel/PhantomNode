import { describe, it, expect } from 'vitest';
import {
  BriefingEngine,
  BRIEFING_QUESTIONS,
  QUESTION_LABEL,
  HEDGE_AT,
  STRAIGHT_AT,
  type BriefingQuestion,
} from './BriefingEngine';
import type { Mission, MissionType } from '../types/game';
import type { WorldServer } from '../types/network';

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

const mission = (over: Partial<Mission> = {}): Mission => ({
  id: 'm1',
  title: 'A job',
  employer: 'ACME',
  description: 'd',
  targetServerId: 'corp-b',
  type: 'steal_file',
  reward: 3000,
  reputationGain: 2,
  securityLevel: 3,
  deadline: null,
  completed: false,
  failed: false,
  accepted: false,
  faction: 'neutral',
  ...over,
});

const server = (over: Partial<WorldServer> = {}): WorldServer => ({
  id: 'corp-b',
  name: 'HOST',
  ip: '10.0.0.1',
  type: 'corporate',
  sector: 'core',
  securityLevel: 3,
  proxies: 1,
  passwordStrength: 1,
  x: 0,
  y: 0,
  owner: 'ACME',
  connections: [],
  hacked: false,
  owned: false,
  logs: [],
  ...over,
});

const ask = (
  q: BriefingQuestion,
  rating: number,
  over: Partial<Mission> = {},
  target?: WorldServer,
) =>
  BriefingEngine.ask(mission(over), q, {
    rating,
    playerFaction: 'neutral',
    target,
  });

describe('BriefingEngine — standing buys fidelity, not availability', () => {
  it('climbs refused → hedged → straight and is monotone in trust', () => {
    const order = { refused: 0, hedged: 1, straight: 2 } as const;
    let prev = -1;
    for (let t = 0; t <= STRAIGHT_AT + 20; t += 1) {
      const rank = order[BriefingEngine.fidelityFor(t)];
      expect(rank).toBeGreaterThanOrEqual(prev);
      prev = rank;
    }
  });

  it('puts the thresholds where it says it does', () => {
    expect(BriefingEngine.fidelityFor(HEDGE_AT - 1)).toBe('refused');
    expect(BriefingEngine.fidelityFor(HEDGE_AT)).toBe('hedged');
    expect(BriefingEngine.fidelityFor(STRAIGHT_AT)).toBe('straight');
  });

  it('a higher-standing player never gets a worse answer', () => {
    for (const q of BRIEFING_QUESTIONS) {
      const order = { refused: 0, hedged: 1, straight: 2 } as const;
      let prev = -1;
      for (const rating of [0, 5, 10, 20, 50]) {
        const rank = order[ask(q, rating).fidelity];
        expect(rank).toBeGreaterThanOrEqual(prev);
        prev = rank;
      }
    }
  });

  it('working for their side buys the trust of a few points', () => {
    const neutral = BriefingEngine.trustFor({
      rating: 10,
      faction: 'helix',
      playerFaction: 'neutral',
    });
    const aligned = BriefingEngine.trustFor({
      rating: 10,
      faction: 'helix',
      playerFaction: 'helix',
    });
    expect(aligned).toBeGreaterThan(neutral);
  });

  it('a neutral contract gives no alignment bonus to anyone', () => {
    expect(
      BriefingEngine.trustFor({ rating: 10, faction: 'neutral', playerFaction: 'neutral' }),
    ).toBe(10);
  });

  it('treats negative reputation as zero rather than going backwards', () => {
    expect(
      BriefingEngine.trustFor({ rating: -50, faction: 'neutral', playerFaction: 'neutral' }),
    ).toBe(0);
  });
});

describe('BriefingEngine.ask — every question, every verb', () => {
  it('answers all three questions for every mission verb', () => {
    for (const type of ALL_VERBS) {
      for (const q of BRIEFING_QUESTIONS) {
        for (const rating of [0, 10, 30]) {
          const a = ask(q, rating, { type });
          expect(a.text.length).toBeGreaterThan(0);
          expect(['refused', 'hedged', 'straight']).toContain(a.fidelity);
        }
      }
    }
  });

  it('labels every question', () => {
    for (const q of BRIEFING_QUESTIONS) {
      expect(QUESTION_LABEL[q]).toBeTruthy();
    }
  });

  it('is deterministic — the same ask gives the same answer', () => {
    expect(ask('why_money', 30)).toEqual(ask('why_money', 30));
    expect(ask('how_secure', 4)).toEqual(ask('how_secure', 4));
  });

  it('never leaks the straight answer through a refusal', () => {
    for (const q of BRIEFING_QUESTIONS) {
      const refused = ask(q, 0);
      const straight = ask(q, 40);
      expect(refused.fidelity).toBe('refused');
      expect(refused.text).not.toBe(straight.text);
    }
  });

  it('never leaks the straight answer through a hedge', () => {
    for (const q of BRIEFING_QUESTIONS) {
      const hedged = ask(q, HEDGE_AT);
      const straight = ask(q, STRAIGHT_AT);
      expect(hedged.text).not.toBe(straight.text);
    }
  });
});

describe('BriefingEngine — how secure is the EMPLOYER’S view, not a scan', () => {
  it('is allowed to disagree with the live host, and says so', () => {
    // The job was written when the box was soft; it has hardened since. The
    // employer does not know that, and a straight answer admits the doubt.
    const a = ask('how_secure', 40, { securityLevel: 2 }, server({ securityLevel: 5 }));
    expect(a.fidelity).toBe('straight');
    expect(a.text.toLowerCase()).toContain('when the job was written');
  });

  it('does not add that caveat when the contract is current', () => {
    const a = ask('how_secure', 40, { securityLevel: 3 }, server({ securityLevel: 3 }));
    expect(a.text.toLowerCase()).not.toContain('when the job was written');
  });

  it('answers without a target server at all — it is not a reading', () => {
    const a = ask('how_secure', 40, { securityLevel: 4 }, undefined);
    expect(a.text.length).toBeGreaterThan(0);
  });

  it('describes a hard target differently from a soft one', () => {
    const soft = ask('how_secure', 40, { securityLevel: 1 });
    const hard = ask('how_secure', 40, { securityLevel: 5 });
    expect(soft.text).not.toBe(hard.text);
  });

  it('clamps a nonsense stated level rather than throwing', () => {
    expect(ask('how_secure', 40, { securityLevel: 9 as never }).text).toBeTruthy();
    expect(ask('how_secure', 40, { securityLevel: 0 as never }).text).toBeTruthy();
  });
});

describe('BriefingEngine — who is the target', () => {
  const framed = mission({
    type: 'frame_user',
    frameTarget: {
      identityId: 'p-42',
      subjectName: 'Dana Reyes',
      crimeServerId: 'corp-b',
      charge: 'industrial espionage',
      decoyIp: '1.2.3.4',
    },
  });

  it('names the person a framing contract is aimed at', () => {
    const a = BriefingEngine.ask(framed, 'who_target', {
      rating: 40,
      playerFaction: 'neutral',
    });
    expect(a.text).toContain('Dana Reyes');
    expect(a.text).toContain('industrial espionage');
  });

  it('resolves the identity the verb already carries — it cannot disagree', () => {
    expect(BriefingEngine.subjectOf(framed)).toEqual({
      id: 'p-42',
      name: 'Dana Reyes',
    });
  });

  it('withholds the name at hedged standing', () => {
    const a = BriefingEngine.ask(framed, 'who_target', {
      rating: HEDGE_AT,
      playerFaction: 'neutral',
    });
    expect(a.fidelity).toBe('hedged');
    expect(a.text).not.toContain('Dana Reyes');
  });

  it('resolves a record-edit and a transfer-trail subject too', () => {
    const edit = mission({
      type: 'clear_record',
      recordEdit: {
        identityId: 'p-7',
        subjectName: 'Miles Okafor',
        registryServerId: 'gov-crim',
        field: 'criminal.cleared',
        value: 1,
      },
    });
    expect(BriefingEngine.subjectOf(edit)?.name).toBe('Miles Okafor');

    const trail = mission({
      type: 'trace_transfer',
      traceTarget: { receiverId: 'p-9', receiverName: 'Iris Vale', payerName: 'ACME' },
    });
    expect(BriefingEngine.subjectOf(trail)?.name).toBe('Iris Vale');
  });

  it('says plainly that there is nobody when a contract targets only a machine', () => {
    expect(BriefingEngine.subjectOf(mission({ type: 'sabotage' }))).toBeNull();
    const a = ask('who_target', 40, { type: 'sabotage' });
    expect(a.text.length).toBeGreaterThan(0);
  });
});

describe('BriefingEngine — why so much money', () => {
  it('admits the human cost on a verb that has one', () => {
    const a = ask('why_money', 40, { type: 'frame_user' });
    expect(a.text.toLowerCase()).toContain('somebody real');
  });

  it('warns about the box on a hard target', () => {
    const a = ask('why_money', 40, { type: 'steal_file', securityLevel: 5 });
    expect(a.text.length).toBeGreaterThan(0);
    expect(a.text).not.toBe(ask('why_money', 40, { securityLevel: 1 }).text);
  });

  it('is honest about a job that simply does not pay much', () => {
    const a = ask('why_money', 40, { reward: 400, securityLevel: 1 });
    expect(a.text.toLowerCase()).toContain('not pay much');
  });
});
