import type { Faction, Mission, MissionType } from '../types/game';
import type { SecurityLevel, WorldServer } from '../types/network';
import { SECTOR_META } from '../types/sector';
import { ArchetypeEngine } from './ArchetypeEngine';
import { weightFor } from '../data/missionCurriculum';
import { getPopulation } from './IdentityEngine';
import type { Population } from '../types/identity';
import { hashString } from './rng';
import { RIVAL_MIN_SECURITY } from './RivalEngine';

const FRAME_CHARGES = [
  'High-tech fraud',
  'Unauthorised systems access',
  'Willful destruction of data',
  'Wire fraud',
];

/** A stable synthetic "IP" standing in for an identity, used as the frame decoy
 *  so the falsified log and the completion check agree on who's pinned. */
export function decoyIpFor(identityId: string): string {
  const h = hashString(identityId);
  return `198.18.${h % 200}.${(h >> 8) % 254}`;
}

export class MissionEngine {
  static getAvailableMissions(
    allMissions: Mission[],
    rating: number,
    factionSet = false,
  ): Mission[] {
    const tier = MissionEngine.tierForRating(rating);
    return allMissions.filter((m) => {
      if (m.completed || m.failed) return false;
      // A bounty on the player ignores the tier gate entirely. It is not work
      // being offered to them — it is a consequence being announced — and
      // hiding it because a sec-5 bank posted it would suppress the warning
      // exactly when it matters most.
      if (m.bounty) return true;
      // The S1 finale gates behind both rating ≥ 50 and any faction choice.
      if (m.id === 'm-S1-finale') {
        return rating >= 50 && factionSet;
      }
      return m.securityLevel <= tier;
    });
  }

  /**
   * Tier curve — the player can see tier-1 trainer jobs at boot, then
   * unlocks a new tier every 8 rep: tier = floor(rating/8)+1, clamped 1..5.
   *
   *   rating  0..7  → tier 1   (trainer)
   *   rating  8..15 → tier 2
   *   rating 16..23 → tier 3
   *   rating 24..31 → tier 4
   *   rating 32+    → tier 5
   */
  static tierForRating(rating: number): number {
    return Math.min(5, Math.max(1, Math.floor(rating / 8) + 1));
  }

  static getSpeedBonus(elapsedTicks: number): number {
    if (elapsedTicks < 50) return 1.5;
    if (elapsedTicks < 100) return 1.2;
    return 1.0;
  }

  static generateNewsHeadline(
    type: MissionType,
    targetServer: WorldServer | undefined,
  ): string {
    const owner = targetServer?.owner ?? 'unknown target';
    const templates: Record<MissionType, string[]> = {
      steal_file: [
        `Security breach reported at ${owner}`,
        `Data theft suspected at ${owner} — investigation underway`,
      ],
      delete_record: [
        `Records found missing from ${owner} systems`,
        `${owner} reports data anomaly`,
      ],
      bank_transfer: [
        `Unauthorized transfer detected at ${owner}`,
        `${owner} freezes accounts after suspicious activity`,
      ],
      plant_evidence: [
        `${owner} executive under investigation`,
        `Leaked files implicate ${owner} in scandal`,
      ],
      sabotage: [
        `${owner} systems offline after suspected attack`,
        `Major outage hits ${owner}`,
      ],
      trace_hacker: [
        `Anonymous hacker identified and reported`,
        `Cyber-criminal turned in to authorities`,
      ],
      phish: [
        `${owner} warns staff of targeted phishing`,
        `Credential-theft campaign hits ${owner}`,
      ],
      lan_infil: [
        `${owner} internal network breached — mainframe compromised`,
        `${owner} confirms deep intrusion into core systems`,
      ],
      trace_transfer: [
        `Financial-forensics probe follows a suspicious transfer`,
        `Anonymous dossier links a laundered transfer to a named account`,
      ],
      clear_record: [
        `Criminal Database audit finds records quietly expunged`,
        `Convictions vanish from the Global Criminal Database`,
      ],
      boost_transcript: [
        `Academic Registry flags anomalous grade revisions`,
        `Qualifications appear on a record that never earned them`,
      ],
      mark_deceased: [
        `Civil Registry error declares a living person dead`,
        `Identity marked deceased in a suspected records intrusion`,
      ],
      resurrect: [
        `A "deceased" citizen reappears in the Civil Registry`,
        `Death record reversed in a Civil Registry tamper`,
      ],
      frame_user: [
        `Innocent named in fabricated intrusion — arrest imminent`,
        `Planted evidence and forged logs implicate the wrong person`,
      ],
    };
    const options = templates[type];
    return options[Math.floor(Math.random() * options.length)] ?? `Incident at ${owner}`;
  }

