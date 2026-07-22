/**
 * The composer — everything musical, nothing audible.
 *
 * Tracks are authored against an **absolute-tick** API: schedule any note at
 * any tick on any channel, in any order. The alternative (a per-track cursor
 * you advance) means composing a counter-melody requires rewinding, and layered
 * arrangements become an exercise in bookkeeping rather than music.
 *
 * This module is pure: no React, no Web Audio, no MIDI serialisation. It is the
 * tested seam for the whole music feature (ADR-0001) — both renderers consume
 * its output, so a musical assertion made here holds for both.
 *
 * Determinism is a hard requirement. A track's variation layer draws from a
 * seeded RNG derived from its id, so the same piece sounds the same every time
 * you play it — you are allowed to have a favourite.
 */

import { mulberry32, hashString } from './rng';
import {
  CH,
  SCALES,
  TPB,
  type ChannelConfig,
  type ComposedTrack,
  type ScaleName,
  type ScheduledNote,
  type SectionMark,
  type TrackDef,
} from '../types/music';

// ── General MIDI programs ────────────────────────────────────────────────────
// A deliberately narrow slice of the GM set — the palette this soundtrack
// actually uses. Adding one is cheap; keeping the list short keeps the tracks
// sounding like one record rather than a demo of a sound bank.

export const GM = {
  RHODES: 4,
  CLAV: 7,
  CELESTA: 8,
  GLOCKENSPIEL: 9,
  MUSIC_BOX: 10,
  VIBES: 11,
  MARIMBA: 12,
  TUBULAR_BELLS: 14,
  HAMMOND: 16,
  NYLON_GUITAR: 24,
  CLEAN_GUITAR: 27,
  MUTED_GUITAR: 28,
  FINGER_BASS: 33,
  PICK_BASS: 34,
  FRETLESS_BASS: 35,
  SYNTH_BASS_1: 38,
  SYNTH_BASS_2: 39,
  CELLO: 42,
  TREMOLO_STRINGS: 44,
  PIZZICATO: 45,
  HARP: 46,
  TIMPANI: 47,
  STRINGS: 48,
  SYNTH_STRINGS_1: 50,
  SYNTH_STRINGS_2: 51,
  CHOIR_AAH: 52,
  VOICE_OOH: 53,
  SYNTH_VOICE: 54,
  TRUMPET: 56,
  MUTED_TRUMPET: 59,
  FRENCH_HORN: 60,
  SYNTH_BRASS_1: 62,
  SOPRANO_SAX: 64,
  ALTO_SAX: 65,
  FLUTE: 73,
  SQUARE_LEAD: 80,
  SAW_LEAD: 81,
  CALLIOPE: 82,
  CHIFF_LEAD: 83,
  AGE_PAD: 88,
  WARM_PAD: 89,
  POLYSYNTH_PAD: 90,
  CHOIR_PAD: 91,
  BOWED_PAD: 92,
  METALLIC_PAD: 93,
  HALO_PAD: 94,
  SWEEP_PAD: 95,
  ATMOSPHERE: 99,
  BRIGHTNESS: 100,
  SCI_FI: 103,
} as const;

/** Drum-kit notes (channel 9). */
export const DRUM = {
  KICK: 36,
  KICK_SOFT: 35,
  SIDE_STICK: 37,
  SNARE: 38,
  CLAP: 39,
  SNARE_2: 40,
  HAT_CLOSED: 42,
  HAT_PEDAL: 44,
  HAT_OPEN: 46,
  TOM_LOW: 45,
  TOM_MID: 47,
  TOM_HIGH: 50,
  CRASH: 49,
  RIDE: 51,
  RIDE_BELL: 53,
  TAMBOURINE: 54,
  COWBELL: 56,
  SHAKER: 82,
} as const;

const clamp = (n: number, lo: number, hi: number) =>
  n < lo ? lo : n > hi ? hi : n;

// ── Scale helpers ────────────────────────────────────────────────────────────

