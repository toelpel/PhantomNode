import { describe, it, expect } from 'vitest';
import { LeadEngine, PROCGEN_THREAD_STEPS } from './LeadEngine';
import { LEAD_THREADS } from '../data/leadThreads';
import type { SecurityLevel, WorldServer } from '../types/network';
import type { Sector } from '../types/sector';

function makeServer(over: Partial<WorldServer> = {}): WorldServer {
  return {
    id: 'src',
    name: 'Source Node',
    ip: '10.0.0.9',
    type: 'corporate',
    sector: 'finance' as Sector,
    securityLevel: 3 as SecurityLevel,
    proxies: 2,
    passwordStrength: 2,
    logs: [],
    x: 0,
    y: 0,
    owner: 'ACME',
    connections: [],
    hacked: false,
    owned: false,
    ...over,
  };
}

// Legacy (info-yield) source → reliably drops, so candidate-selection tests
// aren't at the mercy of the procgen drop-rate gate (exercised separately).
const source = makeServer({ id: 'src', connections: ['nbr', 'far'], archetype: 'legacy' });
const neighbour = makeServer({ id: 'nbr', name: 'Neighbour', owner: 'Nbr Corp' });
const far = makeServer({ id: 'far', name: 'Far Node', connections: [] });
const world = [source, neighbour, far];

const extract = (over: Partial<Parameters<typeof LeadEngine.maybeExtract>[0]> = {}) =>
  LeadEngine.maybeExtract({
    mission: { id: 'm-1', type: 'steal_file', targetServerId: 'src' },
    world,
    discoveredIds: new Set(['src']),
    seed: 'm-1',
    ...over,
  });

describe('LeadEngine.canDrop', () => {
  it('only info-yielding mission types can drop a lead', () => {
    expect(LeadEngine.canDrop('steal_file')).toBe(true);
    expect(LeadEngine.canDrop('trace_hacker')).toBe(true);
    expect(LeadEngine.canDrop('delete_record')).toBe(false);
    expect(LeadEngine.canDrop('bank_transfer')).toBe(false);
    expect(LeadEngine.canDrop('sabotage')).toBe(false);
    expect(LeadEngine.canDrop('plant_evidence')).toBe(false);
  });
});

describe('LeadEngine.maybeExtract', () => {
  it('returns null for a non-drop mission type', () => {
    expect(
      extract({ mission: { id: 'm-2', type: 'sabotage', targetServerId: 'src' } }),
    ).toBeNull();
  });

  it('returns null when the source server is unknown', () => {
    expect(
      extract({ mission: { id: 'm-1', type: 'steal_file', targetServerId: 'ghost' } }),
    ).toBeNull();
  });

  it('points at an undiscovered neighbour of the source', () => {
    const lead = extract();
    expect(lead).not.toBeNull();
    // src's neighbours are nbr + far, both undiscovered → the reveal is one of them.
    expect(['nbr', 'far']).toContain(lead!.revealServerId);
    expect(lead!.fromServerId).toBe('src');
    expect(lead!.followed).toBe(false);
    expect(lead!.subject).toBeTruthy();
    expect(lead!.hint).toContain(lead!.subject);
  });

  it('never points at an already-discovered server', () => {
    // Discover nbr → the only remaining undiscovered neighbour is far.
    const lead = extract({ discoveredIds: new Set(['src', 'nbr']) });
    expect(lead!.revealServerId).toBe('far');
  });

  it('returns null when nothing hidden is left to point at', () => {
    expect(
      extract({ discoveredIds: new Set(['src', 'nbr', 'far']) }),
    ).toBeNull();
  });

  it('is deterministic per (source, seed)', () => {
    expect(extract()!.revealServerId).toBe(extract()!.revealServerId);
  });

  it('caps a procgen chain at PROCGEN_THREAD_STEPS', () => {
    // A contract already at the final procgen step drops no further lead.
    const atCap = extract({
      mission: {
        id: 'm-1',
        type: 'steal_file',
        targetServerId: 'src',
        threadId: 'm-1',
        leadStep: PROCGEN_THREAD_STEPS,
      },
    });
    expect(atCap).toBeNull();
  });

  it('carries the through-line subject along a procgen chain', () => {
    const lead = extract({
      mission: {
        id: 'm-1',
        type: 'steal_file',
        targetServerId: 'src',
        threadId: 'm-1',
        leadStep: 1,
        leadSubject: 'Ledger: Orpheus',
      },
    });
    expect(lead!.subject).toBe('Ledger: Orpheus');
    expect(lead!.step).toBe(2);
    expect(lead!.threadId).toBe('m-1');
  });
});

describe('LeadEngine candidate selection + drop rate (B3)', () => {
  const cashSrc = makeServer({ id: 'src', connections: ['nbr', 'far'], archetype: 'maze' });
  const b3World = [cashSrc, neighbour, far];
  const run = (over: Partial<Parameters<typeof LeadEngine.maybeExtract>[0]> = {}) =>
    LeadEngine.maybeExtract({
      mission: { id: 'm-1', type: 'steal_file', targetServerId: 'src' },
      world: b3World,
      discoveredIds: new Set(['src']),
      seed: 'm-1',
      ...over,
    });

  it('an info-yield (Legacy) source reliably drops a lead', () => {
    // Legacy source bypasses the rate gate on every seed.
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      expect(
        LeadEngine.maybeExtract({
          mission: { id: seed, type: 'steal_file', targetServerId: 'src' },
          world,
          discoveredIds: new Set(['src']),
          seed,
        }),
      ).not.toBeNull();
    }
  });

  it('a non-info source is rate-gated — some seeds drop nothing', () => {
    // Over many distinct seeds a cash-yield source drops on only a fraction,
    // so at least one seed must return null (the gate is doing something).
    const drops = Array.from({ length: 40 }, (_, i) =>
      run({ mission: { id: `s${i}`, type: 'steal_file', targetServerId: 'src' }, seed: `s${i}` }),
    );
    const nulls = drops.filter((d) => d === null).length;
    expect(nulls).toBeGreaterThan(0);
    expect(nulls).toBeLessThan(drops.length); // …but not everything
  });

  it('avoids an exhausted neighbour when a fresh one exists', () => {
    // nbr is exhausted → the fresh far is chosen.
    const lead = run({ exhaustedIds: new Set(['nbr']) });
    expect(lead!.revealServerId).toBe('far');
  });

  it('still points somewhere when every hidden server is exhausted (fallback)', () => {
    const lead = run({ exhaustedIds: new Set(['nbr', 'far']) });
    expect(lead).not.toBeNull();
    expect(['nbr', 'far']).toContain(lead!.revealServerId);
  });
});

