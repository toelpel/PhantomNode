/**
 * Phishing / social-engineering domain types. The player attacks a *person*
 * tied to a server: read the mark's profile, choose an approach, and a
 * convincing lure yields credentials that pre-solve that server's auth phase.
 *
 * S1 (tracer bullet) only uses the `pretext` dimension of a lure and a binary
 * outcome; later slices add the other dimensions, quality tiers, and mastery.
 */

export type PhishChannel = 'email' | 'voip' | 'sms';
export type PhishPretext =
  | 'it_support'
  | 'vendor_invoice'
  | 'exec_request'
  | 'recruiter';
export type PhishUrgency = 'low' | 'med' | 'high';
export type PhishImpersonate =
  | 'internal_it'
  | 'finance'
  | 'ceo_office'
  | 'recruiter_ext'
  | 'vendor';

/** The person behind a server — deterministic per (server, seed). */
export interface TargetProfile {
  serverId: string;
  /** The mark's name. */
  mark: string;
  /** Human-readable role — the clue that telegraphs the right pretext. */
  role: string;
  /** The approach that lands. `bestPretext` is derived from the role. */
  bestPretext: PhishPretext;
  bestChannel: PhishChannel;
  bestUrgency: PhishUrgency;
  /** The sender the mark trusts — derived from bestPretext. */
  bestImpersonate: PhishImpersonate;
  /** Human hints (channel/urgency preferences) shown to the player. */
  tells: string[];
  /** 0..1 — how hard the mark is to fool. Scales with target securityLevel. */
  wariness: number;
}

/** A composed lure. Only `pretext` is required (S1); the rest arrive in S2. */
export interface Lure {
  pretext: PhishPretext;
  channel?: PhishChannel;
  urgency?: PhishUrgency;
  impersonate?: PhishImpersonate;
}

export type PhishTier = 'fail' | 'partial' | 'full';

export interface PhishOutcome {
  tier: PhishTier;
  /** 0..1 — credential quality granted on success (0 on fail). */
  quality: number;
}

/** A stolen credential for a server, consumed by that server's auth phase. */
export interface Credential {
  serverId: string;
  /** 0..1 — drives how much of the password phase it pre-solves. */
  quality: number;
  sourceMissionId?: string | null;
  /** Game-tick the maintainer rotates it — after this it's cold (dawdle tax).
   *  Absent → never rotates (old saves / non-phished sources). */
  rotatesAtTick?: number;
  /** Set when this credential was banked from a stolen credential-file asset
   *  (LootForge.unlockFor 'credential') rather than phished. */
  assetSourceId?: string;
  /** Set when this credential came out of a Cold Approach — an exploit built
   *  from a chain of flaws found in the target's system image. The three
   *  provenances stay distinguishable; the credential itself does not differ. */
  coldSourceId?: string;
  /** Set when this credential is a federation token minted by breaching an
   *  Identity Provider that federates this server — the supply-chain pivot. Holds
   *  the IdP's server id, so the NetMap can badge the soft window on its tenants. */
  federationSourceId?: string;
}