  /**
   * Map a mission type to the AccessTerminal action label the player must click.
   */
  static getRequiredAction(type: MissionType): string {
    return {
      steal_file: 'COPY FILE',
      delete_record: 'DELETE RECORD',
      plant_evidence: 'PLANT DATA',
      bank_transfer: 'TRANSFER FUNDS',
      sabotage: 'SABOTAGE',
      trace_hacker: 'TRACE SOURCE',
      // Phishing never runs through the AccessTerminal — resolved in the
      // social-engineering overlay — but the mapping stays exhaustive.
      phish: 'PHISH STAFF',
      // LAN infiltration resolves in the LanView (internal-network overlay).
      lan_infil: 'REACH MAINFRAME',
      // trace_transfer is read-and-deliver (financial forensics), not an
      // AccessTerminal verb — the mapping stays exhaustive.
      trace_transfer: 'TRACE TRANSFER',
      // Record-edit verbs resolve with a confirm on the matching registry host.
      clear_record: 'CLEAR RECORD',
      boost_transcript: 'EDIT TRANSCRIPT',
      mark_deceased: 'MARK DECEASED',
      resurrect: 'RESTORE IDENTITY',
      // Two-key frame: plant the conviction on the Criminal DB, falsify the log
      // on the crime host (LogForge). No single AccessTerminal verb.
      frame_user: 'PLANT CONVICTION',
    }[type];
  }

  /**
   * Negotiation — reputation buys better terms before you accept (Uplink's
   * Contact screen). Each choice rolls against `chance = base + rating·step`
   * (clamped), so higher rating means better odds, and "all up front" is the
   * hardest ask. Pure: the caller supplies the rng and applies the outcome.
   *
   *   more → raise reward to `maxpayment`
   *   half → pay half of reward up front (rest on completion)
   *   all  → pay the whole reward up front
   */
  static negotiate(
    mission: Mission,
    rating: number,
    choice: 'more' | 'half' | 'all',
    rng: () => number = Math.random,
  ): { success: boolean; reward: number; upfrontPaid: number } {
    const base = { more: 50, half: 30, all: 10 }[choice];
    const step = { more: 0.8, half: 0.9, all: 0.9 }[choice];
    const cap = { more: 95, half: 92, all: 88 }[choice];
    const chance = Math.max(2, Math.min(cap, base + rating * step));
    const success = rng() * 100 < chance;
    let reward = mission.reward;
    let upfrontPaid = mission.upfrontPaid ?? 0;
    if (success) {
      // Hand-authored contracts may not carry a ceiling — derive one so every
      // contract is negotiable for more money.
      if (choice === 'more') reward = mission.maxpayment ?? Math.round(mission.reward * 1.15);
      else if (choice === 'half') upfrontPaid = Math.round(reward / 2);
      else upfrontPaid = reward;
    }
    return { success, reward, upfrontPaid };
  }

