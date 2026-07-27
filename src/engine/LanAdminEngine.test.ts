import { describe, it, expect } from 'vitest';
import {
  LanAdminEngine,
  ADMIN_LADDER,
  ADMIN_LABEL,
  CURIOUS_AT,
  SEARCHING_AT,
  SUSPICION_MAX,
  VERB_NOISE,
  type AdminState,
  type LanAdmin,
} from './LanAdminEngine';
import { LanEngine } from './LanEngine';
import type { LanGraph, LanVerb } from '../types/lan';
import { WORLD_SERVERS } from '../data/servers';

const VERBS: LanVerb[] = ['scan', 'probe', 'spoof', 'force'];

/** A small hand-made graph: entry — a — b — objective, plus a spur off `a`. */
const graph: LanGraph = {
  nodes: [
    { id: 'entry', kind: 'entry', lock: 'none' },
    { id: 'a', kind: 'relay', lock: 'spoof' },
    { id: 'spur', kind: 'decoy', lock: 'force' },
    { id: 'b', kind: 'gate', lock: 'force' },
    { id: 'obj', kind: 'objective', lock: 'spoof' },
  ],
  edges: [
    ['a', 'entry'],
    ['a', 'spur'],
    ['a', 'b'],
    ['b', 'obj'],
  ],
  entryId: 'entry',
  objectiveId: 'obj',
};

/** Feed one action and let him move, the way the view does. */
const act = (
  admin: ReturnType<typeof LanAdminEngine.initial>,
  verb: LanVerb,
  ok: boolean,
  at: string,
  opts?: { toolVersion?: number; mastery?: number },
) => LanAdminEngine.step(LanAdminEngine.hear(admin, verb, ok, at, opts), graph);

