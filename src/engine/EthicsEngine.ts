import type { MissionType } from '../types/game';

/**
 * The hidden ethics axis — Uplink's Neuromancer rating, ported.
 *
 * A per-verb morality accumulator that **never gates content**. Positive =
 * anti-establishment / destructive toward corporations (the underground reads it
 * as credibility); negative = harming or betraying individuals. It biases
 * faction standing and is read by the Episodic Story finale (#158) to colour the
 * ending — it is never a lock on any mission or tool.
 *
 * Deltas mirror Uplink's NEUROMANCERCHANGE spirit (destroy-a-corp positive;
 * frame / betray-a-hacker sharply negative). The verb set is today's; the nasty
 * verbs (frame_user, dox_target, …) slot in with strong negatives as they land.
 */
export const ETHICS_DELTA: Record<MissionType, number> = {
  // Destructive toward corporations / infrastructure — underground cred.
  sabotage: 8,
  // Intrusion / theft — mildly negative (you took something).
  lan_infil: -2,
  steal_file: -2,
  bank_transfer: -10,
  // Tampering with records / people.
  delete_record: -5,
  phish: -8,
  // Framing-adjacent — you set someone up.
  plant_evidence: -15,
  // Turning another operator over to the authorities — the underground's
  // cardinal sin.
  trace_hacker: -20,
  // Financial forensics for a client — exposing where someone's money went.
  trace_transfer: -6,
  // Record-edit verbs: helping a client (clear a record, boost a transcript,
  // fake a death, resurrect an identity) — tampering with a person's paper life.
  clear_record: -8,
  boost_transcript: -5,
  mark_deceased: -18,
  resurrect: -4,
  // Framing an innocent — the ugliest verb in the catalogue.
  frame_user: -25,
};

export const EthicsEngine = {
  ETHICS_DELTA,
  /** How much completing this verb shifts the ethics axis. */
  deltaFor(type: MissionType): number {
    return ETHICS_DELTA[type] ?? 0;
  },
};
