import { describe, it, expect } from 'vitest';
import {
  availableTracks,
  collectionProgress,
  dropTracks,
  isPlayable,
  lockedTracks,
  trackById,
} from './MusicLibrary';
import { factoryTrackIds } from './SoundcardEngine';
import { TRACKS } from '../data/tracks';

const MAILED = 'phantom-carrier';
const DROP = 'she-is-a-histogram';

describe('availableTracks', () => {
  it('plays nothing without a sound card, even with a full collection', () => {
    // Tier 0 is no audio hardware, not a quiet card. A found release still
    // belongs to you; there is simply nothing to play it on.
    expect(availableTracks(0, TRACKS.map((t) => t.id))).toEqual([]);
  });

  it('is the union of the card and the collection', () => {
    const lib = availableTracks(1, [MAILED]).map((t) => t.id);
    for (const id of factoryTrackIds(1)) expect(lib).toContain(id);
    expect(lib).toContain(MAILED);
  });

  it('does not gate found releases behind a better card', () => {
    // The two axes are orthogonal by design: the card decides how it sounds,
    // the world decides what you have.
    expect(availableTracks(1, [DROP]).map((t) => t.id)).toContain(DROP);
  });

  it('never lists a track twice', () => {
    // Handing back a factory id as if it were found must not duplicate it.
    const dupe = factoryTrackIds(2)[0]!;
    const lib = availableTracks(2, [dupe, dupe, MAILED]);
    expect(new Set(lib.map((t) => t.id)).size).toBe(lib.length);
  });

  it('keeps a stable order across calls', () => {
    // Catalogue order, not unlock order — a list that reshuffles itself every
    // time you find something is a list you cannot learn the shape of.
    const a = availableTracks(3, [DROP, MAILED]).map((t) => t.id);
    const b = availableTracks(3, [MAILED, DROP]).map((t) => t.id);
    expect(a).toEqual(b);
  });

  it('ignores an id that is not in the catalogue', () => {
    expect(() => availableTracks(1, ['no-such-track'])).not.toThrow();
    expect(availableTracks(1, ['no-such-track']).map((t) => t.id)).not.toContain(
      'no-such-track',
    );
  });
});

describe('lockedTracks', () => {
  it('is the exact complement of the library', () => {
    const have = availableTracks(2, [DROP]).map((t) => t.id);
    const missing = lockedTracks(2, [DROP]).map((t) => t.id);
    expect(new Set([...have, ...missing]).size).toBe(TRACKS.length);
    expect(have.some((id) => missing.includes(id))).toBe(false);
  });

  it('lists the whole catalogue when there is no card', () => {
    expect(lockedTracks(0, [])).toHaveLength(TRACKS.length);
  });
});

describe('collectionProgress', () => {
  it('counts owned against the full catalogue', () => {
    expect(collectionProgress(0, [])).toEqual({ owned: 0, total: TRACKS.length });
    const full = collectionProgress(4, TRACKS.map((t) => t.id));
    expect(full).toEqual({ owned: TRACKS.length, total: TRACKS.length });
  });
});

describe('isPlayable', () => {
  it('refuses a track the current card cannot reach', () => {
    const tier4Only = factoryTrackIds(4).find((id) => !factoryTrackIds(3).includes(id))!;
    expect(isPlayable(tier4Only, 3, [])).toBe(false);
    expect(isPlayable(tier4Only, 4, [])).toBe(true);
  });
});

describe('dropTracks', () => {
  it('offers only world releases to the placement roll', () => {
    // Mailed releases have exactly one source. Letting the world place them
    // too would turn a story beat into a duplicate.
    const ids = dropTracks().map((t) => t.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(trackById(id)!.origin).toBe('drop');
    expect(ids).not.toContain(MAILED);
  });
});