describe('LanAdminEngine.initial', () => {
  it('never starts on the entry or the objective', () => {
    for (let i = 0; i < 40; i += 1) {
      const a = LanAdminEngine.initial(graph, `seed-${i}`);
      expect(a.nodeId).not.toBe(graph.entryId);
      expect(a.nodeId).not.toBe(graph.objectiveId);
      expect(graph.nodes.some((n) => n.id === a.nodeId)).toBe(true);
    }
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(LanAdminEngine.initial(graph, 'x').nodeId).toBe(
      LanAdminEngine.initial(graph, 'x').nodeId,
    );
    const seen = new Set(
      Array.from({ length: 30 }, (_, i) =>
        LanAdminEngine.initial(graph, `s${i}`).nodeId,
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('starts asleep, blind, and invisible', () => {
    const a = LanAdminEngine.initial(graph, 'q');
    expect(a.state).toBe('asleep');
    expect(a.bearingNodeId).toBeNull();
    expect(LanAdminEngine.isVisible(a.state)).toBe(false);
    expect(LanAdminEngine.isHunting(a.state)).toBe(false);
  });

  it('falls back to any node on a degenerate graph rather than throwing', () => {
    const tiny: LanGraph = {
      nodes: [{ id: 'only', kind: 'entry', lock: 'none' }],
      edges: [],
      entryId: 'only',
      objectiveId: 'only',
    };
    expect(LanAdminEngine.initial(tiny, 'z').nodeId).toBe('only');
  });
});

describe('LanAdminEngine noise table', () => {
  it('covers every verb × outcome — no silent gap', () => {
    for (const v of VERBS) {
      for (const ok of [true, false]) {
        expect(VERB_NOISE[`${v}:${ok ? 'ok' : 'fail'}`]).toBeTypeOf('number');
      }
    }
  });

  it('scanning is free in both outcomes — looking around is never punished', () => {
    expect(LanAdminEngine.noiseFor('scan', true)).toBe(0);
    expect(LanAdminEngine.noiseFor('scan', false)).toBe(0);
  });

  it('force is loud whether or not it works', () => {
    expect(LanAdminEngine.noiseFor('force', true)).toBeGreaterThan(5);
    expect(LanAdminEngine.noiseFor('force', false)).toBeGreaterThan(5);
  });

  it('a clean spoof is quiet and a failed one is loud', () => {
    const ok = LanAdminEngine.noiseFor('spoof', true);
    const fail = LanAdminEngine.noiseFor('spoof', false);
    expect(ok).toBeLessThan(3);
    expect(fail).toBeGreaterThan(5);
    expect(fail).toBeGreaterThan(ok);
  });

  it('a clean spoof is quieter than a successful force', () => {
    expect(LanAdminEngine.noiseFor('spoof', true)).toBeLessThan(
      LanAdminEngine.noiseFor('force', true),
    );
  });

  it('an unknown verb makes no noise rather than throwing', () => {
    expect(LanAdminEngine.noiseFor('teleport' as LanVerb, true)).toBe(0);
  });
});

describe('LanAdminEngine.scaledNoise — kit buys silence', () => {
  it('falls monotonically as the LAN suite improves', () => {
    const levels = [undefined, 1, 2, 3, 4, 5];
    const out = levels.map((v) =>
      LanAdminEngine.scaledNoise('force', true, { toolVersion: v }),
    );
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i]!).toBeLessThanOrEqual(out[i - 1]!);
    }
    expect(out[out.length - 1]!).toBeLessThan(out[0]!);
  });

  it('no LAN tool at all is the loudest case', () => {
    const none = LanAdminEngine.scaledNoise('force', true, {});
    const v1 = LanAdminEngine.scaledNoise('force', true, { toolVersion: 1 });
    expect(none).toBeGreaterThan(v1);
  });

  it('falls monotonically with lan_infil mastery', () => {
    const out = [0, 25, 50, 75, 100].map((m) =>
      LanAdminEngine.scaledNoise('force', true, { toolVersion: 1, mastery: m }),
    );
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i]!).toBeLessThanOrEqual(out[i - 1]!);
    }
  });

  it('never rounds a loud action down to silence — a Force is always heard', () => {
    for (const v of [1, 2, 3, 4, 5, 9]) {
      for (const m of [0, 50, 100]) {
        expect(
          LanAdminEngine.scaledNoise('force', true, { toolVersion: v, mastery: m }),
        ).toBeGreaterThan(0);
        expect(
          LanAdminEngine.scaledNoise('spoof', false, { toolVersion: v, mastery: m }),
        ).toBeGreaterThan(0);
      }
    }
  });

  it('keeps a free action free at every kit level', () => {
    for (const v of [undefined, 1, 5]) {
      expect(LanAdminEngine.scaledNoise('scan', true, { toolVersion: v })).toBe(0);
    }
  });
});

describe('LanAdminEngine.hear — the ladder climbs', () => {
  it('a loud action wakes him and hands him a bearing', () => {
    const a0 = LanAdminEngine.initial(graph, 'w');
    const a1 = LanAdminEngine.hear(a0, 'force', true, 'b');
    expect(LanAdminEngine.rung(a1.state)).toBeGreaterThan(
      LanAdminEngine.rung(a0.state),
    );
    expect(a1.bearingNodeId).toBe('b');
    expect(LanAdminEngine.isVisible(a1.state)).toBe(true);
  });

  it('sustained noise reaches searching, and banks no more than the cap', () => {
    let a = LanAdminEngine.initial(graph, 'w');
    for (let i = 0; i < 20; i += 1) a = LanAdminEngine.hear(a, 'force', false, 'b');
    expect(a.state).toBe('searching');
    expect(a.suspicion).toBeLessThanOrEqual(SUSPICION_MAX);
  });

  it('derives the rung from suspicion, and never derives found_you', () => {
    for (let s = 0; s <= SUSPICION_MAX + 10; s += 1) {
      const st = LanAdminEngine.stateFor(s);
      expect(st).not.toBe('found_you');
      if (s < CURIOUS_AT) expect(st).toBe('asleep');
      else if (s < SEARCHING_AT) expect(st).toBe('curious');
      else expect(st).toBe('searching');
    }
  });

  it('never climbs INTO found_you — that rung is arrival-only', () => {
    let a = LanAdminEngine.initial(graph, 'w');
    for (let i = 0; i < 100; i += 1) {
      a = LanAdminEngine.hear(a, 'force', false, 'spur');
      expect(a.state).not.toBe('found_you');
    }
  });

  it('counts every action it is fed, loud or quiet', () => {
    let a = LanAdminEngine.initial(graph, 'w');
    a = LanAdminEngine.hear(a, 'scan', true, 'entry');
    a = LanAdminEngine.hear(a, 'force', true, 'b');
    expect(a.actions).toBe(2);
  });

  it('a quiet action still re-points nothing — the bearing only follows noise', () => {
    let a = LanAdminEngine.hear(LanAdminEngine.initial(graph, 'w'), 'force', true, 'b');
    a = LanAdminEngine.hear(a, 'scan', true, 'entry');
    expect(a.bearingNodeId).toBe('b');
  });
});

