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

/** Below this, close intervals stop being harmony and start being mud. */
export const MUD_LINE = 48; // C3

/**
 * Open a chord out so it survives the low register.
 *
 * A closed triad is fine from C3 up and turns to porridge below it: the third
 * of an E2 chord sits a minor third off the root, and on any real speaker that
 * is one indistinct low rumble rather than a chord. Arrangers have handled
 * this the same way for three hundred years — keep the root, keep the fifth,
 * and throw the third up an octave.
 *
 * The rule here is exactly that, applied until every interval *sitting on* a
 * note below the mud line is at least a fifth: `[E2 G2 B2]` becomes
 * `[E2 B2 G3]`. It keys off the lower note of each pair, not the upper — mud
 * is caused by what is underneath, so a pair straddling the line (A2 + C3) is
 * just as bad and has to be caught too. Chords wholly above C3 are returned
 * untouched, because close voicings are the point up there.
 */
export function spreadVoicing(notes: readonly number[], mudLine = MUD_LINE): number[] {
  const out = [...notes].sort((a, b) => a - b);
  // Bounded: each pass lifts one tone an octave, and a tone can only be
  // lifted so many times before it clears the line.
  for (let guard = 0; guard < 12; guard++) {
    let moved = false;
    for (let i = 1; i < out.length; i++) {
      if (out[i - 1]! < mudLine && out[i]! - out[i - 1]! < 7) {
        out[i] = out[i]! + 12;
        moved = true;
        break;
      }
    }
    if (!moved) break;
    out.sort((a, b) => a - b);
  }
  return out;
}

/**
 * Triad on a scale degree, voiced for its register.
 *
 * Returns a *playable* voicing rather than a textbook stack — see
 * `spreadVoicing`. Every track builds its harmony through here, so the low-end
 * rule is applied once and holds everywhere.
 */
export function triad(
  root: number,
  scale: ScaleName,
  deg: number,
  octave: number,
): number[] {
  return spreadVoicing([
    degreeToMidi(root, scale, deg, octave),
    degreeToMidi(root, scale, deg + 2, octave),
    degreeToMidi(root, scale, deg + 4, octave),
  ]);
}

