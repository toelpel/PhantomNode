import type { WorldServer } from '../types/network';
import type {
  Lure,
  PhishChannel,
  PhishImpersonate,
  PhishOutcome,
  PhishPretext,
  PhishUrgency,
  TargetProfile,
} from '../types/phishing';
import { mulberry32, hashString } from './rng';
import { ArchetypeEngine } from './ArchetypeEngine';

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

/** The sender that is internally coherent with a given pretext. */
const IMPERSONATE_FOR: Record<PhishPretext, PhishImpersonate> = {
  it_support: 'internal_it',
  vendor_invoice: 'vendor',
  exec_request: 'ceo_office',
  recruiter: 'recruiter_ext',
};

const CHANNEL_TELL: Record<PhishChannel, string> = {
  email: 'lives in their inbox — reads every mail',
  voip: 'prefers a phone call to email',
  sms: 'always glued to their phone',
};
const URGENCY_TELL: Record<PhishUrgency, string> = {
  low: 'cautious — double-checks before acting',
  med: 'steady, businesslike pace',
  high: 'moves fast under a deadline',
};

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * How long a phished credential stays warm before the maintainer rotates it.
 * Generous by design — phishing stays a valid unhurried planning tool within
 * this window (nudge, not whip); it only bites if you truly sit on the intel.
 */
export const CREDENTIAL_ROTATE_TICKS = 400;

/**
 * Score bonus when the player holds carrier intel (a pulled `telecom` record —
 * number + movement trail) on the mark. Knowing where the target physically is
 * and their real number makes a lure land materially harder, lifting the graded
 * credential tier. Additive on the lure score, like a matched tell.
 */
export const CARRIER_INTEL_BONUS = 0.15;

export const PhishingEngine = {
  /** Is this credential still warm (not yet rotated)? Absent clock → always. */
  credentialFresh(cred: { rotatesAtTick?: number }, tick: number): boolean {
    return cred.rotatesAtTick == null || tick < cred.rotatesAtTick;
  },

  /**
   * The person behind a server. Deterministic per (server.id, seed): the same
   * contract always faces the same mark, stable across save/load.
   */
  profileFor(server: WorldServer, seed: string): TargetProfile {
    const rng = mulberry32(hashString(`${server.id}:${seed}`) ^ 0x9e3779b9);
    const mark = `${pick(rng, MARK_FIRST)} ${pick(rng, MARK_LAST)}`;
    const roleDef = pick(rng, ROLES);
    const bestChannel = pick(rng, CHANNELS);
    const bestUrgency = pick(rng, URGENCIES);
    return {
      serverId: server.id,
      mark,
      role: roleDef.role,
      bestPretext: roleDef.pretext,
      bestChannel,
      bestUrgency,
      bestImpersonate: IMPERSONATE_FOR[roleDef.pretext],
      tells: [CHANNEL_TELL[bestChannel], URGENCY_TELL[bestUrgency]],
      // The mark's guard is set by the target's archetype, not its raw security
      // level. A Fortress (phish-first is the smart play against its hard front
      // door) keeps a workable — never maxed — mark even at max security; an
      // Adaptive org's people are the wariest; a Legacy box is a soft touch.
      wariness: clamp01(ArchetypeEngine.profileFor(server).phishWariness),
    };
  },

  /**
   * Score a lure against a profile, 0..1. `pretext` is the primary lever; the
   * other dimensions add up when they match the mark's tells, and there's a
   * *coherence* term rewarding an impersonated sender that fits the pretext
   * (a "CEO office" note behind an exec request reads true; behind a vendor
   * invoice it doesn't). Missing dimensions simply don't contribute. A wary
   * mark subtracts from every score. A fully-correct, coherent lure clears even
   * a mil-grade mark; pretext alone usually won't.
   */
  evaluateLure(
    profile: TargetProfile,
    lure: Lure,
    flaggedPretext = false,
    carrierIntel = false,
  ): number {
    let score = lure.pretext === profile.bestPretext ? 0.5 : 0.05;
    if (lure.channel) score += lure.channel === profile.bestChannel ? 0.15 : -0.08;
    if (lure.urgency) score += lure.urgency === profile.bestUrgency ? 0.12 : -0.05;
    // Over-urgency is a classic tell — high urgency on a calm mark hurts.
    if (lure.urgency === 'high' && profile.bestUrgency !== 'high') score -= 0.1;
    if (lure.impersonate) {
      score += lure.impersonate === profile.bestImpersonate ? 0.13 : -0.05;
      // Coherence: does the impersonated sender fit the chosen pretext?
      score += lure.impersonate === IMPERSONATE_FOR[lure.pretext] ? 0.1 : -0.08;
    }
    // Approach-burn: this pretext already bounced off the org recently and is
    // on their guard list, so it lands much worse until the flag decays.
    if (flaggedPretext) score -= 0.25;
    // Carrier intel on the mark (a pulled Telecom location trail) sharpens the
    // lure — you know their number and where they are.
    if (carrierIntel) score += CARRIER_INTEL_BONUS;
    score -= profile.wariness * 0.35;
    return clamp01(score);
  },

  /** The sender that is internally coherent with a pretext (for the UI hint). */
  coherentImpersonate(pretext: PhishPretext): PhishImpersonate {
    return IMPERSONATE_FOR[pretext];
  },

  /**
   * Turn a score into a tiered outcome:
   *   full    → strong lure: quality 1 (pre-solves the whole auth phase)
   *   partial → decent lure: quality 0.5 (pre-solves ~half)
   *   fail    → weak lure: no credential
   * Mastery widens the bands by lowering both thresholds — it never guarantees
   * a pass (a floor score still fails at max mastery), consistent with M4.
   */
  outcomeFor(score: number, mastery = 0): PhishOutcome {
    const widen = clamp01(mastery / 100) * 0.15;
    const fullThreshold = 0.6 - widen;
    const partialThreshold = 0.4 - widen;
    if (score >= fullThreshold) return { tier: 'full', quality: 1 };
    if (score >= partialThreshold) return { tier: 'partial', quality: 0.5 };
    return { tier: 'fail', quality: 0 };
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
