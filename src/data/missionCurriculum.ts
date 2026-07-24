import type { MissionType } from '../types/game';

/**
 * The mission-type curriculum: a `[missionType][ratingTier]` weight matrix that
 * both gates and biases which verbs the procgen board spawns. Modelled on
 * Uplink's `PROB_MISSION[type][rating]` table (`data.h`) — the content curve
 * that made the early game teach steal/read and held the nasty, lucrative verbs
 * back for high reputation.
 *
 * Index 0 = tier 1 (trainer) … index 4 = tier 5 (mil-grade). Weights are
 * relative within the set of verbs a target's sector already allows
 * (MissionEngine keeps the sector on-theme filter; the curriculum only weights
 * the pick among the survivors). A zero means "cannot spawn at this tier yet".
 */
export const MISSION_WEIGHTS: Record<MissionType, [number, number, number, number, number]> = {
  // Early staples — taught first, fade as the ugly work opens up.
  steal_file: [40, 32, 24, 18, 12],
  delete_record: [30, 26, 20, 15, 10],
  phish: [16, 22, 22, 16, 10],
  // Mid-tier — framing-adjacent and reconnaissance.
  plant_evidence: [8, 18, 24, 24, 20],
  trace_hacker: [4, 10, 15, 16, 16],
  // Nasty / lucrative — weighted toward the top of the ladder.
  sabotage: [4, 10, 20, 24, 26],
  bank_transfer: [0, 5, 15, 24, 30],
  // lan_infil's real gate is the target's archetype (hasLan), not tier — a Maze
  // opens into a LAN even at low security. The curriculum only keeps it out of
  // the trainer tier (no LAN tooling yet), then lets it ramp.
  lan_infil: [0, 10, 14, 20, 26],
  // trace_transfer is generated separately (identity-graph-driven, see
  // MissionEngine.generateTraceTransfer), never via the sector-weighted picker —
  // so these weights are unused, present only to keep the map exhaustive.
  trace_transfer: [0, 0, 0, 0, 0],
  // Record-edit verbs are also generated separately (identity-graph-driven,
  // MissionEngine.generateRecordEdit); weights present only for exhaustiveness.
  clear_record: [0, 0, 0, 0, 0],
  boost_transcript: [0, 0, 0, 0, 0],
  mark_deceased: [0, 0, 0, 0, 0],
  resurrect: [0, 0, 0, 0, 0],
  // frame_user is generated separately (identity-graph driven, elite-gated);
  // weights present only for exhaustiveness.
  frame_user: [0, 0, 0, 0, 0],
};

/** Weight for a verb at a given 1-based tier (clamped to the table's bounds). */
export function weightFor(type: MissionType, tier: number): number {
  const idx = Math.min(4, Math.max(0, tier - 1));
  return MISSION_WEIGHTS[type][idx];
}