/** Seventh chord on a scale degree — the extra colour a triad can't carry. */
export function seventh(
  root: number,
  scale: ScaleName,
  deg: number,
  octave: number,
): number[] {
  return spreadVoicing([
    degreeToMidi(root, scale, deg, octave),
    degreeToMidi(root, scale, deg + 2, octave),
    degreeToMidi(root, scale, deg + 4, octave),
    degreeToMidi(root, scale, deg + 6, octave),
  ]);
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
    // Voices inside one chord never land at exactly the same weight, and a
    // stack of identical velocities is the sound of a sequencer. The wobble is
    // seeded, so it is the same wobble every playthrough.
    for (const m of midis) {
      this.note(channel, m, tick, durTicks, velocity + Math.round((this.rng() - 0.5) * 6));
    }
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
        // Lean on the first note of the figure so the arpeggio has a pulse.
        velocity + (i === 0 ? 8 : 0) + Math.round((this.rng() - 0.5) * 7),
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
    let sounded = 0;
    for (const [midi, beats] of notes) {
      const dur = this.beats(beats);
      if (midi !== null) {
        // A melody is the last place flat velocity survives and the first place
        // the ear notices it. Lean into the opening note, lift the long ones
        // (a held note carries the phrase), and let the rest breathe.
        const lean = sounded === 0 ? 7 : beats >= 2 ? 4 : 0;
        this.note(
          channel,
          midi,
          cursor,
          Math.max(8, Math.round(dur * gate)),
          velocity + lean + Math.round((this.rng() - 0.5) * 8),
        );
        sounded++;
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
 * Accent and micro-variation on a velocity.
 *
 * A figure written at one flat velocity does not sound quiet or loud, it
 * sounds *typed* — the ear reads perfectly even dynamics as a machine within a
 * couple of bars. `accent` marks the note the bar leans on; `spread` is the
 * human wobble around it.
 *
 * Draws from the track's seeded RNG, so the wobble is identical on every
 * playthrough: this humanises the performance without making a track a
 * different piece each time you press play.
 */
export function shape(
  c: Composer,
  base: number,
  opts: { accent?: boolean; spread?: number } = {},
): number {
  const spread = opts.spread ?? 6;
  const jitter = Math.round((c.rng() - 0.5) * spread);
  return base + (opts.accent ? 9 : 0) + jitter;
}

/**
 * A drummer's bar-end fill.
 *
 * Sections that simply switch sound like a playlist rather than an
 * arrangement. Two beats of toms into the downbeat is the cheapest possible
 * way to say "here comes something".
 */
export function drumFill(c: Composer, barStartTick: number, intensity = 1): void {
  const beat = c.beats(1);
  const sixteenth = c.beats(0.25);
  const toms = [DRUM.TOM_HIGH, DRUM.TOM_MID, DRUM.TOM_LOW, DRUM.TOM_LOW];
  for (let i = 0; i < 8; i++) {
    c.drum(
      toms[Math.floor(i / 2)]!,
      barStartTick + beat * 2 + i * sixteenth,
      Math.min(120, Math.round((68 + i * 4) * intensity)),
    );
  }
}

/**
 * Humanised hat velocity.
 *
 * A hi-hat line at one velocity is the loudest possible tell that nobody is
 * playing. Real players lean on the downbeat and let the offbeats fall back.
 */
function hatVel(c: Composer, base: number, index: number): number {
  return base + (index % 2 === 0 ? 8 : 0) + Math.round((c.rng() - 0.5) * 7);
}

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
    const last = bar === bars - 1;
    // Every eighth bar the drummer does something. Without this the pattern is
    // byte-identical from bar 1 to bar 24, which the ear reads as a loop even
    // when everything above it is moving.
    const fillBar = bars >= 8 && bar % 8 === 7 && !last;
    for (let i = 0; i < 4; i++) {
      c.drum(DRUM.KICK, b + i * beat, kick + Math.round((c.rng() - 0.5) * 6));
    }
    if (!opts.noSnare) {
      c.drum(DRUM.SNARE, b + beat, snare + Math.round((c.rng() - 0.5) * 8));
      c.drum(DRUM.SNARE, b + beat * 3, snare + Math.round((c.rng() - 0.5) * 8));
      // An occasional ghost on the last sixteenth — felt more than heard.
      if (c.rng() < 0.22) c.drum(DRUM.SNARE, b + beat * 4 - eighth / 2, snare - 34);
    }
    const hats = fillBar ? 4 : 8;
    for (let i = 0; i < hats; i++) {
      const open = !fillBar && i === (opts.openAt ?? 7);
      c.drum(
        open ? DRUM.HAT_OPEN : DRUM.HAT_CLOSED,
        b + i * eighth,
        open ? hat + 18 : hatVel(c, hat, i),
      );
    }
    if (fillBar) drumFill(c, b, 0.9);
    if (bar % 8 === 0 && bars >= 8) c.drum(DRUM.CRASH, b, 72);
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
    const fillBar = bars >= 8 && bar % 8 === 7 && bar !== bars - 1;
    c.drum(DRUM.KICK, b, kick + Math.round((c.rng() - 0.5) * 6));
    c.drum(DRUM.KICK, b + Math.round(beat * 2.5), kick - 10);
    c.drum(DRUM.SNARE, b + beat * 2, snare + Math.round((c.rng() - 0.5) * 8));
    // Pattern variation, not just velocity: a flat figure with wobbly
    // dynamics is still a loop, and the ear hears the figure first.
    if (c.rng() < 0.25) c.drum(DRUM.KICK, b + Math.round(beat * 3.5), kick - 22);
    if (c.rng() < 0.2) c.drum(DRUM.SNARE, b + Math.round(beat * 3.75), snare - 38);
    if (c.rng() < 0.18) c.drum(DRUM.HAT_OPEN, b + Math.round(beat * 1.5), hat + 20);
    // Half-time lives or dies on the hats; a flat sixteenth line kills it.
    for (let i = 0; i < (fillBar ? 8 : 16); i++) {
      c.drum(DRUM.HAT_CLOSED, b + i * sixteenth, hatVel(c, hat, i));
    }
    if (fillBar) drumFill(c, b, 0.75);
    if (bar % 8 === 0 && bars >= 8) c.drum(DRUM.CRASH, b, 62);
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
    c.drum(DRUM.KICK, b, kick + Math.round((c.rng() - 0.5) * 6));
    c.drum(DRUM.KICK, b + beat * 2, kick - 12);
    for (let i = 0; i < 4; i++) {
      c.drum(DRUM.SHAKER, b + i * beat + c.beats(0.5), 28 + Math.round((c.rng() - 0.5) * 9));
    }
    // A sparse kit still has to sound played. With only a handful of bars on
    // screen there is nowhere for a fill to hide, so the variation has to be
    // per-bar and frequent enough to register.
    if (c.rng() < 0.45) c.drum(DRUM.SIDE_STICK, b + beat * 3 + c.beats(0.5), 34);
    if (c.rng() < 0.3) c.drum(DRUM.SHAKER, b + beat * 2 + c.beats(0.25), 22);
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
        shape(c, i % 2 === 0 ? velocity : velocity - 16, { accent: i === 0, spread: 5 }),
      );
    }
  }
}