/** The pitch classes (0..11) a track in this key is allowed to use. */
export function pitchClassesFor(root: number, scale: ScaleName): Set<number> {
  return new Set(SCALES[scale].map((s) => (((root + s) % 12) + 12) % 12));
}

/**
 * Scale degree → MIDI note. `deg` is 0-indexed and may run past the end of the
 * scale or below zero; it wraps into the next octave, which is what makes a
 * melodic phrase writable as plain integers instead of a table of note numbers.
 */
export function degreeToMidi(
  root: number,
  scale: ScaleName,
  deg: number,
  octave: number,
): number {
  const steps = SCALES[scale];
  const n = steps.length;
  const wrapped = ((deg % n) + n) % n;
  const octaveShift = Math.floor(deg / n);
  return root + 12 * (octave + octaveShift) + steps[wrapped]!;
}

/** Triad (root/third/fifth) built on a scale degree, all inside the key. */
export function triad(
  root: number,
  scale: ScaleName,
  deg: number,
  octave: number,
): number[] {
  return [
    degreeToMidi(root, scale, deg, octave),
    degreeToMidi(root, scale, deg + 2, octave),
    degreeToMidi(root, scale, deg + 4, octave),
  ];
}

/** Seventh chord on a scale degree — the extra colour a triad can't carry. */
export function seventh(
  root: number,
  scale: ScaleName,
  deg: number,
  octave: number,
): number[] {
  return [...triad(root, scale, deg, octave), degreeToMidi(root, scale, deg + 6, octave)];
}

// ── Composer ─────────────────────────────────────────────────────────────────

/**
 * Absolute-tick note scheduler.
 *
 *   c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 95 });
 *   c.section('A');
 *   c.note(CH.BASS, 33, 0, c.beats(1), 90);
 */
export class Composer {
  private notes: ScheduledNote[] = [];
  private channels = new Map<number, ChannelConfig>();
  private marks: Array<{ name: string; startTick: number }> = [];

  readonly bpm: number;
  readonly root: number;
  readonly scale: ScaleName;
  /** Seeded RNG for the variation layer. Deterministic per track id. */
  readonly rng: () => number;

  constructor(bpm: number, root: number, scale: ScaleName, seed: number) {
    this.bpm = bpm;
    this.root = root;
    this.scale = scale;
    this.rng = mulberry32(seed);
  }

  // ── time ──
  beats(b: number): number {
    return Math.round(b * TPB);
  }
  bars(b: number): number {
    return this.beats(b * 4);
  }

  // ── key ──
  // Tracks address pitches by scale degree rather than MIDI number, so a piece
  // is in its own key *by construction*. That is not just convenience: it means
  // the "never wanders out of key" guarantee is structural, and the test that
  // asserts it is checking the author didn't reach around the API rather than
  // hoping they counted semitones correctly.

  /** Scale degree → MIDI note. Degrees wrap into neighbouring octaves. */
  d(deg: number, octave: number): number {
    return degreeToMidi(this.root, this.scale, deg, octave);
  }
  /** Diatonic triad on a degree. */
  tri(deg: number, octave: number): number[] {
    return triad(this.root, this.scale, deg, octave);
  }
  /** Diatonic seventh on a degree. */
  sev(deg: number, octave: number): number[] {
    return seventh(this.root, this.scale, deg, octave);
  }

  /**
   * The scale tone two degrees above `midi` — a *diatonic* third.
   *
   * Harmonising a melody by adding a fixed number of semitones is the classic
   * way to end up a semitone off the chord underneath: +4 is a major third
   * everywhere, which is wrong on every minor degree in the key. Walking the
   * scale instead lands on +3 or +4 as the key requires, and never outside it.
   * Non-scale input is returned untouched rather than silently snapped.
   */
  third(midi: number): number {
    const rel = midi - this.root;
    const octave = Math.floor(rel / 12);
    const pc = ((rel % 12) + 12) % 12;
    const idx = (SCALES[this.scale] as readonly number[]).indexOf(pc);
    if (idx === -1) return midi;
    return degreeToMidi(this.root, this.scale, idx + 2, octave);
  }