describe('LeadEngine authored threads (B2)', () => {
  const thread = LEAD_THREADS[0]!;
  // A world containing the authored thread's reveal targets, all hidden.
  const authoredWorld: WorldServer[] = thread.steps.map((s, i) =>
    makeServer({ id: s.revealServerId, name: `T${i}`, connections: [] }),
  );

  it('seeds a step-1 lead for every authored thread', () => {
    const seeded = LeadEngine.seededLeads();
    expect(seeded.length).toBe(LEAD_THREADS.length);
    const first = seeded.find((l) => l.threadId === thread.id)!;
    expect(first.step).toBe(1);
    expect(first.revealServerId).toBe(thread.steps[0]!.revealServerId);
    expect(first.followed).toBe(false);
  });

  it('walks its hand-written steps in order', () => {
    // Completing the step-1 contract yields the authored step-2 lead, etc.
    for (let step = 1; step < thread.steps.length; step++) {
      const lead = LeadEngine.maybeExtract({
        mission: {
          id: `ml-lead-${thread.id}-${step}`,
          type: 'steal_file',
          targetServerId: thread.steps[step - 1]!.revealServerId,
          threadId: thread.id,
          leadStep: step,
        },
        world: authoredWorld,
        discoveredIds: new Set(),
        seed: 's',
      });
      expect(lead!.step).toBe(step + 1);
      expect(lead!.revealServerId).toBe(thread.steps[step]!.revealServerId);
      expect(lead!.subject).toBe(thread.steps[step]!.subject);
    }
  });

  it('drops no lead past the authored finale', () => {
    const past = LeadEngine.maybeExtract({
      mission: {
        id: 'x',
        type: 'steal_file',
        targetServerId: thread.steps.at(-1)!.revealServerId,
        threadId: thread.id,
        leadStep: thread.steps.length,
      },
      world: authoredWorld,
      discoveredIds: new Set(),
      seed: 's',
    });
    expect(past).toBeNull();
  });

  it('pays off only on the authored final step', () => {
    const base = { id: 'x', type: 'steal_file' as const, targetServerId: 'z', threadId: thread.id };
    expect(LeadEngine.threadPayoff({ ...base, leadStep: 1 })).toBeNull();
    const finale = LeadEngine.threadPayoff({ ...base, leadStep: thread.steps.length });
    expect(finale).not.toBeNull();
    expect(finale!.credits).toBe(thread.payoff.credits);
    expect(finale!.mailFrom).toBe(thread.payoff.mailFrom);
  });

  it('pays a generic bonus at the end of a procgen chain', () => {
    const payoff = LeadEngine.threadPayoff({
      id: 'x',
      type: 'steal_file',
      targetServerId: 'z',
      threadId: 'some-procgen-id',
      leadStep: PROCGEN_THREAD_STEPS,
    });
    expect(payoff).not.toBeNull();
    expect(payoff!.credits).toBeGreaterThan(0);
    // A non-final procgen step pays nothing.
    expect(
      LeadEngine.threadPayoff({
        id: 'x',
        type: 'steal_file',
        targetServerId: 'z',
        threadId: 'some-procgen-id',
        leadStep: 1,
      }),
    ).toBeNull();
  });

  it('has no payoff for a contract with no thread context', () => {
    expect(
      LeadEngine.threadPayoff({ id: 'x', type: 'steal_file', targetServerId: 'z' }),
    ).toBeNull();
  });
});

describe('LeadEngine.toMission', () => {
  it('produces a valid steal_file contract targeting the revealed server', () => {
    const lead = extract()!;
    const mission = LeadEngine.toMission(lead, world);
    expect(mission.targetServerId).toBe(lead.revealServerId);
    expect(mission.type).toBe('steal_file');
    expect(mission.reward).toBeGreaterThan(0);
    expect(mission.completed).toBe(false);
    expect(mission.accepted).toBe(false);
    expect(mission.title).toContain(lead.subject);
    // Security matches the revealed target.
    const target = world.find((s) => s.id === lead.revealServerId)!;
    expect(mission.securityLevel).toBe(target.securityLevel);
  });

  it('stamps thread context so completing it continues the chain', () => {
    const lead = extract()!;
    const mission = LeadEngine.toMission(lead, world);
    expect(mission.threadId).toBe(lead.threadId);
    expect(mission.leadStep).toBe(lead.step);
    expect(mission.leadSubject).toBe(lead.subject);
  });

  it('names the required key file on the revealed target (D3 data-as-key)', () => {
    const lead = extract()!;
    const mission = LeadEngine.toMission(lead, world);
    expect(mission.requiredKey).toBeTruthy();
    expect(mission.requiredKey!.serverId).toBe(lead.revealServerId);
    expect(mission.requiredKey!.fileName).toBeTruthy();
  });
});
