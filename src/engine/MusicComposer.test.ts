import { describe, it, expect } from 'vitest';
import {
  compose,
  degreeToMidi,
  pitchClassesFor,
  spreadVoicing,
  ticksToSec,
  Composer,
  GM,
} from './MusicComposer';
import { channelsFor, profileForTier } from './SoundcardEngine';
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

// ── Mix engineering ──────────────────────────────────────────────────────────
// These encode what a mix audit of the catalogue found the hard way. Each one
// is a rule that was broken across most of the library before it was checked.

describe('spreadVoicing', () => {
  it('opens a closed triad out of the mud', () => {
    // [E2 G2 B2] — root, third, fifth all under C3 — is the single most common
    // way an otherwise fine arrangement turns to porridge on real speakers.
    expect(spreadVoicing([40, 43, 47])).toEqual([40, 47, 55]);
  });

  it('catches an interval straddling the mud line, not just one under it', () => {
    // A2 + C3: the upper note clears C3 but the LOWER one does not, and mud is
    // caused by what is underneath. An earlier rule keyed off the upper note
    // and let this through.
    expect(spreadVoicing([45, 48, 52, 55])[1]).toBeGreaterThanOrEqual(52);
  });

  it('leaves close voicings alone up high, where they belong', () => {
    expect(spreadVoicing([69, 72, 76])).toEqual([69, 72, 76]);
  });

  it('keeps the root as the lowest note', () => {
    for (const chord of [[36, 40, 43], [40, 43, 47, 50], [33, 36, 40]]) {
      expect(Math.min(...spreadVoicing(chord))).toBe(Math.min(...chord));
    }
  });

  it('preserves every pitch class — it opens a chord, it does not change it', () => {
    const pcs = (ns: number[]) => [...new Set(ns.map(pcOf))].sort((a, b) => a - b);
    const chord = [40, 43, 47, 50];
    expect(pcs(spreadVoicing(chord))).toEqual(pcs(chord));
  });

  it('terminates on a chord that cannot be opened further', () => {
    expect(() => spreadVoicing([0, 1, 2, 3])).not.toThrow();
  });
});