describe('LanAdminEngine.hear — the ladder decays', () => {
  it('quiet play walks him back down and finally blinds him', () => {
    let a = LanAdminEngine.initial(graph, 'w');
    for (let i = 0; i < 4; i += 1) a = LanAdminEngine.hear(a, 'force', false, 'b');
    expect(a.state).toBe('searching');
    for (let i = 0; i < 60; i += 1) a = LanAdminEngine.hear(a, 'scan', true, 'entry');
    expect(a.state).toBe('asleep');
    expect(a.bearingNodeId).toBeNull();
  });

  it('is a real two-way ladder — every rung is reachable in both directions', () => {
    const seen = new Set<AdminState>();
    let a = LanAdminEngine.initial(graph, 'w');
    for (let i = 0; i < 6; i += 1) {
      a = LanAdminEngine.hear(a, 'force', false, 'b');
      seen.add(a.state);
    }
    for (let i = 0; i < 60; i += 1) {
      a = LanAdminEngine.hear(a, 'scan', true, 'entry');
      seen.add(a.state);
    }
    expect(seen.has('curious')).toBe(true);
    expect(seen.has('searching')).toBe(true);
    expect(seen.has('asleep')).toBe(true);
  });

  it('one quiet action does not undo one loud one — shaking him off takes several', () => {
    // A first version tracked a rung plus a per-rung carry meter; the leftover
    // after a promotion was small enough that ONE quiet action put him straight
    // back to sleep. This is the regression for that.
    let a = LanAdminEngine.hear(LanAdminEngine.initial(graph, 'w'), 'force', true, 'b');
    expect(a.state).toBe('curious');
    a = LanAdminEngine.hear(a, 'scan', true, 'entry');
    expect(a.state).toBe('curious');
  });

  it('a good LAN suite means one Force does not wake him — the suite buys silence', () => {
    const loud = LanAdminEngine.hear(
      LanAdminEngine.initial(graph, 'w'), 'force', true, 'b',
    );
    expect(loud.state).toBe('curious');
    const quiet = LanAdminEngine.hear(
      LanAdminEngine.initial(graph, 'w'), 'force', true, 'b', { toolVersion: 4 },
    );
    expect(quiet.state).toBe('asleep');
    // ...but two of them still do.
    const twice = LanAdminEngine.hear(quiet, 'force', true, 'b', { toolVersion: 4 });
    expect(twice.state).toBe('curious');
  });

  it('suspicion never leaves its bounds', () => {
    let a = LanAdminEngine.initial(graph, 'w');
    for (let i = 0; i < 40; i += 1) {
      a = LanAdminEngine.hear(a, i % 3 === 0 ? 'force' : 'scan', i % 2 === 0, 'b');
      expect(a.suspicion).toBeGreaterThanOrEqual(0);
      expect(a.suspicion).toBeLessThanOrEqual(SUSPICION_MAX);
    }
  });
});