/**
 * Sustained chord per bar — pads, strings, anything that breathes.
 *
 * `octaveShift` exists because two sustained voices on the same chord in the
 * same octave are not a richer pad, they are one pad and a wasted voice. Give
 * the second layer a register of its own and the arrangement opens up.
 */
export function sustainChords(
  c: Composer,
  channel: number,
  startTick: number,
  progression: readonly (readonly number[])[],
  bars: number,
  velocity = 52,
  octaveShift = 0,
  voicing: 'full' | 'upper' = 'full',
): void {
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const raw = progression[bar % progression.length]!;
    // 'upper' drops the root: a second sustained layer that repeats the whole
    // chord is just a louder pad, while the upper structure adds colour and
    // leaves the fundamental to the part that owns it.
    const src = voicing === 'upper' && raw.length > 2 ? raw.slice(1) : raw;
    const chord = src.map((n) => n + octaveShift * 12);
    // Pads swell rather than restate: a small drift keeps a held chord from
    // sounding like a switch being held down.
    c.chord(channel, chord, startTick + bar * barTicks, barTicks, shape(c, velocity, { spread: 5 }));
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
  octaveShift = 0,
): void {
  const beat = c.beats(1);
  const barTicks = c.bars(1);
  for (let bar = 0; bar < bars; bar++) {
    const chord = progression[bar % progression.length]!.map(
      (n) => n + octaveShift * 12,
    );
    for (let i = 0; i < 4; i++) {
      c.chord(
        channel,
        chord,
        startTick + bar * barTicks + i * beat + c.beats(0.5),
        Math.round(beat * 0.4),
        shape(c, i % 2 === 0 ? velocity : velocity - 8, { accent: i === 0, spread: 7 }),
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
    const upDown = [...chord, ...chord.map((n) => n + 12)];
    const seq: number[] = [];
    for (let i = 0; i < notesPerBar; i++) {
      const idx = i % (upDown.length * 2 - 2);
      seq.push(upDown[idx < upDown.length ? idx : upDown.length * 2 - 2 - idx]!);
    }
    // Arpeggios are where flat velocity is most obvious — 500 identical notes
    // in a row stop being a part and become a texture nobody hears. Accent
    // every fourth so the bar has a pulse inside it.
    const step = barTicks / seq.length;
    seq.forEach((midi, i) => {
      c.note(
        channel,
        midi,
        startTick + bar * barTicks + Math.round(i * step),
        Math.max(8, Math.round(step * 0.85)),
        shape(c, velocity, { accent: i % 4 === 0, spread: 8 }),
      );
    });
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