describe('catalogue mix quality', () => {
  // The audit that produced these thresholds lives in scripts/audit-music.ts.
  // These are the two findings that were catastrophic across the library and
  // must never come back.

  it('no track voices a muddy interval in the low register', () => {
    for (const track of TRACKS) {
      const model = compose(track);
      const ticks = Array.from({ length: 200 }, (_, i) =>
        Math.floor((i / 200) * model.durationTicks),
      );
      let mud = 0;
      for (const t of ticks) {
        const on = model.notes
          .filter(
            (n) =>
              n.channel !== CH.DRUMS && n.tick <= t && n.tick + n.durTicks > t,
          )
          .map((n) => n.midi)
          .sort((a, b) => a - b);
        for (let i = 1; i < on.length; i++) {
          const iv = on[i]! - on[i - 1]!;
          if (iv === 0) continue;
          const low = on[i - 1]!;
          if (low < 43 ? iv < 7 : low < 48 ? iv < 5 : false) mud++;
        }
      }
      expect(mud / ticks.length, `${track.id} low-register mud`).toBeLessThan(0.05);
    }
  });

  it('gives every busy part real dynamics', () => {
    // A part of 20+ notes at one velocity is not quiet or loud, it is typed —
    // and the ear identifies it as a machine within a couple of bars.
    for (const track of TRACKS) {
      const model = compose(track);
      const byChan = new Map<number, number[]>();
      for (const n of model.notes) {
        if (n.channel === CH.DRUMS) continue;
        byChan.set(n.channel, [...(byChan.get(n.channel) ?? []), n.velocity]);
      }
      for (const [ch, vels] of byChan) {
        if (vels.length < 20) continue;
        const span = Math.max(...vels) - Math.min(...vels);
        expect(span, `${track.id} ch${ch} velocity span`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('leaves the cheapest card enough of each arrangement to be the same song', () => {
    // Tier 1 should render a THINNER version, not a different and worse one.
    // At a four-channel cap it was dropping 56-72% of the melodic notes.
    const profile = profileForTier(1)!;
    for (const track of TRACKS) {
      const model = compose(track);
      const kept = new Set(channelsFor(profile, model.channels.keys()));
      const melodic = model.notes.filter((n) => n.channel !== CH.DRUMS);
      const dropped = melodic.filter((n) => !kept.has(n.channel)).length;
      expect(dropped / melodic.length, `${track.id} tier-1 loss`).toBeLessThan(0.5);
      // And whatever else goes, the tune itself stays.
      if (melodic.some((n) => n.channel === CH.LEAD)) {
        expect(kept.has(CH.LEAD), `${track.id} keeps the lead`).toBe(true);
      }
    }
  });

  it('keeps the stereo image roughly centred', () => {
    for (const track of TRACKS) {
      const model = compose(track);
      let sum = 0;
      let weight = 0;
      for (const [ch, cfg] of model.channels) {
        if (ch === CH.DRUMS) continue;
        const n = model.notes.filter((x) => x.channel === ch).length;
        sum += (cfg.pan - 64) * cfg.volume * n;
        weight += cfg.volume * n;
      }
      const balance = weight ? sum / weight : 0;
      expect(Math.abs(balance), `${track.id} pan balance`).toBeLessThan(8);
    }
  });
});

describe('catalogue musicality', () => {
  // The mix rules above ask whether anything is broken. These ask whether the
  // track is doing anything — a piece can be perfectly voiced, perfectly
  // balanced, and still be two minutes of nothing happening.

  const barTicks = TPB * 4;

  it('never plays the same drum bar over and over', () => {
    // Velocity wobble is not enough: the ear hears the FIGURE first, and a
    // pattern identical from bar 1 to bar 24 reads as a loop no matter how
    // much is moving above it. Six tracks failed this before fills, ghost
    // notes and pattern variation went into the kit helpers.
    for (const track of TRACKS) {
      const model = compose(track);
      const bars = Math.ceil(model.durationTicks / barTicks);
      const patterns = new Map<string, number>();
      let total = 0;
      for (let bar = 0; bar < bars; bar++) {
        const hits = model.notes.filter(
          (n) =>
            n.channel === CH.DRUMS &&
            n.tick >= bar * barTicks &&
            n.tick < (bar + 1) * barTicks,
        );
        if (!hits.length) continue;
        total++;
        const key = hits
          .map((n) => `${n.midi}@${n.tick - bar * barTicks}`)
          .sort()
          .join(',');
        patterns.set(key, (patterns.get(key) ?? 0) + 1);
      }
      // Below a handful of bars the ratio is noise: 6 of 8 is "75%" and means
      // nothing. Matches the threshold the audit script uses.
      if (total <= 8) continue;
      const commonest = Math.max(...patterns.values());
      expect(commonest / total, `${track.id} drum-bar repetition`).toBeLessThan(0.7);
    }
  });

  it('makes the second pass the climax, not the exposition', () => {
    // A2 is the return to the main material and should carry more weight than
    // A. When it carries less, the track peaks in its first third and coasts —
    // which is exactly what a listener feels as "this goes nowhere".
    for (const track of TRACKS) {
      const model = compose(track);
      const weight = (name: string) => {
        const sec = model.sections.find((s) => s.name === name);
        if (!sec) return null;
        const bars = Math.max(1, (sec.endTick - sec.startTick) / barTicks);
        return (
          model.notes
            .filter((n) => n.tick >= sec.startTick && n.tick < sec.endTick)
            .reduce((acc, n) => acc + n.velocity, 0) / bars
        );
      };
      const a = weight('A');
      const a2 = weight('A2');
      if (a === null || a2 === null) continue;
      expect(a2, `${track.id} A2 must outweigh A`).toBeGreaterThan(a * 1.05);
    }
  });

  it('gives every track a melody with somewhere to go', () => {
    for (const track of TRACKS) {
      const model = compose(track);
      const lead = model.notes.filter((n) => n.channel === CH.LEAD);
      if (lead.length < 8) continue;
      const range =
        Math.max(...lead.map((n) => n.midi)) - Math.min(...lead.map((n) => n.midi));
      expect(range, `${track.id} melodic range`).toBeGreaterThanOrEqual(7);
    }
  });
});