  // ── channels ──
  setChannel(
    channel: number,
    program: number,
    opts: { vol?: number; pan?: number; reverb?: number; chorus?: number } = {},
  ): this {
    this.channels.set(channel, {
      program,
      volume: clamp(opts.vol ?? 90, 0, 127),
      pan: clamp(opts.pan ?? 64, 0, 127),
      reverb: clamp(opts.reverb ?? 40, 0, 127),
      chorus: clamp(opts.chorus ?? 0, 0, 127),
    });
    return this;
  }

  // ── structure ──
  /**
   * Mark the start of a named section. Purely descriptive — it changes no
   * sound — but it is what lets the test suite prove a track has an actual
   * arrangement and that its repeats are not carbon copies. Call it before
   * writing the section's notes.
   */
  section(name: string, atTick: number): this {
    this.marks.push({ name, startTick: atTick });
    return this;
  }

  // ── notes ──
  /** Schedule one note. Returns the tick it ends on, for chaining. */
  note(
    channel: number,
    midi: number,
    tick: number,
    durTicks: number,
    velocity = 80,
  ): number {
    if (midi >= 0 && midi <= 127 && durTicks > 0) {
      this.notes.push({
        channel,
        midi: Math.round(midi),
        tick: Math.max(0, Math.round(tick)),
        durTicks: Math.max(1, Math.round(durTicks)),
        velocity: clamp(Math.round(velocity), 1, 127),
      });
    }
    return tick + durTicks;
  }

  /** All notes start together. */
  chord(
    channel: number,
    midis: readonly number[],
    tick: number,
    durTicks: number,
    velocity = 70,
  ): number {
    for (const m of midis) this.note(channel, m, tick, durTicks, velocity);
    return tick + durTicks;
  }

  /** Notes spread evenly across `totalTicks`. */
  arp(
    channel: number,
    midis: readonly number[],
    tick: number,
    totalTicks: number,
    velocity = 70,
    gate = 0.9,
  ): number {
    if (midis.length === 0) return tick;
    const step = totalTicks / midis.length;
    midis.forEach((m, i) => {
      this.note(
        channel,
        m,
        tick + Math.round(i * step),
        Math.max(8, Math.round(step * gate)),
        velocity,
      );
    });
    return tick + totalTicks;
  }

  /**
   * A melodic phrase as `[midi | null, beats]` pairs — `null` is a rest.
   * Reads close to how you'd hum it, which matters when there are 14 of these.
   */
  phrase(
    channel: number,
    startTick: number,
    notes: ReadonlyArray<readonly [number | null, number]>,
    velocity = 80,
    gate = 0.92,
  ): number {
    let cursor = startTick;
    for (const [midi, beats] of notes) {
      const dur = this.beats(beats);
      if (midi !== null) {
        this.note(channel, midi, cursor, Math.max(8, Math.round(dur * gate)), velocity);
      }
      cursor += dur;
    }
    return cursor;
  }

  /** A drum hit. Short by definition — the sample decides the real length. */
  drum(midi: number, tick: number, velocity = 90): void {
    this.note(CH.DRUMS, midi, tick, this.beats(0.1), velocity);
  }

  // ── output ──

  /** Finalise. Sorted by tick, then channel, so the order is reproducible. */
  build(): {
    notes: ScheduledNote[];
    channels: Map<number, ChannelConfig>;
    sections: SectionMark[];
    durationTicks: number;
  } {
    const notes = [...this.notes].sort(
      (a, b) => a.tick - b.tick || a.channel - b.channel || a.midi - b.midi,
    );
    const durationTicks = notes.reduce(
      (max, n) => Math.max(max, n.tick + n.durTicks),
      0,
    );
    const sorted = [...this.marks].sort((a, b) => a.startTick - b.startTick);
    const sections: SectionMark[] = sorted.map((m, i) => ({
      name: m.name,
      startTick: m.startTick,
      endTick: sorted[i + 1]?.startTick ?? durationTicks,
    }));
    return { notes, channels: new Map(this.channels), sections, durationTicks };
  }
}