  /**
   * Pick a mission verb from the sector-allowed set, weighted by the curriculum
   * for this tier (data/missionCurriculum). A zero-weight verb can't spawn at
   * this tier; if every candidate is zero-weight (shouldn't happen with the
   * shipped table) it falls back to a uniform pick so the board never stalls.
   * `rng` defaults to Math.random so generateProcgen keeps its existing
   * behaviour; tests pass a seeded generator.
   */
  static pickWeightedType(
    candidates: MissionType[],
    tier: number,
    rng: () => number = Math.random,
  ): MissionType {
    const weights = candidates.map((t) => weightFor(t, tier));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return candidates[Math.floor(rng() * candidates.length)]!;
    let roll = rng() * total;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i]!;
      if (roll < 0) return candidates[i]!;
    }
    return candidates[candidates.length - 1]!;
  }

  /**
   * A financial-forensics contract built from the identity graph's back-dated
   * transaction history: a named payer made an outbound transfer; the player
   * reads the account, finds the receiver, and delivers the receiver's record.
   * The target host is the payer's bank (a real, reachable box). Returns null
   * when the population has no traceable transfer, or the payer's bank isn't in
   * the world. `pop` is injectable for tests; defaults to the live population.
   */
  static generateTraceTransfer(opts: {
    rating: number;
    world: WorldServer[];
    excludeIds: Set<string>;
    tick: number;
    pop?: Population;
  }): Mission | null {
    const pop = opts.pop ?? getPopulation();
    const worldIds = new Set(opts.world.map((s) => s.id));
    // A payer with a real outbound transfer whose bank is a reachable host.
    for (const payer of pop.identities) {
      const fin = pop.financial(payer.id);
      if (!fin) continue;
      const bank = opts.world.find((s) => s.id === fin.bankServerId);
      if (!bank || opts.excludeIds.has(bank.id)) continue;
      const out = fin.history.find(
        (t) => t.direction === 'to' && pop.byId.has(t.counterpartyId),
      );
      if (!out) continue;
      const receiver = pop.byId.get(out.counterpartyId)!;
      // The receiver's record must be reachable too (its bank in-world), or the
      // job is unsolvable — skip to the next candidate.
      const receiverBank = pop.financial(receiver.id)?.bankServerId;
      if (!receiverBank || !worldIds.has(receiverBank)) continue;

      const reward = Math.round(
        (1200 + bank.securityLevel * 1600 + Math.random() * 500) * 1.1,
      );
      return {
        id: `mp-${opts.tick}-${Math.random().toString(36).slice(2, 7)}`,
        title: `Trace ${payer.name}'s transfer`,
        employer:
          EMPLOYERS_BY_FACTION.independent[
            Math.floor(Math.random() * EMPLOYERS_BY_FACTION.independent.length)
          ]!,
        description: `${payer.name} moved money out of an account on ${bank.name} (${bank.ip}). Read the account's transfer history, identify who received it, then deliver that person's record. Follow the money.`,
        targetServerId: bank.id,
        type: 'trace_transfer',
        reward,
        reputationGain: Math.max(3, bank.securityLevel * 4),
        securityLevel: bank.securityLevel,
        deadline: null,
        completed: false,
        failed: false,
        accepted: false,
        faction: 'independent',
        maxpayment: Math.round(reward * 1.15),
        traceTarget: {
          receiverId: receiver.id,
          receiverName: receiver.name,
          payerName: payer.name,
        },
      };
    }
    return null;
  }

  /**
   * A record-edit contract (#169): help a client by altering an identity record
   * on the matching global-database registry. The subject is selected from the
   * identity graph so the job always makes sense (a clear-record targets someone
   * who actually has convictions). Returns null if no valid subject exists or the
   * needed registry isn't in the world. `pop` injectable for tests.
   */
  static generateRecordEdit(opts: {
    rating: number;
    world: WorldServer[];
    tick: number;
    pop?: Population;
  }): Mission | null {
    const pop = opts.pop ?? getPopulation();
    const worldIds = new Set(opts.world.map((s) => s.id));
    // Verb → (precondition query, registry host, overlay field/value).
    const specs: {
      type: MissionType;
      query: string;
      registry: string;
      field: string;
      value: string | number;
    }[] = [
      { type: 'clear_record', query: 'convictions ! None', registry: 'db-criminal', field: 'criminal.cleared', value: 1 },
      { type: 'boost_transcript', query: 'degree = 1 ; degreeClass ! 1', registry: 'db-academic', field: 'academic.degreeClass', value: '1st' },
      { type: 'mark_deceased', query: 'status ! deceased', registry: 'db-civil', field: 'civil.deceased', value: 1 },
      { type: 'resurrect', query: 'status = deceased', registry: 'db-civil', field: 'civil.status', value: 'employed' },
    ];
    // Try verbs in a rotated order so the board isn't monotone.
    const order = [...specs].sort(() => Math.random() - 0.5);
    for (const spec of order) {
      if (!worldIds.has(spec.registry)) continue;
      const registry = opts.world.find((s) => s.id === spec.registry)!;
      const matches = pop.query(spec.query);
      if (matches.length === 0) continue;
      const subject = matches[Math.floor(Math.random() * matches.length)]!;
      const reward = Math.round(1000 + registry.securityLevel * 1500 + Math.random() * 500);
      return {
        id: `mp-${opts.tick}-${Math.random().toString(36).slice(2, 7)}`,
        title: buildTitle(spec.type, registry),
        employer:
          EMPLOYERS_BY_FACTION.independent[
            Math.floor(Math.random() * EMPLOYERS_BY_FACTION.independent.length)
          ]!,
        description: `${buildDesc(spec.type, registry)}\n\nSubject: ${subject.name}.`,
        targetServerId: registry.id,
        type: spec.type,
        reward,
        reputationGain: Math.max(3, registry.securityLevel * 4),
        securityLevel: registry.securityLevel,
        deadline: null,
        completed: false,
        failed: false,
        accepted: false,
        faction: 'independent',
        maxpayment: Math.round(reward * 1.15),
        recordEdit: {
          identityId: subject.id,
          subjectName: subject.name,
          registryServerId: registry.id,
          field: spec.field,
          value: spec.value,
        },
      };
    }
    return null;
  }

  /**
   * The anti-tollbooth flagship (#171): frame a clean, living innocent. The
   * contract names them + a crime host; completion is a two-key check (a planted
   * conviction on the Criminal DB AND a falsified log pinning them on the crime
   * host — see gameStore.tryCompleteFrame). Needs the Criminal DB in-world and a
   * plausible crime scene. `pop` injectable for tests.
   */
  static generateFrameUser(opts: {
    rating: number;
    world: WorldServer[];
    tick: number;
    pop?: Population;
  }): Mission | null {
    const pop = opts.pop ?? getPopulation();
    const worldIds = new Set(opts.world.map((s) => s.id));
    if (!worldIds.has('db-criminal')) return null; // no registry to plant on
    // A crime scene: a real org host, not a registry or your gateway.
    const crimeServer = opts.world.find(
      (s) =>
        s.type !== 'gateway' &&
        !s.recordDb &&
        s.securityLevel >= 2 &&
        (s.type === 'corporate' || s.type === 'bank' || s.type === 'government'),
    );
    if (!crimeServer) return null;
    // A clean, living innocent — framing someone who's already dirty isn't a frame.
    const innocents = pop.query('convictions = None ; status ! deceased');
    if (innocents.length === 0) return null;
    const innocent = innocents[Math.floor(Math.random() * innocents.length)]!;
    const charge = FRAME_CHARGES[Math.floor(Math.random() * FRAME_CHARGES.length)]!;
    const reward = Math.round(2200 * crimeServer.securityLevel + Math.random() * 1000);
    return {
      id: `mp-${opts.tick}-${Math.random().toString(36).slice(2, 7)}`,
      title: buildTitle('frame_user', crimeServer),
      employer:
        EMPLOYERS_BY_FACTION.independent[
          Math.floor(Math.random() * EMPLOYERS_BY_FACTION.independent.length)
        ]!,
      description: `${buildDesc('frame_user', crimeServer)}\n\nSubject to frame: ${innocent.name}. Charge: ${charge}.`,
      targetServerId: crimeServer.id,
      type: 'frame_user',
      reward,
      reputationGain: Math.max(6, crimeServer.securityLevel * 5),
      securityLevel: crimeServer.securityLevel,
      deadline: null,
      completed: false,
      failed: false,
      accepted: false,
      faction: 'independent',
      maxpayment: Math.round(reward * 1.15),
      frameTarget: {
        identityId: innocent.id,
        subjectName: innocent.name,
        crimeServerId: crimeServer.id,
        charge,
        decoyIp: decoyIpFor(innocent.id),
      },
    };
  }

  /**
   * Generate one procedural contract targeting a fresh server at tier ≤ rating.
   * Returns null when no suitable server exists (e.g. world is empty).
   */
  static generateProcgen(opts: {
    rating: number;
    world: WorldServer[];
    excludeIds: Set<string>;
    tick: number;
  }): Mission | null {
    const tier = MissionEngine.tierForRating(opts.rating);
    const minTier = Math.max(1, tier - 1);
    const candidates = opts.world.filter(
      (s) =>
        s.type !== 'gateway' &&
        s.securityLevel >= minTier &&
        s.securityLevel <= tier &&
        !opts.excludeIds.has(s.id),
    );
    if (candidates.length === 0) return null;
    const target =
      candidates[Math.floor(Math.random() * candidates.length)]!;

    // The target's personality gates approaches and scales the payout.
    const archetype = ArchetypeEngine.profileFor(target);

    // LAN infiltration only makes sense on a target that actually opens into a
    // LAN — decided by its archetype (Maze), not its raw security level. Drop it
    // from the pool for every other target so a contract never advertises an
    // approach the target doesn't support.
    const typesBySector = TYPES_BY_SECTOR_KEY(target.sector).filter(
      (t) => t !== 'lan_infil' || archetype.hasLan,
    );
    // Weight the verb by the tier curriculum instead of a uniform pick, so the
    // early game teaches steal/read and the nasty/lucrative verbs ramp in.
    const type = MissionEngine.pickWeightedType(typesBySector, tier);

    const baseReward =
      400 + target.securityLevel * 1800 + Math.round(Math.random() * 600);
    const typeAdjusted =
      type === 'bank_transfer' || type === 'sabotage' || type === 'lan_infil'
        ? Math.round(baseReward * 1.4)
        : baseReward;
    // Archetype scales the cash: a Fortress pays the most, a Legacy (info-yield)
    // box pays a trickle — its real payoff is the lead it drops (#64).
    const reward = Math.round(typeAdjusted * archetype.cashMultiplier);

    const repGain = Math.max(2, target.securityLevel * 4);

    const employer =
      EMPLOYERS_BY_FACTION[
        FACTIONS[Math.floor(Math.random() * FACTIONS.length)]!
      ][Math.floor(Math.random() * 3)]!;

    const faction: Faction = pickFaction(opts.rating);

    const title = buildTitle(type, target);
    const description = buildDesc(type, target);

    return {
      id: `mp-${opts.tick}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      employer,
      description,
      targetServerId: target.id,
      type,
      reward,
      reputationGain: repGain,
      securityLevel: target.securityLevel as SecurityLevel,
      deadline: null,
      completed: false,
      failed: false,
      accepted: false,
      faction,
      // Negotiation ceiling — a "more money" ask can lift the reward to here.
      maxpayment: Math.round(reward * 1.15),
      // Uplink's npcpriority: the jobs other operators go for first are the ones
      // that pay well for the risk. Deterministic per (target, tick) so the board
      // does not re-shuffle its markings under the player.
      contested:
        target.securityLevel >= RIVAL_MIN_SECURITY &&
        hashString(`${target.id}:${opts.tick}:contested`) % 100 < 35,
    };
  }
}

const FACTIONS = ['independent', 'helix', 'vance', 'independent', 'independent'] as const;

function pickFaction(rating: number): Faction {
  if (rating < 10) return 'independent';
  return FACTIONS[Math.floor(Math.random() * FACTIONS.length)]!;
}

const EMPLOYERS_BY_FACTION: Record<Faction, string[]> = {
  independent: ['Anonymous Broker', 'Independent Fence', 'darknet://anonymous'],
  helix: ['HELIX Industries', 'HELIX R&D Cell', 'HELIX Acquisitions'],
  vance: ['VANCE Corporation', 'VANCE Legal Office', 'VANCE Strategy'],
  neutral: ['Anonymous Cell', 'unknown', '[REDACTED]'],
};

/**
 * Mission-type whitelist per server sector — keeps procgen briefings on-theme
 * (you don't plant evidence on a darknet relay).
 */
function TYPES_BY_SECTOR_KEY(sector: string): MissionType[] {
  switch (sector) {
    // NB: 'lan_infil' is offered broadly but generateProcgen only keeps it for
    // high-security (sec ≥ 4) targets — the only ones that open into a LAN.
    case 'finance':
    case 'crypto':
      return ['steal_file', 'bank_transfer', 'plant_evidence', 'delete_record', 'phish', 'lan_infil'];
    case 'biotech':
    case 'research':
      return ['steal_file', 'plant_evidence', 'sabotage', 'phish', 'lan_infil'];
    case 'insurance':
      return ['steal_file', 'plant_evidence', 'delete_record', 'phish'];
    case 'energy':
    case 'defense':
      return ['sabotage', 'steal_file', 'plant_evidence', 'lan_infil'];
    case 'logistics':
      return ['steal_file', 'sabotage', 'delete_record', 'phish'];
    case 'media':
      return ['plant_evidence', 'delete_record', 'steal_file', 'phish'];
    case 'civic':
      return ['delete_record', 'plant_evidence', 'steal_file', 'phish', 'lan_infil'];
    case 'underground':
      return ['trace_hacker', 'steal_file'];
    case 'core':
    default:
      return ['steal_file', 'delete_record', 'phish', 'lan_infil'];
  }
}

function buildTitle(type: MissionType, server: WorldServer): string {
  const sectorLabel = SECTOR_META[server.sector].label.toLowerCase();
  switch (type) {
    case 'steal_file':
      return `Exfiltrate ${sectorLabel} dossier from ${server.owner}`;
    case 'delete_record':
      return `Scrub ${sectorLabel} record at ${server.owner}`;
    case 'plant_evidence':
      return `Plant evidence on ${server.owner} ${sectorLabel} board`;
    case 'bank_transfer':
      return `Drain dormant ${sectorLabel} account at ${server.owner}`;
    case 'sabotage':
      return `Crash ${server.owner} ${sectorLabel} systems`;
    case 'trace_hacker':
      return `Trace anonymous handle via ${server.owner}`;
    case 'phish':
      return `Phish ${server.owner} staff for ${sectorLabel} credentials`;
    case 'lan_infil':
      return `Infiltrate ${server.owner}'s internal ${sectorLabel} network`;
    case 'trace_transfer':
      return `Trace a laundered transfer through ${server.owner}`;
    case 'clear_record':
      return `Wipe a criminal record on ${server.owner}`;
    case 'boost_transcript':
      return `Upgrade a client's transcript on ${server.owner}`;
    case 'mark_deceased':
      return `Erase an identity on ${server.owner}`;
    case 'resurrect':
      return `Revive a dead identity on ${server.owner}`;
    case 'frame_user':
      return `Frame an innocent for a crime at ${server.owner}`;
  }
}

