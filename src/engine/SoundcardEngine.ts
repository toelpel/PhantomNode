/**
 * What a Gateway sound card does to the music.
 *
 * Shaped like `SensorEngine` / `DiscoveryEngine`: a pure tier → capability
 * mapping with no state and no side effects, so "what does a cheap card
 * actually sound like" is answerable in a unit test.
 *
 * The ladder is the real history of PC audio (ADR-0001). Tier 1 is an FM card:
 * oscillators, no downloads, deliberately cheap. Tiers 2–4 are wavetable cards
 * that render the same music through sampled instruments. The step from 1 to 2
 * is a generation change you *hear*, which is the entire point of the axis —
 * a fidelity slider would have been a paywall with extra steps.
 */

import { CHANNEL_PRIORITY, type FidelityProfile } from '../types/music';
import { TRACKS } from '../data/tracks';

export const SOUNDCARD_MAX = 4;

/**
 * Tier 0 is absent from this table on purpose: no card is not a quiet card,
 * it is no audio hardware at all, and `profileForTier` returns null for it.
 */
const PROFILES: readonly FidelityProfile[] = [
  {
    tier: 1,
    name: 'OPL-2 FM',
    renderer: 'fm',
    // Nine voices is what the real chip drove; six leaves room for the mix bus
    // and still reads as a period card. Four (the first guess) was both
    // historically wrong and cut 56–72% of every arrangement — a thinner
    // render is the goal, a different and worse song is not.
    channelCap: 6,
    stereo: false,
    stereoWidth: 1,
    reverb: 0,
    chorus: 0,
    // The FM path is deliberately conservative already, so it is the reference
    // the wavetable trims are pulled down to match rather than the other way.
    outputTrim: 1,
    blurb: 'FM synthesis · 6 voices · mono — cheap, and it sounds it',
  },
  {
    tier: 2,
    name: 'WAVE-16',
    renderer: 'soundfont',
    channelCap: 8,
    stereo: false,
    stereoWidth: 1,
    reverb: 0.3,
    chorus: 0,
    // Full-scale samples through the synth are much hotter than the FM voices;
    // this pulls tier 2 back to the tier-1 reference so the generation change
    // is heard as instruments, not as a volume jump. Ear-tuned starting point.
    outputTrim: 0.5,
    blurb: 'wavetable · 8 voices · mono — real instruments, finally',
  },
  {
    tier: 3,
    name: 'WAVE-32',
    renderer: 'soundfont',
    channelCap: 10,
    stereo: true,
    // Authored stereo — the mono→stereo step is the headline of tier 3.
    stereoWidth: 1,
    reverb: 0.7,
    chorus: 0.3,
    outputTrim: 0.5,
    blurb: 'wavetable · 10 voices · stereo + reverb',
  },
  {
    tier: 4,
    name: 'AURA-64',
    renderer: 'soundfont',
    channelCap: 16,
    stereo: true,
    // The top card can't add voices (no track uses more than 10), so its step
    // over tier 3 is a genuinely wider field plus the fullest reverb/chorus —
    // the difference you're meant to hear when you plug in the AURA-64.
    stereoWidth: 1.6,
    reverb: 1,
    chorus: 0.6,
    outputTrim: 0.5,
    blurb: 'wavetable · wide stereo · full reverb + chorus',
  },
];

/** The card's capabilities, or null when the Gateway has no audio hardware. */
export function profileForTier(tier: number): FidelityProfile | null {
  return PROFILES.find((p) => p.tier === tier) ?? null;
}

/** In-fiction card name for a tier ('none' at 0). */
export function cardName(tier: number): string {
  return profileForTier(tier)?.name ?? 'none';
}

/**
 * True when this tier needs the wavetable bank fetched.
 *
 * This is what keeps the asset-file exception honest: a player on tier 0 or 1
 * never downloads a byte of it (ADR-0001).
 */
export function needsWavetable(tier: number): boolean {
  return profileForTier(tier)?.renderer === 'soundfont';
}

/**
 * Which channels survive the card's voice budget, in priority order.
 *
 * A cheap card thins the arrangement from the top of the stack down — it drops
 * the decoration before the melody and the melody before the spine, so a
 * four-voice render still sounds like the same song rather than a fragment of
 * it. Channels the track never used are not counted against the budget.
 */
export function channelsFor(
  profile: FidelityProfile,
  usedChannels: Iterable<number>,
): number[] {
  const used = new Set(usedChannels);
  const ranked = CHANNEL_PRIORITY.filter((ch) => used.has(ch));
  // Any channel outside the known priority list sorts last rather than
  // vanishing silently — a new channel should degrade, not disappear.
  const unranked = [...used].filter((ch) => !CHANNEL_PRIORITY.includes(ch)).sort((a, b) => a - b);
  return [...ranked, ...unranked].slice(0, profile.channelCap);
}

/**
 * Factory track ids for a tier — cumulative, so a higher card never takes away
 * what a lower one gave.
 */
export function factoryTrackIds(tier: number): string[] {
  if (tier <= 0) return [];
  return TRACKS.filter((t) => t.origin === 'factory' && (t.tier ?? 1) <= tier).map(
    (t) => t.id,
  );
}

// ── Ducking ──────────────────────────────────────────────────────────────────

/** Music level while nothing is happening. */
export const DUCK_IDLE = 1;
/** Music level during a live hack session. */
export const DUCK_IN_HACK = 0.35;
/** Music level once the trace crosses the bail threshold. */
export const DUCK_CRITICAL = 0.15;
/** The 75% mark the game already warns at — the music thins with the warning. */
export const DUCK_CRITICAL_AT = 0.75;

/**
 * How loud the music should be right now.
 *
 * Applied as a single gain change on the music bus, which means it behaves
 * identically whichever renderer the installed card selected — neither of them
 * needs to know this function exists.
 *
 * The step at 75% is deliberate. The trace alarm has to cut through, and per
 * the project's "glitch is reserved for danger" rule, the music dropping away
 * is itself a tell you feel without looking at the bar.
 */
export function duckGainFor(o: { inHack: boolean; tracePct: number }): number {
  if (!o.inHack) return DUCK_IDLE;
  return o.tracePct >= DUCK_CRITICAL_AT ? DUCK_CRITICAL : DUCK_IN_HACK;
}
