import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useMusicStore } from './musicStore';

/**
 * Transport reducers. Deliberately provable without an AudioContext — the
 * store never touches the audio graph, and the assertion at the bottom of this
 * file is what keeps it that way.
 */

const LIB = ['a', 'b', 'c', 'd'];

describe('musicStore transport', () => {
  beforeEach(() => useMusicStore.getState().reset());
  afterEach(() => vi.restoreAllMocks());

  it('walks forward and wraps at the end', () => {
    const s = useMusicStore.getState();
    s.select('a');
    expect(s.next(LIB)).toBe('b');
    useMusicStore.getState().select('d');
    expect(useMusicStore.getState().next(LIB)).toBe('a');
  });

  it('walks backward and wraps at the start', () => {
    useMusicStore.getState().select('a');
    expect(useMusicStore.getState().prev(LIB)).toBe('d');
  });

  it('starts from the top of an empty selection', () => {
    expect(useMusicStore.getState().next(LIB)).toBe('a');
  });

  it('stops rather than crashing on an empty library', () => {
    useMusicStore.getState().select('a');
    expect(useMusicStore.getState().next([])).toBeNull();
    expect(useMusicStore.getState().playing).toBe(false);
  });
});

describe('musicStore repeat', () => {
  beforeEach(() => useMusicStore.getState().reset());

  it('cycles all → one → off → all', () => {
    const s = () => useMusicStore.getState();
    expect(s().repeat).toBe('all');
    s().cycleRepeat();
    expect(s().repeat).toBe('one');
    s().cycleRepeat();
    expect(s().repeat).toBe('off');
    s().cycleRepeat();
    expect(s().repeat).toBe('all');
  });

  it('holds the current track when a track ends under repeat-one', () => {
    useMusicStore.getState().select('b');
    useMusicStore.setState({ repeat: 'one' });
    expect(useMusicStore.getState().next(LIB, { auto: true })).toBe('b');
  });

  it('still advances when the player presses next under repeat-one', () => {
    // Repeat-one is about what happens when a track *ends*. Honouring it on an
    // explicit press would look like a broken button.
    useMusicStore.getState().select('b');
    useMusicStore.setState({ repeat: 'one' });
    expect(useMusicStore.getState().next(LIB)).toBe('c');
  });

  it('stops at the end of the list with repeat off', () => {
    useMusicStore.getState().select('d');
    useMusicStore.setState({ repeat: 'off' });
    expect(useMusicStore.getState().next(LIB, { auto: true })).toBeNull();
    expect(useMusicStore.getState().playing).toBe(false);
  });

  it('wraps at the end with repeat all', () => {
    useMusicStore.getState().select('d');
    useMusicStore.setState({ repeat: 'all' });
    expect(useMusicStore.getState().next(LIB, { auto: true })).toBe('a');
  });
});

describe('musicStore shuffle bag', () => {
  beforeEach(() => useMusicStore.getState().reset());

  it('plays every track once before repeating any', () => {
    // This is the whole reason shuffle is a bag and not a dice roll: random
    // selection replays one track three times in an evening and hides another
    // for an hour.
    useMusicStore.setState({ shuffle: true });
    const seen: string[] = [];
    for (let i = 0; i < LIB.length; i++) {
      const id = useMusicStore.getState().next(LIB);
      expect(id).not.toBeNull();
      seen.push(id!);
    }
    expect(new Set(seen).size).toBe(LIB.length);
  });

  it('does not repeat across the refill boundary', () => {
    // The moment a listener notices a bag is fake: the last track of one cycle
    // playing again as the first of the next.
    useMusicStore.setState({ shuffle: true });
    for (let round = 0; round < 12; round++) {
      const cycle: string[] = [];
      for (let i = 0; i < LIB.length; i++) {
        cycle.push(useMusicStore.getState().next(LIB)!);
      }
      expect(new Set(cycle).size).toBe(LIB.length);
      const firstOfNext = useMusicStore.getState().next(LIB);
      expect(firstOfNext).not.toBe(cycle[cycle.length - 1]);
      // Put the drawn track back so the next round starts from a full bag.
      useMusicStore.setState((s) => ({ bag: [...s.bag, firstOfNext!] }));
    }
  });

  it('drops ids from the bag that left the library', () => {
    useMusicStore.setState({ shuffle: true, bag: ['gone', 'a'] });
    const id = useMusicStore.getState().next(LIB);
    expect(LIB).toContain(id);
  });

  it('clears the bag when shuffle is switched off', () => {
    useMusicStore.setState({ shuffle: true, bag: ['a', 'b'] });
    useMusicStore.getState().toggleShuffle();
    expect(useMusicStore.getState().shuffle).toBe(false);
    expect(useMusicStore.getState().bag).toEqual([]);
  });
});

describe('musicStore ensurePlayable', () => {
  beforeEach(() => useMusicStore.getState().reset());

  it('clears a selection that is no longer playable', () => {
    // Removing the sound card (identity reset) must not leave a phantom
    // selection sitting in the transport.
    useMusicStore.getState().select('a');
    useMusicStore.getState().ensurePlayable([]);
    expect(useMusicStore.getState().currentTrackId).toBeNull();
    expect(useMusicStore.getState().playing).toBe(false);
  });

  it('leaves a still-playable selection alone', () => {
    useMusicStore.getState().select('a');
    useMusicStore.getState().ensurePlayable(LIB);
    expect(useMusicStore.getState().currentTrackId).toBe('a');
  });
});

describe('musicStore isolation', () => {
  // The reducers stay testable in a node environment precisely because they do
  // not import a renderer. If that separation is ever broken the transport
  // stops being assertable at all, so the rule is checked against the source
  // rather than left as a comment nobody reads.
  const sources = import.meta.glob('./musicStore.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;

  it('does not import the audio layer', () => {
    const src = Object.values(sources)[0];
    expect(src).toBeTruthy();
    expect(src).not.toMatch(
      /from '.*(MusicEngine|FmRenderer|SoundFontRenderer|SoundEngine)'/,
    );
  });
});