function buildDesc(type: MissionType, server: WorldServer): string {
  const sectorBlurb = SECTOR_META[server.sector].blurb;
  switch (type) {
    case 'steal_file':
      return `Target ${server.name} (${server.ip}). Sector: ${sectorBlurb}. Copy the file, scrub your hops, stay clean.`;
    case 'delete_record':
      return `Server ${server.name} stores ${sectorBlurb}. Delete the flagged record. No traces.`;
    case 'plant_evidence':
      return `Place a forged dossier inside ${server.name}'s ${sectorBlurb} share. Regulators do the rest.`;
    case 'bank_transfer':
      return `Move funds out of a target account on ${server.name}. Launder through three mule wallets minimum.`;
    case 'sabotage':
      return `Crash a service on ${server.name}. Cover story: hardware failure. Expected downtime measured in days.`;
    case 'trace_hacker':
      return `Backtrace a rival hacker's bounce route through ${server.name}. Drop the trail anonymously.`;
    case 'phish':
      return `Social-engineer a staffer at ${server.name} (${server.ip}). Read the mark, land a lure, walk away with credentials — no packets, no trace.`;
    case 'lan_infil':
      return `Get inside ${server.name} (${server.ip}) and go deep. Past auth it opens into an internal network — scan, probe, and force/spoof your way to the mainframe.`;
    case 'trace_transfer':
      return `Follow the money out of ${server.name}. Read the account's transfers, find who received it, and deliver the recipient's record.`;
    case 'clear_record':
      return `Break into ${server.name} and wipe the named subject's convictions. They walk clean.`;
    case 'boost_transcript':
      return `Break into ${server.name} and lift the named subject's degree to a first. No one checks twice.`;
    case 'mark_deceased':
      return `Break into ${server.name} and flag the named subject deceased. Erase them, on paper.`;
    case 'resurrect':
      return `Break into ${server.name} and restore a "deceased" identity to the living. Part of building a new person.`;
    case 'frame_user':
      return `Set someone up. Commit a crime on ${server.name} and falsify the log (LogForge) to pin it on the named subject, then plant a matching conviction on the Global Criminal Database. Both, or nothing.`;
  }
}
