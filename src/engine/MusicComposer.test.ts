import { describe, it, expect } from 'vitest';
import {
  compose,
  degreeToMidi,
  pitchClassesFor,
  ticksToSec,
  Composer,
  GM,
} from './MusicComposer';
import { CH, TPB, type CatalogTrack, type ScheduledNote } from '../types/music';
import { TRACKS } from '../data/tracks';

/**
 * The composer is the tested seam for the whole music feature (ADR-0001).
 * Both renderers consume its output, so anything asserted here holds for the
 * FM path and the wavetable path alike.
 *
 * Musical *taste* is not testable and is not tested. Musical *malformation*
 * is: wrong key, unsorted events, an arrangement that is one loop wearing a
 * disguise. Every assertion below runs across the ENTIRE catalogue rather than
 * a sample, because a fourteenth track nobody checked is exactly where a bad
 * one hides.
 */

const pcOf = (midi: number) => ((midi % 12) + 12) % 12;

/** Notes of one section, rebased to section-relative ticks. */
function sectionNotes(
  notes: readonly ScheduledNote[],
  start: number,
  end: number,
): string[] {
  return notes
    .filter((n) => n.tick >= start && n.tick < end)
    .map((n) => `${n.tick - start}:${n.channel}:${n.midi}:${n.durTicks}:${n.velocity}`);
}

describe('scale helpers', () => {
  it('maps degrees into the declared key and wraps octaves', () => {
    // A natural minor: A B C D E F G
    expect(degreeToMidi(9, 'natural_minor', 0, 4)).toBe(9 + 48); // A4
    expect(degreeToMidi(9, 'natural_minor', 7, 4)).toBe(9 + 48 + 12); // A5
    expect(degreeToMidi(9, 'natural_minor', -1, 4)).toBe(9 + 48 - 2); // G3
  });

  it('reports the pitch classes a key permits', () => {
    const pcs = pitchClassesFor(0, 'major'); // C major
    expect([...pcs].sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11]);
  });
});

describe('Composer.third (diatonic harmonisation)', () => {
  // Harmonising with a fixed +3 or +4 semitones is the classic way to land a
  // semitone off the chord underneath. Walking the scale is the fix, and this
  // is the assertion that would have caught the bug before it was audible.
  it('stays inside the key on every degree', () => {
    const c = new Composer(120, 0, 'natural_minor', 1);
    const allowed = pitchClassesFor(0, 'natural_minor');
    for (let deg = 0; deg < 7; deg++) {
      const note = c.d(deg, 4);
      expect(allowed.has(pcOf(c.third(note)))).toBe(true);
    }
  });

  it('produces a minor third on some degrees and a major third on others', () => {
    const c = new Composer(120, 0, 'natural_minor', 1);
    const intervals = new Set(
      Array.from({ length: 7 }, (_, deg) => c.third(c.d(deg, 4)) - c.d(deg, 4)),
    );
    expect(intervals.has(3)).toBe(true);
    expect(intervals.has(4)).toBe(true);
  });

  it('leaves a non-scale tone alone rather than snapping it', () => {
    const c = new Composer(120, 0, 'natural_minor', 1);
    const outside = c.d(0, 4) + 1; // a semitone above the root: not in the key
    expect(c.third(outside)).toBe(outside);
  });
});

describe('timing', () => {
  it('converts ticks to seconds from the tempo', () => {
    // One bar of 4/4 at 120bpm is exactly 2 seconds.
    expect(ticksToSec(TPB * 4, 120)).toBeCloseTo(2, 6);
  });
});

