/**
 * Which tracks the player can actually play right now.
 *
 * Two sources feed the library and they are deliberately independent: the
 * sound card ships factory tracks, and the world hands out drops. The card
 * decides how it sounds; the world decides what you have. Gating drops behind
 * a tier as well would have made half the finds feel like an IOU.
 *
 * Pure — no store access, no audio. Callers pass the tier and the unlocked ids.
 */

import type { CatalogTrack } from '../types/music';
import { TRACKS, trackById } from '../data/tracks';
import { factoryTrackIds } from './SoundcardEngine';

/**
 * Everything playable at this tier, in catalogue order.
 *
 * Catalogue order rather than unlock order on purpose: a collection that
 * reshuffles itself every time you find something is a collection you can't
 * learn the shape of.
 */
export function availableTracks(
  tier: number,
  unlockedIds: readonly string[],
): CatalogTrack[] {
  // Tier 0 is no audio hardware — not even a found track will play.
  if (tier <= 0) return [];
  const ids = new Set<string>([...factoryTrackIds(tier), ...unlockedIds]);
  return TRACKS.filter((t) => ids.has(t.id));
}

/**
 * Tracks the player does NOT have yet.
 *
 * Feeds the player's "there is more out there" list. The caller renders these
 * as anonymous slots — the collection shows its shape without the app becoming
 * a map of which server holds what.
 */
export function lockedTracks(
  tier: number,
  unlockedIds: readonly string[],
): CatalogTrack[] {
  const have = new Set(availableTracks(tier, unlockedIds).map((t) => t.id));
  return TRACKS.filter((t) => !have.has(t.id));
}

/** How much of the catalogue the player holds — the collection readout. */
export function collectionProgress(
  tier: number,
  unlockedIds: readonly string[],
): { owned: number; total: number } {
  return { owned: availableTracks(tier, unlockedIds).length, total: TRACKS.length };
}

/** Is this specific track playable right now? Used to refuse a stale queue. */
export function isPlayable(
  id: string,
  tier: number,
  unlockedIds: readonly string[],
): boolean {
  return availableTracks(tier, unlockedIds).some((t) => t.id === id);
}

/** Every track the world can drop, for the placement roll. */
export function dropTracks(): CatalogTrack[] {
  return TRACKS.filter((t) => t.origin === 'drop');
}

export { trackById };