describe('LanAdminEngine labels and gates', () => {
  it('names every rung in plain words', () => {
    for (const s of ADMIN_LADDER) {
      expect(ADMIN_LABEL[s]).toBeTruthy();
    }
  });

  it('only hunts from searching upward', () => {
    expect(LanAdminEngine.isHunting('asleep')).toBe(false);
    expect(LanAdminEngine.isHunting('curious')).toBe(false);
    expect(LanAdminEngine.isHunting('searching')).toBe(true);
    expect(LanAdminEngine.isHunting('found_you')).toBe(true);
  });

  it('hides only while asleep', () => {
    expect(LanAdminEngine.isVisible('asleep')).toBe(false);
    for (const s of ['curious', 'searching', 'found_you'] as AdminState[]) {
      expect(LanAdminEngine.isVisible(s)).toBe(true);
    }
  });
});

describe('LanAdminEngine — real generated graphs', () => {
  const lanServers = WORLD_SERVERS.filter((s) => LanEngine.hasLan(s));

  it('the world actually has LAN hosts to place him on', () => {
    expect(lanServers.length).toBeGreaterThan(0);
  });

  it('places him legally on every real LAN in the world', () => {
    for (const server of lanServers) {
      for (let i = 0; i < 5; i += 1) {
        const g = LanEngine.graphFor(server, `seed-${i}`);
        const a = LanAdminEngine.initial(g, `seed-${i}`);
        expect(g.nodes.some((n) => n.id === a.nodeId)).toBe(true);
        if (g.nodes.length > 2) {
          expect(a.nodeId).not.toBe(g.entryId);
          expect(a.nodeId).not.toBe(g.objectiveId);
        }
      }
    }
  });

  it('does not move while he is not hunting', () => {
    const g = LanEngine.graphFor(lanServers[0]!, 'm');
    const a = LanAdminEngine.initial(g, 'm');
    const curious = LanAdminEngine.hear(a, 'probe', true, g.objectiveId);
    expect(LanAdminEngine.isHunting(curious.state)).toBe(false);
    expect(LanAdminEngine.step(curious, g).nodeId).toBe(curious.nodeId);
  });
});

describe('LanAdminEngine.step — adjacency', () => {
  it('only ever moves to an adjacent node', () => {
    let a = LanAdminEngine.initial(graph, 'adj');
    a = { ...a, state: 'searching', bearingNodeId: 'entry' };
    for (let i = 0; i < 10; i += 1) {
      const before = a.nodeId;
      a = LanAdminEngine.step(a, graph);
      if (a.nodeId === before) break;
      expect(LanEngine.neighbours(graph, before)).toContain(a.nodeId);
    }
  });

  it('holds still with no bearing, and once it has arrived', () => {
    const base = LanAdminEngine.initial(graph, 'hold');
    const blind = { ...base, state: 'searching' as AdminState, bearingNodeId: null };
    expect(LanAdminEngine.step(blind, graph).nodeId).toBe(blind.nodeId);
    const arrived = { ...base, state: 'searching' as AdminState, bearingNodeId: base.nodeId };
    expect(LanAdminEngine.step(arrived, graph).nodeId).toBe(base.nodeId);
  });

  it('closes the distance toward its bearing over successive actions', () => {
    let a: LanAdmin = {
      ...LanAdminEngine.initial(graph, 'close'),
      state: 'searching',
      bearingNodeId: 'entry',
    };
    const start = a.nodeId;
    for (let i = 0; i < 6; i += 1) a = LanAdminEngine.step(a, graph);
    expect(a.nodeId).toBe('entry');
    expect(start).not.toBe('entry');
  });
});

describe('LanAdminEngine.nextHopToward', () => {
  it('returns an adjacent node on a shortest path', () => {
    expect(LanAdminEngine.nextHopToward(graph, 'entry', 'obj')).toBe('a');
    expect(LanAdminEngine.nextHopToward(graph, 'a', 'obj')).toBe('b');
  });

  it('is null for the same node and for an unreachable one', () => {
    expect(LanAdminEngine.nextHopToward(graph, 'a', 'a')).toBeNull();
    expect(LanAdminEngine.nextHopToward(graph, 'a', 'nowhere')).toBeNull();
  });
});