describe.each(TRACKS.map((t) => [t.id, t] as const))(
  'track %s',
  (_id, track: CatalogTrack) => {
    const model = compose(track);

    it('is deterministic across two compositions', () => {
      const again = compose(track);
      expect(again.notes).toEqual(model.notes);
      expect(again.durationTicks).toBe(model.durationTicks);
    });

    it('emits notes', () => {
      expect(model.notes.length).toBeGreaterThan(200);
    });

    it('never leaves its own key', () => {
      const allowed = pitchClassesFor(track.root, track.scale);
      (track.extraPitchClasses ?? []).forEach((p) => allowed.add(p));
      const strays = model.notes.filter(
        // Channel 9 selects a drum, not a pitch — a kick is not "out of key".
        (n) => n.channel !== CH.DRUMS && !allowed.has(pcOf(n.midi)),
      );
      expect(strays).toEqual([]);
    });

    it('is sorted by tick and inside the MIDI range', () => {
      for (let i = 1; i < model.notes.length; i++) {
        expect(model.notes[i]!.tick).toBeGreaterThanOrEqual(model.notes[i - 1]!.tick);
      }
      for (const n of model.notes) {
        expect(n.midi).toBeGreaterThanOrEqual(0);
        expect(n.midi).toBeLessThanOrEqual(127);
        expect(n.velocity).toBeGreaterThanOrEqual(1);
        expect(n.velocity).toBeLessThanOrEqual(127);
        expect(n.durTicks).toBeGreaterThan(0);
        expect(n.tick + n.durTicks).toBeLessThanOrEqual(model.durationTicks);
      }
    });

    it('configures every channel it plays on', () => {
      const used = new Set(model.notes.map((n) => n.channel));
      for (const ch of used) {
        expect(model.channels.has(ch)).toBe(true);
      }
    });

    it('keeps drums on the drum channel and melody off it', () => {
      // A melodic program on channel 9 plays a drum kit on any GM synth, and a
      // drum written to a melodic channel plays a random pitch. Both are the
      // kind of bug you only hear once the wavetable card is installed.
      const drumCfg = model.channels.get(CH.DRUMS);
      if (drumCfg) expect(drumCfg.program).toBe(0);
      const melodic = model.notes.filter((n) => n.channel !== CH.DRUMS);
      expect(melodic.length).toBeGreaterThan(0);
    });

    it('has a real arrangement, not one loop', () => {
      const names = model.sections.map((s) => s.name);
      expect(names.length).toBeGreaterThanOrEqual(4);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain('A');
      expect(names).toContain('B');
    });

    it('does not repeat section A verbatim', () => {
      // The anti-repetition contract. `A2` is the second pass over the same
      // progression; if it is byte-identical to `A` the track is a loop with a
      // longer runtime, which is the exact failure this feature exists to avoid.
      const a = model.sections.find((s) => s.name === 'A');
      const a2 = model.sections.find((s) => s.name === 'A2');
      expect(a).toBeDefined();
      expect(a2).toBeDefined();
      const first = sectionNotes(model.notes, a!.startTick, a!.endTick);
      const second = sectionNotes(model.notes, a2!.startTick, a2!.endTick);
      expect(second).not.toEqual(first);
    });

    it('runs long enough to be worth leaving on', () => {
      expect(model.durationSec).toBeGreaterThan(75);
      expect(model.durationSec).toBeLessThan(360);
    });
  },
);

describe('catalogue integrity', () => {
  it('has unique ids', () => {
    const ids = TRACKS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ships 14 releases across the three sources', () => {
    expect(TRACKS).toHaveLength(14);
    expect(TRACKS.filter((t) => t.origin === 'factory')).toHaveLength(8);
    expect(TRACKS.filter((t) => t.origin === 'mail')).toHaveLength(2);
    expect(TRACKS.filter((t) => t.origin === 'drop')).toHaveLength(4);
  });

  it('gives every release an NFO with its own title in it', () => {
    for (const t of TRACKS) {
      expect(t.nfo.length).toBeGreaterThan(80);
      expect(t.nfo.toUpperCase()).toContain(t.title.toUpperCase());
    }
  });

  it('assigns a tier to factory tracks only', () => {
    for (const t of TRACKS) {
      if (t.origin === 'factory') {
        expect(t.tier).toBeGreaterThanOrEqual(1);
        expect(t.tier).toBeLessThanOrEqual(4);
      } else {
        expect(t.tier).toBeUndefined();
      }
    }
  });

  it('uses a General MIDI program the palette declares', () => {
    const known = new Set<number>(Object.values(GM));
    for (const t of TRACKS) {
      for (const [ch, cfg] of compose(t).channels) {
        if (ch === CH.DRUMS) continue;
        expect(known.has(cfg.program)).toBe(true);
      }
    }
  });
});