// ── Reusable figures ─────────────────────────────────────────────────────────
// Fourteen tracks is exactly where hand-writing every hi-hat stops being
// composition and starts being typing. Each helper works in the composer's
// tick domain so they layer freely.

/**
 * Four-on-the-floor: kick every beat, snare on 2 and 4, eighth hats.
 *
 * `noSnare` drops the backbeat entirely — dub techno wants the kick and the
 * hats but puts a clap somewhere else, and silencing the snare by handing it a
 * velocity of nearly zero would still cost a voice on a cheap card.
 */
export function fourOnFloor(
  c: Composer,
  startTick: number,
  bars: number,
  opts: {
    kick?: number;
    snare?: number;
    hat?: number;
    openAt?: number;
    noSnare?: boolean;
  } = {},
): void {
  const beat = c.beats(1);
  const eighth = c.beats(0.5);
  const kick = opts.kick ?? 96;
  const snare = opts.snare ?? 80;
  const hat = opts.hat ?? 42;
  for (let bar = 0; bar < bars; bar++) {
    const b = startTick + bar * beat * 4;
    for (let i = 0; i < 4; i++) c.drum(DRUM.KICK, b + i * beat, kick);
    if (!opts.noSnare) {
      c.drum(DRUM.SNARE, b + beat, snare);
      c.drum(DRUM.SNARE, b + beat * 3, snare);
    }
    for (let i = 0; i < 8; i++) {
      const open = i === (opts.openAt ?? 7);
      c.drum(open ? DRUM.HAT_OPEN : DRUM.HAT_CLOSED, b + i * eighth, open ? hat + 18 : hat);
    }
  }
}

/**
 * Half-time kick/snare with sixteenth hats — the "sitting in a dark room"
 * groove. Kick on 1 and the and-of-3, snare on 3.
 */
export function halfTime(
  c: Composer,
  startTick: number,
  bars: number,
  opts: { kick?: number; snare?: number; hat?: number } = {},
): void {
  const beat = c.beats(1);
  const sixteenth = c.beats(0.25);
  const kick = opts.kick ?? 100;
  const snare = opts.snare ?? 86;
  const hat = opts.hat ?? 34;
  for (let bar = 0; bar < bars; bar++) {
    const b = startTick + bar * beat * 4;
    c.drum(DRUM.KICK, b, kick);
    c.drum(DRUM.KICK, b + Math.round(beat * 2.5), kick - 10);
    c.drum(DRUM.SNARE, b + beat * 2, snare);
    for (let i = 0; i < 16; i++) {
      c.drum(DRUM.HAT_CLOSED, b + i * sixteenth, i % 2 === 0 ? hat + 8 : hat);
    }
  }
}

/** Broken kick pattern with a ghosted snare — jittery, good under tension. */
export function breakbeat(
  c: Composer,
  startTick: number,
  bars: number,
  rand: () => number,
  opts: { kick?: number; snare?: number; hat?: number } = {},
): void {
  const beat = c.beats(1);
  const sixteenth = c.beats(0.25);
  const kick = opts.kick ?? 98;
  const snare = opts.snare ?? 88;
  const hat = opts.hat ?? 36;
  for (let bar = 0; bar < bars; bar++) {
    const b = startTick + bar * beat * 4;
    c.drum(DRUM.KICK, b, kick);
    c.drum(DRUM.KICK, b + Math.round(beat * 1.75), kick - 8);
    c.drum(DRUM.SNARE, b + beat, snare);
    c.drum(DRUM.SNARE, b + beat * 3, snare);
    // Ghost notes — quiet enough to feel rather than hear, placed by the
    // track's own seeded rng so a bar never repeats exactly.
    if (rand() < 0.5) c.drum(DRUM.SNARE, b + Math.round(beat * 2.75), 34);
    if (rand() < 0.35) c.drum(DRUM.KICK, b + Math.round(beat * 3.5), kick - 26);
    for (let i = 0; i < 8; i++) {
      c.drum(DRUM.HAT_CLOSED, b + i * sixteenth * 2, i % 2 === 0 ? hat + 10 : hat);
    }
  }
}