describe('LanAdminEngine — full action loop', () => {
  it('a loud act wakes him, more of it sends him hunting, and he closes in', () => {
    let a = LanAdminEngine.initial(graph, 'loop');
    a = act(a, 'scan', true, 'entry');
    expect(a.state).toBe('asleep');
    a = act(a, 'force', true, 'entry');
    expect(a.state).toBe('curious');
    a = act(a, 'force', true, 'entry');
    expect(LanAdminEngine.isHunting(a.state)).toBe(true);
    const dist = () => {
      // hop distance from him to the bearing
      let n = a.nodeId;
      let d = 0;
      while (n !== 'entry' && d < 10) {
        n = LanAdminEngine.nextHopToward(graph, n, 'entry') ?? 'entry';
        d += 1;
      }
      return d;
    };
    const before = dist();
    a = act(a, 'force', true, 'entry');
    expect(dist()).toBeLessThanOrEqual(before);
  });
});

describe('LanAdminEngine.catches / resolveCatch', () => {
  const hunting = (nodeId: string, bearing: string): LanAdmin => ({
    state: 'searching',
    nodeId,
    bearingNodeId: bearing,
    suspicion: SEARCHING_AT,
    lastCatchAction: -1,
    actions: 4,
  });

  it('catches only when he is standing on the player and hunting', () => {
    expect(LanAdminEngine.catches(hunting('a', 'a'), 'a')).toBe(true);
    expect(LanAdminEngine.catches(hunting('b', 'a'), 'a')).toBe(false);
    const curious: LanAdmin = { ...hunting('a', 'a'), state: 'curious', suspicion: CURIOUS_AT };
    expect(LanAdminEngine.catches(curious, 'a')).toBe(false);
    const asleep: LanAdmin = { ...hunting('a', 'a'), state: 'asleep', suspicion: 0 };
    expect(LanAdminEngine.catches(asleep, 'a')).toBe(false);
  });

  it('fires once per arrival — re-rendering the view cannot double-charge it', () => {
    const a = hunting('a', 'a');
    expect(LanAdminEngine.catches(a, 'a')).toBe(true);
    const after = LanAdminEngine.resolveCatch(a, 'a');
    expect(LanAdminEngine.catches(after, 'a')).toBe(false);
    expect(LanAdminEngine.catches(after, 'a')).toBe(false);
  });

  it('a catch cools him down instead of grinding you — he loses the thread', () => {
    // Leaving him SEARCHING on your node would re-catch on every subsequent
    // action: an unescapable grinder rather than a chase.
    const after = LanAdminEngine.resolveCatch(hunting('a', 'a'), 'a');
    expect(after.state).toBe('found_you');
    expect(after.bearingNodeId).toBeNull();
    expect(after.suspicion).toBe(0);
    // …and the next action drops him out of the found_you beat.
    const next = LanAdminEngine.hear(after, 'scan', true, 'entry');
    expect(next.state).toBe('asleep');
    expect(LanAdminEngine.isHunting(next.state)).toBe(false);
  });

  it('a catch is never a fail state — he is still just an admin afterwards', () => {
    const after = LanAdminEngine.resolveCatch(hunting('a', 'a'), 'a');
    expect(LanAdminEngine.stateFor(after.suspicion)).toBe('asleep');
    // He can be provoked again, so the chase can restart.
    const provoked = LanAdminEngine.hear(after, 'force', false, 'b');
    expect(LanAdminEngine.isVisible(provoked.state)).toBe(true);
  });
});

