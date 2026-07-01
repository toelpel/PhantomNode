import type { WorldServer } from '../types/network';
import type {
  Lure,
  PhishChannel,
  PhishOutcome,
  PhishPretext,
  PhishUrgency,
  TargetProfile,
} from '../types/phishing';
import { mulberry32, hashString } from './rng';

/**
 * Pure social-engineering engine. Deterministic + seeded like FileSystemEngine;
 * no React, no store access. Consumers pass in state (profile, lure, mastery)
 * and get scores/outcomes back.
 *
 * S1 scope: single-dimension lures (`pretext`) + binary outcome. The scoring
 * shape already accounts for the S2 dimensions (channel/urgency) so later
 * slices only widen it, and mastery only widens the success band (never a skip),
 * mirroring MasteryEngine.
 */

type Rng = () => number;

const MARK_FIRST = [
  'Adaeze', 'Bo', 'Cira', 'Dov', 'Esme', 'Finn', 'Gita', 'Halcyon',
  'Ivo', 'Juno', 'Kade', 'Lior', 'Mira', 'Nils', 'Ova', 'Pax',
];
const MARK_LAST = [
  'Aaltonen', 'Beck', 'Cruz', 'Devos', 'Engel', 'Frei', 'Gunn', 'Haas',
  'Ito', 'Jansen', 'Koll', 'Laurent', 'Mehta', 'Novak', 'Osei', 'Park',
];

/** Role → the pretext that lands. The role is the clue shown to the player. */
const ROLES: Array<{ role: string; pretext: PhishPretext }> = [
  { role: 'IT Administrator', pretext: 'it_support' },
  { role: 'Accounts Payable', pretext: 'vendor_invoice' },
  { role: 'Executive Assistant', pretext: 'exec_request' },
  { role: 'HR Recruiter', pretext: 'recruiter' },
];

const CHANNELS: PhishChannel[] = ['email', 'voip', 'sms'];
const URGENCIES: PhishUrgency[] = ['low', 'med', 'high'];

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export const PhishingEngine = {
  /**
   * The person behind a server. Deterministic per (server.id, seed): the same
   * contract always faces the same mark, stable across save/load.
   */
  profileFor(server: WorldServer, seed: string): TargetProfile {
    const rng = mulberry32(hashString(`${server.id}:${seed}`) ^ 0x9e3779b9);
    const mark = `${pick(rng, MARK_FIRST)} ${pick(rng, MARK_LAST)}`;
    const roleDef = pick(rng, ROLES);
    return {
      serverId: server.id,
      mark,
      role: roleDef.role,
      bestPretext: roleDef.pretext,
      bestChannel: pick(rng, CHANNELS),
      bestUrgency: pick(rng, URGENCIES),
      // Higher-security orgs train their people — warier marks.
      wariness: clamp01(server.securityLevel / 5),
    };
  },

  /**
   * Score a lure against a profile, 0..1. S1 weights `pretext` (the only
   * dimension a lure must carry); optional channel/urgency nudge the score when
   * present so S2 can lean on them without changing this contract. A wary mark
   * subtracts from every score.
   */
  evaluateLure(profile: TargetProfile, lure: Lure): number {
    let score = lure.pretext === profile.bestPretext ? 1 : 0.2;
    if (lure.channel) score += lure.channel === profile.bestChannel ? 0.15 : -0.1;
    if (lure.urgency) score += lure.urgency === profile.bestUrgency ? 0.1 : -0.05;
    // Over-urgency is a classic tell — high urgency on a calm mark hurts.
    if (lure.urgency === 'high' && profile.bestUrgency !== 'high') score -= 0.1;
    score -= profile.wariness * 0.4;
    return clamp01(score);
  },

  /**
   * Turn a score into an outcome. S1 is binary (fail | full). Mastery widens
   * the success band by lowering the threshold — it never guarantees a pass
   * (a hopeless lure at max mastery still fails), consistent with the M4
   * mastery rework. Quality tiers (partial) arrive in S3.
   */
  outcomeFor(score: number, mastery = 0): PhishOutcome {
    const widen = clamp01(mastery / 100) * 0.15;
    const threshold = 0.5 - widen;
    return score >= threshold
      ? { tier: 'full', quality: 1 }
      : { tier: 'fail', quality: 0 };
  },

  /**
   * How many auth (password) slots a credential of the given quality pre-solves
   * out of `slotCount`. Full quality (1) pre-solves all → auth auto-passes;
   * quality 0 pre-solves none. Pure + clamped; graded tiers exercised in S3.
   */
  authPreSolve(quality: number, slotCount: number): number {
    return Math.max(0, Math.min(slotCount, Math.round(clamp01(quality) * slotCount)));
  },
};