/** Kick-only pulse plus a shaker — used where a full kit would be too much. */
export function pulseKit(
  c: Composer,
  startTick: number,
  bars: number,
  opts: { kick?: number } = {},
): void {
  const beat = c.beats(1);
  const kick = opts.kick ?? 84;
  for (let bar = 0; bar < bars; bar++) {
    const b = startTick + bar * beat * 4;
    c.drum(DRUM.KICK, b, kick);
    c.drum(DRUM.KICK, b + beat * 2, kick - 12);
    for (let i = 0; i < 4; i++) c.drum(DRUM.SHAKER, b + i * beat + c.beats(0.5), 28);
  }
}

/** Root note held for the whole bar. */
export function bassRoots(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  octaveShift = -12,
  velocity = 92,
): void {
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[bar % progression.length]!;
    c.note(
      channel,
      chord[0]! + octaveShift,
      startTick + bar * barTicks,
      Math.round(barTicks * 0.96),
      velocity,
    );
  }
}

/** Driving eighth-note root — the engine room of anything up-tempo. */
export function pulsingBass(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  octaveShift = -12,
  velocity = 86,
): void {
  const beat = c.beats(1);
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const root = progression[bar % progression.length]![0]! + octaveShift;
    for (let i = 0; i < 8; i++) {
      c.note(
        channel,
        root,
        startTick + bar * barTicks + Math.round(i * beat * 0.5),
        Math.round(beat * 0.42),
        i % 2 === 0 ? velocity : velocity - 16,
      );
    }
  }
}

/** Sustained chord per bar — pads, strings, anything that breathes. */
export function sustainChords(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  velocity = 52,
): void {
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    c.chord(
      channel,
      progression[bar % progression.length]!,
      startTick + bar * barTicks,
      barTicks,
      velocity,
    );
  }
}

/** Off-beat chord stabs — the house/dub-techno "and" that pulls a track along. */
export function offbeatStabs(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  velocity = 54,
): void {
  const beat = c.beats(1);
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[bar % progression.length]!;
    for (let i = 0; i < 4; i++) {
      c.chord(
        channel,
        chord,
        startTick + bar * barTicks + i * beat + c.beats(0.5),
        Math.round(beat * 0.4),
        i % 2 === 0 ? velocity : velocity - 8,
      );
    }
  }
}

/** Sixteenth-note arpeggio running up and down the bar's chord. */
export function arpRun(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  velocity = 58,
  notesPerBar = 16,
): void {
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[bar % progression.length]!;
    // Up-and-back so a four-note chord fills sixteen slots without repeating
    // the top note twice in a row.
    const shape = [...chord, ...chord.map((n) => n + 12)];
    const seq: number[] = [];
    for (let i = 0; i < notesPerBar; i++) {
      const idx = i % (shape.length * 2 - 2);
      seq.push(shape[idx < shape.length ? idx : shape.length * 2 - 2 - idx]!);
    }
    c.arp(channel, seq, startTick + bar * barTicks, barTicks, velocity, 0.85);
  }
}

// ── Entry point ──────────────────────────────────────────────────────────────

/**
 * Expand an authored track into scheduled notes.
 *
 * Pure and deterministic: the RNG is seeded from the track id, so two calls
 * produce identical output and the piece sounds the same on every playthrough.
 */
export function compose(track: TrackDef): ComposedTrack {
  const c = new Composer(
    track.bpm,
    track.root,
    track.scale,
    hashString(track.id) ^ 0x9e3779b9,
  );
  track.build(c);
  const { notes, channels, sections, durationTicks } = c.build();
  return {
    bpm: track.bpm,
    notes,
    channels,
    sections,
    durationTicks,
    durationSec: ticksToSec(durationTicks, track.bpm),
  };
}

export function ticksToSec(ticks: number, bpm: number): number {
  return (ticks / TPB) * (60 / bpm);
}

/** Length of a track in seconds, without keeping the notes around. */
export function durationSec(track: TrackDef): number {
  return compose(track).durationSec;
}