describe('LanAdminEngine — escapability invariant', () => {
  /**
   * The load-bearing guarantee: a patient player can ALWAYS reach the objective
   * without being caught. This is the counterpart to LanEngine's guaranteed
   * entry→objective spine, and it has to be proven rather than assumed.
   *
   * The strategy under test is the one available to any player at any time:
   * SCAN is free, so before every loud action bleed the suspicion back to zero.
   * A single loud act can then never carry him to `searching`, so he never hunts
   * and never catches. If that ever stops holding, the numbers have drifted into
   * an unwinnable configuration.
   */
  const walkPatiently = (server: (typeof WORLD_SERVERS)[number], seed: string) => {
    const g = LanEngine.graphFor(server, seed);
    let state = LanEngine.initialState(g);
    let admin = LanAdminEngine.initial(g, seed);
    let caught = 0;
    let sawSearching = 0;

    const feed = (verb: LanVerb, ok: boolean, at: string) => {
      admin = LanAdminEngine.hear(admin, verb, ok, at);
      admin = LanAdminEngine.step(admin, g);
      if (LanAdminEngine.isHunting(admin.state)) sawSearching += 1;
      const pos = state.breached[state.breached.length - 1] ?? g.entryId;
      if (LanAdminEngine.catches(admin, pos)) {
        caught += 1;
        admin = LanAdminEngine.resolveCatch(admin, pos);
      }
    };

    // The spine is entry → g1 … gN → core and carries no honeypots.
    const spine = [
      ...g.nodes.filter((n) => n.kind === 'gate').map((n) => n.id),
      g.objectiveId,
    ];

    for (const id of spine) {
      // Bleed him fully cold first — free, and always available.
      while (admin.suspicion > 0) {
        const pos = state.breached[state.breached.length - 1] ?? g.entryId;
        feed('scan', true, pos);
      }
      // Reveal + identify, then use the verb the lock actually wants.
      const from = state.breached[state.breached.length - 1] ?? g.entryId;
      let r = LanEngine.applyAction(state, { verb: 'scan', nodeId: from });
      if (r.ok) state = r.state;
      feed('scan', true, from);

      r = LanEngine.applyAction(state, { verb: 'probe', nodeId: id });
      if (r.ok) state = r.state;
      feed('probe', true, id);

      const node = g.nodes.find((n) => n.id === id)!;
      const verb: LanVerb = node.lock === 'force' ? 'force' : 'spoof';
      while (admin.suspicion > 0) feed('scan', true, from);
      r = LanEngine.applyAction(state, { verb, nodeId: id });
      if (r.ok) state = r.state;
      feed(verb, !r.spiked, id);
    }

    return { reached: state.objectiveReached, caught, sawSearching };
  };

  const lanServers = WORLD_SERVERS.filter((s) => LanEngine.hasLan(s));

  it('a patient player reaches the objective uncaught on every LAN, over 40 seeds', () => {
    let runs = 0;
    for (const server of lanServers) {
      for (let i = 0; i < 40; i += 1) {
        const out = walkPatiently(server, `esc-${i}`);
        expect(out.reached).toBe(true);
        expect(out.caught).toBe(0);
        expect(out.sawSearching).toBe(0);
        runs += 1;
      }
    }
    expect(runs).toBeGreaterThanOrEqual(40);
  });

  it('holds across every security level, not just the ones the world happens to have', () => {
    const base = lanServers[0]!;
    for (const securityLevel of [1, 2, 3, 4, 5] as const) {
      const out = walkPatiently({ ...base, securityLevel }, 'sec');
      expect(out.reached).toBe(true);
      expect(out.caught).toBe(0);
    }
  });

  it('but an impatient player DOES get caught — the mechanic has teeth', () => {
    const g = LanEngine.graphFor(lanServers[0]!, 'greedy');
    let admin = LanAdminEngine.initial(g, 'greedy');
    let caught = 0;
    for (let i = 0; i < 40; i += 1) {
      admin = LanAdminEngine.hear(admin, 'force', false, g.entryId);
      admin = LanAdminEngine.step(admin, g);
      if (LanAdminEngine.catches(admin, g.entryId)) {
        caught += 1;
        admin = LanAdminEngine.resolveCatch(admin, g.entryId);
      }
    }
    expect(caught).toBeGreaterThan(0);
  });
});
