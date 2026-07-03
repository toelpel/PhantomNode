import { describe, it, expect } from 'vitest';
import { LeadEngine } from './LeadEngine';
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

const source = makeServer({ id: 'src', connections: ['nbr', 'far'] });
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
});
