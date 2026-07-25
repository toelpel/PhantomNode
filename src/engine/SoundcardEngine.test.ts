import { describe, it, expect } from 'vitest';
import {
  DUCK_CRITICAL,
  DUCK_CRITICAL_AT,
  DUCK_IDLE,
  DUCK_IN_HACK,
  SOUNDCARD_MAX,
  cardName,
  channelsFor,
  duckGainFor,
  factoryTrackIds,
  needsWavetable,
  profileForTier,
} from './SoundcardEngine';
import { CH, CHANNEL_PRIORITY } from '../types/music';
import { TRACKS } from '../data/tracks';

describe('profileForTier', () => {
  it('reports no hardware at tier 0', () => {
    expect(profileForTier(0)).toBeNull();
    expect(cardName(0)).toBe('none');
    expect(needsWavetable(0)).toBe(false);
  });

  it('defines a profile for every tier up to the cap', () => {
    for (let tier = 1; tier <= SOUNDCARD_MAX; tier++) {
      expect(profileForTier(tier)).not.toBeNull();
    }
    expect(profileForTier(SOUNDCARD_MAX + 1)).toBeNull();
  });

  it('puts FM on tier 1 and wavetable on 2+', () => {
    // The load-bearing shape of the ladder: the cheapest card is a different
    // generation of synthesis, not a quieter version of the same one — and it
    // is the reason a tier-0/1 player downloads no audio asset at all.
    expect(profileForTier(1)!.renderer).toBe('fm');
    expect(needsWavetable(1)).toBe(false);
    for (let tier = 2; tier <= SOUNDCARD_MAX; tier++) {
      expect(profileForTier(tier)!.renderer).toBe('soundfont');
      expect(needsWavetable(tier)).toBe(true);
    }
  });

  it('improves monotonically across tiers', () => {
    for (let tier = 2; tier <= SOUNDCARD_MAX; tier++) {
      const prev = profileForTier(tier - 1)!;
      const cur = profileForTier(tier)!;
      expect(cur.channelCap).toBeGreaterThan(prev.channelCap);
      expect(cur.reverb).toBeGreaterThanOrEqual(prev.reverb);
      expect(cur.chorus).toBeGreaterThanOrEqual(prev.chorus);
      expect(cur.stereoWidth).toBeGreaterThanOrEqual(prev.stereoWidth);
      // Stereo, once gained, is never lost again.
      if (prev.stereo) expect(cur.stereo).toBe(true);
    }
  });

  it('calibrates a real output trim for every tier', () => {
    // The trim is the loudness fix: without a positive gain on each renderer
    // the FM and wavetable generations reach the bus at different levels and
    // the upgrade is a volume jump instead of a quality one.
    for (let tier = 1; tier <= SOUNDCARD_MAX; tier++) {
      const p = profileForTier(tier)!;
      expect(p.outputTrim).toBeGreaterThan(0);
    }
    // The wavetable path is hotter, so it is trimmed below the FM reference —
    // this is the whole point, and a regression that let them drift back apart
    // is exactly the bug being fixed.
    expect(profileForTier(2)!.outputTrim).toBeLessThan(profileForTier(1)!.outputTrim);
  });

  it('gives the top card an audibly wider field than the one below', () => {
    // The AURA-64 can't add voices (no track uses more than 10, which the
    // WAVE-32 already drives), so its step over tier 3 has to be a genuinely
    // wider stereo image. If this ever equals tier 3 the top upgrade is silent.
    const wave32 = profileForTier(3)!;
    const aura64 = profileForTier(4)!;
    expect(aura64.stereo).toBe(true);
    expect(aura64.stereoWidth).toBeGreaterThan(wave32.stereoWidth);
  });

  it('never spreads a mono card', () => {
    // stereoWidth is meaningless without stereo — a mono card must sit at unit
    // width so the field only opens up once stereo hardware is installed.
    for (let tier = 1; tier <= SOUNDCARD_MAX; tier++) {
      const p = profileForTier(tier)!;
      if (!p.stereo) expect(p.stereoWidth).toBe(1);
    }
  });

  it('gives every tier a name and a blurb the player can read', () => {
    for (let tier = 1; tier <= SOUNDCARD_MAX; tier++) {
      const p = profileForTier(tier)!;
      expect(p.name.length).toBeGreaterThan(2);
      expect(p.blurb.length).toBeGreaterThan(10);
    }
  });
});

describe('channelsFor', () => {
  const used = [CH.BASS, CH.LEAD, CH.PAD, CH.KEYS, CH.ARP, CH.STRINGS, CH.BELL, CH.DRUMS];

  it('keeps every channel when the card has the budget', () => {
    const survivors = channelsFor(profileForTier(4)!, used);
    expect(survivors.sort()).toEqual([...used].sort());
  });

  it('caps to the card budget', () => {
    const p = profileForTier(1)!;
    expect(channelsFor(p, used)).toHaveLength(p.channelCap);
  });

  it('never drops the spine before the decoration', () => {
    // A thinned arrangement should sound sparse, never headless: bass and
    // drums survive down to the cheapest card.
    const survivors = channelsFor(profileForTier(1)!, used);
    expect(survivors).toContain(CH.BASS);
    expect(survivors).toContain(CH.DRUMS);
    expect(survivors).not.toContain(CH.BELL);
  });

  it('drops in priority order', () => {
    const survivors = channelsFor(profileForTier(2)!, used);
    const ranks = survivors.map((ch) => CHANNEL_PRIORITY.indexOf(ch));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('does not spend budget on channels the track never used', () => {
    const sparse = [CH.BASS, CH.DRUMS];
    expect(channelsFor(profileForTier(4)!, sparse).sort()).toEqual([...sparse].sort());
  });

  it('degrades an unknown channel to last rather than dropping it silently', () => {
    const survivors = channelsFor(profileForTier(4)!, [...used, 13]);
    expect(survivors).toContain(13);
    expect(survivors[survivors.length - 1]).toBe(13);
  });
});

describe('factoryTrackIds', () => {
  it('gives nothing without a card', () => {
    expect(factoryTrackIds(0)).toEqual([]);
  });

  it('is cumulative — a better card never takes a track away', () => {
    for (let tier = 2; tier <= SOUNDCARD_MAX; tier++) {
      const prev = factoryTrackIds(tier - 1);
      const cur = factoryTrackIds(tier);
      expect(cur.length).toBeGreaterThan(prev.length);
      for (const id of prev) expect(cur).toContain(id);
    }
  });

  it('names only ids that resolve to a real track', () => {
    const known = new Set(TRACKS.map((t) => t.id));
    for (const id of factoryTrackIds(SOUNDCARD_MAX)) {
      expect(known.has(id)).toBe(true);
    }
  });

  it('matches the documented tier distribution', () => {
    expect(factoryTrackIds(1)).toHaveLength(3);
    expect(factoryTrackIds(2)).toHaveLength(5);
    expect(factoryTrackIds(3)).toHaveLength(7);
    expect(factoryTrackIds(4)).toHaveLength(8);
  });

  it('never ships a found or mailed release on a card', () => {
    const factory = new Set(
      TRACKS.filter((t) => t.origin === 'factory').map((t) => t.id),
    );
    for (const id of factoryTrackIds(SOUNDCARD_MAX)) {
      expect(factory.has(id)).toBe(true);
    }
  });
});

describe('duckGainFor', () => {
  it('leaves the music alone outside a hack', () => {
    expect(duckGainFor({ inHack: false, tracePct: 0 })).toBe(DUCK_IDLE);
    // Even a live escalation after disconnect must not duck: the player is on
    // the desktop, and the music coming back is the point.
    expect(duckGainFor({ inHack: false, tracePct: 0.9 })).toBe(DUCK_IDLE);
  });

  it('ducks to a bed during a hack', () => {
    expect(duckGainFor({ inHack: true, tracePct: 0.1 })).toBe(DUCK_IN_HACK);
  });

  it('thins further past the bail warning so the alarm cuts through', () => {
    expect(duckGainFor({ inHack: true, tracePct: DUCK_CRITICAL_AT })).toBe(DUCK_CRITICAL);
    expect(duckGainFor({ inHack: true, tracePct: 0.99 })).toBe(DUCK_CRITICAL);
  });

  it('only ever gets quieter as things get worse', () => {
    expect(DUCK_IDLE).toBeGreaterThan(DUCK_IN_HACK);
    expect(DUCK_IN_HACK).toBeGreaterThan(DUCK_CRITICAL);
    expect(DUCK_CRITICAL).toBeGreaterThan(0);
  });
});
