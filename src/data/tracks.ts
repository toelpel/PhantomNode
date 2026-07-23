/**
 * The track library.
 *
 * Every piece is a function that composes itself against the absolute-tick
 * `Composer`. Each has a real arrangement — intro / A / B / A2 / outro — and
 * the A2 pass is deliberately *not* a copy of A: something enters, drops out,
 * or moves an octave. A four-bar loop repeated for three minutes is exactly
 * the thing this feature exists not to be, and the test suite enforces it.
 *
 * Pitches are written as scale degrees (`c.d`, `c.tri`, `c.sev`), so a track is
 * in its own key by construction rather than by careful counting.
 *
 * Fiction: these are demoscene releases. Handles, groups and NFOs are invented,
 * and the NFO is what the player reads when they `cat` a `.mod` found on a box.
 */

import type { CatalogTrack } from '../types/music';
import { CH } from '../types/music';
import {
  DRUM,
  GM,
  arpRun,
  bassRoots,
  breakbeat,
  fourOnFloor,
  halfTime,
  offbeatStabs,
  pulseKit,
  pulsingBass,
  sustainChords,
  type Composer,
} from '../engine/MusicComposer';

/** Lift a chord a fixed number of registers. */
const up = (chord: readonly number[], octaves = 1) => chord.map((n) => n + 12 * octaves);

/**
 * Lift a comping voice clear of the sustained layer it sits on.
 *
 * A fixed octave was not enough. A seventh chord holds a tone a semitone under
 * its own octave — pad on C2-E2-G2-B2, Rhodes on C3, and that B2/C3 minor
 * second grinds. Lifting until the comp's lowest note clears the pad's highest
 * turns the same interval into a minor ninth, which is the sound a maj7 is
 * supposed to make.
 */
function comp(chord: readonly number[]): number[] {
  const top = Math.max(...chord);
  let out = [...chord];
  for (let i = 0; i < 4 && Math.min(...out) < top + 2; i++) {
    out = out.map((n) => n + 12);
  }
  return out;
}

/** NFO boilerplate — the scene furniture every release carries. */
function nfo(lines: string): string {
  return `  ▄▄▄· ▄ .▄ ▄▄▄· ▐ ▄ ▄▄▄▄▄      • ▌ ▄ ·.
${lines.trim()}

  greetz: NULLSET · HALCYON · CRUX · SCANLINE · everyone still on the wire
  this file is not for sale. it was never for sale.`;
}

// ════════════════════════════════════════════════════════════════════════════
// FACTORY — tier 1. What the cheap FM card ships with.
// ════════════════════════════════════════════════════════════════════════════

/** Boot Sector — the first thing most agents ever hear. Patient, then moves. */
function buildBootSector(c: Composer): void {
  c.setChannel(CH.PAD, GM.WARM_PAD, { vol: 74, pan: 64, reverb: 96 });
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 96, pan: 64, reverb: 20 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 68, pan: 74, reverb: 72 });
  c.setChannel(CH.LEAD, GM.SQUARE_LEAD, { vol: 72, pan: 56, reverb: 84 });
  c.setChannel(CH.BELL, GM.GLOCKENSPIEL, { vol: 54, pan: 82, reverb: 110 });
  c.setChannel(CH.DRUMS, 0, { vol: 86, reverb: 44 });

  const bar = c.bars(1);
  const beat = c.beats(1);
  // i — VI — III — VII, the spine of half the genre for a reason.
  const A = [c.tri(0, 4), c.tri(5, 3), c.tri(2, 4), c.tri(6, 3)];
  const B = [c.tri(3, 3), c.tri(0, 4), c.tri(5, 3), c.sev(4, 3)];
  let t = 0;

  c.section('intro', t);
  for (let b = 0; b < 4; b++) {
    c.chord(CH.PAD, A[b]!, t + b * bar, bar, 30 + b * 9);
    if (b >= 2) c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 72);
  }
  c.note(CH.BELL, c.d(0, 6), t + 2 * bar, c.bars(2), 44);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.PAD, t, A, 16, 50);
  bassRoots(c, CH.BASS, t, A, 16, -24, 90);
  pulseKit(c, t, 16);
  for (let b = 0; b < 16; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat, 46);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 42);
  }
  t += 16 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 60);
  bassRoots(c, CH.BASS, t, B, 8, -24, 86);
  // The melody only shows up here. Withholding it for 20 bars is what makes
  // its arrival feel like something rather than like bar 1 of a loop.
  c.phrase(
    CH.LEAD,
    t,
    [
      [c.d(4, 5), 1.5], [c.d(2, 5), 0.5], [c.d(0, 5), 2],
      [c.d(1, 5), 1], [c.d(2, 5), 1], [c.d(4, 5), 2],
      [c.d(6, 4), 1.5], [c.d(0, 5), 0.5], [c.d(2, 5), 2],
      [null, 1], [c.d(0, 5), 3],
    ],
    68,
  );
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.PAD, t, A, 16, 56);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 82);
  fourOnFloor(c, t, 16, { kick: 88, snare: 66, hat: 34 });
  for (let b = 0; b < 16; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat, 50);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 46);
    if (b % 4 === 0) c.note(CH.BELL, chord[2]! + 12, t + b * bar, beat * 2, 40);
  }
  c.phrase(
    CH.LEAD,
    t + 4 * bar,
    [
      [c.d(4, 5), 1.5], [c.d(2, 5), 0.5], [c.d(0, 5), 2],
      [c.d(1, 5), 1], [c.d(2, 5), 1], [c.d(4, 5), 2],
      [c.d(6, 5), 1.5], [c.d(4, 5), 0.5], [c.d(2, 5), 2],
      [null, 1], [c.d(0, 6), 3],
    ],
    74,
  );
  t += 16 * bar;

  c.section('outro', t);
  for (let b = 0; b < 4; b++) {
    c.chord(CH.PAD, A[b]!, t + b * bar, bar, 48 - b * 11);
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 74 - b * 17);
  }
  c.note(CH.BELL, c.d(0, 6), t, c.bars(4), 46);
}

/** Cold Uplink — the drive track. Four-on-the-floor, no apologies. */
function buildColdUplink(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_1, { vol: 100, pan: 64, reverb: 16 });
  c.setChannel(CH.PAD, GM.SWEEP_PAD, { vol: 70, pan: 64, reverb: 104 });
  c.setChannel(CH.LEAD, GM.SAW_LEAD, { vol: 80, pan: 58, reverb: 78 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 62, pan: 78, reverb: 70 });
  c.setChannel(CH.ARP, GM.CHIFF_LEAD, { vol: 56, pan: 62, reverb: 88 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_1, { vol: 54, pan: 64, reverb: 96 });
  c.setChannel(CH.DRUMS, 0, { vol: 92, reverb: 38 });

  const bar = c.bars(1);
  const A = [c.tri(0, 4), c.tri(6, 3), c.tri(5, 3), c.tri(4, 3)];
  const B = [c.tri(3, 3), c.tri(4, 3), c.tri(5, 3), c.tri(0, 4)];
  const hook: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 1], [c.d(2, 5), 1], [c.d(4, 5), 1.5], [c.d(2, 5), 0.5],
    [c.d(1, 5), 1], [c.d(0, 5), 1], [c.d(4, 4), 2],
    [c.d(0, 5), 1], [c.d(2, 5), 1], [c.d(6, 5), 1.5], [c.d(4, 5), 0.5],
    [c.d(2, 5), 2], [null, 2],
  ];
  let t = 0;

  c.section('intro', t);
  sustainChords(c, CH.PAD, t, A, 4, 44);
  pulsingBass(c, CH.BASS, t + 2 * bar, A.slice(2), 2, -24, 62);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.PAD, t, A, 16, 54);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 92);
  fourOnFloor(c, t, 16, { kick: 100, snare: 78 });
  offbeatStabs(c, CH.KEYS, t, A, 16, 48, 2);
  c.phrase(CH.LEAD, t + 8 * bar, hook, 72);
  t += 16 * bar;

  c.section('B', t);
  // Half-time breakdown: everything drops but the pad and a lone bass root.
  sustainChords(c, CH.PAD, t, B, 8, 68);
  sustainChords(c, CH.STRINGS, t, B, 8, 50, 1, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 84);
  halfTime(c, t, 8, { kick: 92, snare: 74, hat: 26 });
  arpRun(c, CH.ARP, t + 4 * bar, B.slice(0, 4), 4, 44);
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.PAD, t, A, 16, 60);
  sustainChords(c, CH.STRINGS, t, A, 16, 52, 1, 'upper');
  pulsingBass(c, CH.BASS, t, A, 16, -24, 98);
  fourOnFloor(c, t, 16, { kick: 104, snare: 82, hat: 46 });
  offbeatStabs(c, CH.KEYS, t, A, 16, 54, 2);
  arpRun(c, CH.ARP, t, A, 16, 48);
  c.phrase(CH.LEAD, t, hook, 82);
  c.phrase(CH.LEAD, t + 8 * bar, hook, 86);
  for (let b = 0; b < 4; b++) c.drum(DRUM.CRASH, t + b * 4 * bar, 74);
  t += 16 * bar;

  c.section('outro', t);
  sustainChords(c, CH.PAD, t, A, 4, 50);
  for (let b = 0; b < 4; b++) {
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 82 - b * 19);
    if (b < 3) c.drum(DRUM.KICK, t + b * bar, 92 - b * 24);
  }
}

/** Null Route — half-time menace. The one that plays while you wait to be found. */
function buildNullRoute(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 104, pan: 64, reverb: 12 });
  c.setChannel(CH.PAD, GM.METALLIC_PAD, { vol: 66, pan: 64, reverb: 112 });
  c.setChannel(CH.LEAD, GM.SCI_FI, { vol: 62, pan: 58, reverb: 100 });
  c.setChannel(CH.BELL, GM.TUBULAR_BELLS, { vol: 52, pan: 84, reverb: 118 });
  c.setChannel(CH.STRINGS, GM.BOWED_PAD, { vol: 56, pan: 64, reverb: 106 });
  c.setChannel(CH.DRUMS, 0, { vol: 90, reverb: 56 });

  const bar = c.bars(1);
  // Phrygian: the flat second does the work. Two chords, held a long time.
  const A = [c.tri(0, 3), c.tri(1, 3)];
  const B = [c.tri(0, 3), c.tri(6, 2), c.tri(1, 3), c.tri(0, 3)];
  let t = 0;

  c.section('intro', t);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 40);
  c.note(CH.BASS, c.d(0, 2), t, c.bars(4), 88);
  c.note(CH.BELL, c.d(0, 5), t + c.bars(2), c.bars(2), 40);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.PAD, t, A, 12, 52);
  bassRoots(c, CH.BASS, t, A, 12, -24, 100);
  halfTime(c, t, 12, { kick: 104, snare: 88, hat: 30 });
  for (let b = 0; b < 12; b += 4) {
    c.note(CH.BELL, c.d(b % 8 === 0 ? 0 : 1, 5), t + b * bar, bar * 2, 42);
  }
  t += 12 * bar;

  c.section('B', t);
  // Drums out entirely. The absence is the hook.
  sustainChords(c, CH.PAD, t, B, 8, 62);
  sustainChords(c, CH.STRINGS, t, B, 8, 54, 1, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 82);
  c.phrase(
    CH.LEAD,
    t + 2 * bar,
    [
      [c.d(1, 4), 3], [c.d(0, 4), 1],
      [c.d(6, 3), 2], [c.d(1, 4), 2],
      [null, 2], [c.d(0, 4), 6],
    ],
    58,
  );
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.PAD, t, A, 12, 58);
  sustainChords(c, CH.STRINGS, t, A, 12, 48, 1, 'upper');
  bassRoots(c, CH.BASS, t, A, 12, -24, 104);
  halfTime(c, t, 12, { kick: 108, snare: 94, hat: 38 });
  // Second pass adds a slow, unresolved lead over the same two chords.
  c.phrase(
    CH.LEAD,
    t + 4 * bar,
    [
      [c.d(4, 4), 4], [c.d(3, 4), 4],
      [c.d(1, 4), 4], [c.d(0, 4), 4],
      [c.d(1, 4), 8],
    ],
    62,
  );
  for (let b = 0; b < 12; b += 4) c.drum(DRUM.CRASH, t + b * bar, 66);
  t += 12 * bar;

  c.section('outro', t);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 46);
  c.note(CH.BASS, c.d(0, 2), t, c.bars(4), 76);
  c.note(CH.BELL, c.d(1, 5), t + bar, c.bars(3), 38);
}

// ════════════════════════════════════════════════════════════════════════════
// FACTORY — tier 2. The first wavetable card. Instruments that need samples.
// ════════════════════════════════════════════════════════════════════════════

/** Packet Storm — 170-odd BPM breakbeat. The Uplink debt, paid in full. */
function buildPacketStorm(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 104, pan: 64, reverb: 14 });
  c.setChannel(CH.PAD, GM.HALO_PAD, { vol: 62, pan: 64, reverb: 108 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 66, pan: 76, reverb: 80 });
  c.setChannel(CH.LEAD, GM.SAW_LEAD, { vol: 72, pan: 60, reverb: 82 });
  c.setChannel(CH.ARP, GM.MARIMBA, { vol: 54, pan: 52, reverb: 74 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_2, { vol: 50, pan: 64, reverb: 98 });
  c.setChannel(CH.DRUMS, 0, { vol: 94, reverb: 40 });

  const bar = c.bars(1);
  const A = [c.sev(0, 3), c.sev(0, 3), c.sev(5, 2), c.sev(4, 2)];
  const B = [c.sev(3, 2), c.sev(6, 2), c.sev(2, 3), c.sev(4, 2)];
  let t = 0;

  c.section('intro', t);
  sustainChords(c, CH.PAD, t, A, 4, 42);
  for (let b = 2; b < 4; b++) {
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 76);
  }
  t += 4 * bar;

  c.section('A', t);
  breakbeat(c, t, 24, c.rng, { kick: 100, snare: 90 });
  bassRoots(c, CH.BASS, t, A, 24, -24, 100);
  sustainChords(c, CH.PAD, t, A, 24, 48);
  offbeatStabs(c, CH.KEYS, t, A, 24, 50, 2);
  t += 24 * bar;

  c.section('B', t);
  // Drop to just the sub and the Rhodes — a breakbeat track earns its energy
  // by taking it away first.
  bassRoots(c, CH.BASS, t, B, 8, -24, 90);
  sustainChords(c, CH.PAD, t, B, 8, 62);
  sustainChords(c, CH.STRINGS, t, B, 8, 48, 1, 'upper');
  for (let b = 0; b < 8; b++) {
    c.chord(CH.KEYS, comp(B[b % B.length]!), t + b * bar, c.beats(2), 54);
  }
  arpRun(c, CH.ARP, t + 4 * bar, B, 4, 46);
  t += 8 * bar;

  c.section('A2', t);
  breakbeat(c, t, 24, c.rng, { kick: 104, snare: 96, hat: 44 });
  pulsingBass(c, CH.BASS, t, A, 24, -24, 96);
  sustainChords(c, CH.PAD, t, A, 24, 54);
  sustainChords(c, CH.STRINGS, t, A, 24, 46, 1, 'upper');
  offbeatStabs(c, CH.KEYS, t, A, 24, 56, 2);
  arpRun(c, CH.ARP, t + 12 * bar, A, 12, 50, 8);
  const stormHook: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 0.5], [c.d(2, 5), 0.5], [c.d(4, 5), 1], [c.d(2, 5), 1], [c.d(6, 4), 1],
    [c.d(0, 5), 0.5], [c.d(4, 5), 0.5], [c.d(6, 5), 1], [c.d(4, 5), 2],
    [null, 8],
  ];
  c.phrase(CH.LEAD, t + 8 * bar, stormHook, 76);
  c.phrase(
    CH.LEAD,
    t + 16 * bar,
    stormHook.map(([m, b]) => [m === null ? null : m + 12, b] as const),
    80,
  );
  t += 24 * bar;

  c.section('outro', t);
  breakbeat(c, t, 3, c.rng, { kick: 92, snare: 78, hat: 28 });
  bassRoots(c, CH.BASS, t, A, 4, -24, 78);
  sustainChords(c, CH.PAD, t, A, 4, 44);
}

/** Glass Relay — slow, wide, almost nothing happening. For long reading. */
function buildGlassRelay(c: Composer): void {
  c.setChannel(CH.PAD, GM.AGE_PAD, { vol: 72, pan: 64, reverb: 120 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 70, pan: 72, reverb: 96 });
  c.setChannel(CH.BELL, GM.CELESTA, { vol: 58, pan: 88, reverb: 116 });
  c.setChannel(CH.BASS, GM.FRETLESS_BASS, { vol: 82, pan: 64, reverb: 48 });
  c.setChannel(CH.STRINGS, GM.STRINGS, { vol: 56, pan: 56, reverb: 110 });
  c.setChannel(CH.LEAD, GM.FLUTE, { vol: 58, pan: 62, reverb: 106 });
  c.setChannel(CH.DRUMS, 0, { vol: 60, reverb: 80 });

  const bar = c.bars(1);
  const A = [c.sev(0, 4), c.sev(3, 3), c.sev(4, 3), c.sev(1, 4)];
  const B = [c.sev(5, 3), c.sev(2, 4), c.sev(3, 3), c.sev(0, 4)];
  let t = 0;

  c.section('intro', t);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 38);
  c.arp(CH.BELL, [c.d(0, 6), c.d(2, 6), c.d(4, 6)], t + c.bars(1), c.bars(2), 34);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.PAD, t, A, 12, 50);
  bassRoots(c, CH.BASS, t, A, 12, -24, 66);
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(1), c.beats(2), 44);
    if (b % 3 === 0) {
      c.arp(CH.BELL, [chord[0]! + 24, chord[1]! + 24], t + b * bar, c.beats(2), 32);
    }
  }
  t += 12 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 58);
  sustainChords(c, CH.STRINGS, t, B, 8, 46, 0, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 70);
  c.phrase(
    CH.LEAD,
    t,
    [
      [c.d(4, 6), 2], [c.d(2, 6), 2],
      [c.d(1, 6), 3], [c.d(0, 6), 1],
      [c.d(2, 6), 2], [c.d(4, 6), 2],
      [c.d(6, 6), 4],
      [null, 4], [c.d(0, 6), 4],
      [null, 8],
    ],
    54,
  );
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.PAD, t, A, 12, 54);
  sustainChords(c, CH.STRINGS, t, A, 12, 44, 0, 'upper');
  bassRoots(c, CH.BASS, t, A, 12, -24, 70);
  // The one time this track admits to a pulse.
  pulseKit(c, t + 4 * bar, 8, { kick: 52 });
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(1), c.beats(2), 48);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(3), c.beats(1), 40);
  }
  c.phrase(
    CH.LEAD,
    t + 6 * bar,
    [
      [c.d(0, 6), 3], [c.d(6, 5), 1],
      [c.d(4, 5), 4],
      [c.d(2, 5), 2], [c.d(4, 5), 2],
      [c.d(0, 6), 8],
    ],
    58,
  );
  t += 12 * bar;

  c.section('outro', t);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 44);
  c.note(CH.BASS, c.d(0, 2), t, c.bars(4), 58);
  c.arp(CH.BELL, [c.d(0, 6), c.d(4, 6), c.d(0, 7)], t + bar, c.bars(3), 36);
}

// ════════════════════════════════════════════════════════════════════════════
// FACTORY — tier 3.
// ════════════════════════════════════════════════════════════════════════════

/** Bounce Seven — dub techno. Named for the hop you should have varied. */
function buildBounceSeven(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 106, pan: 64, reverb: 10 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 64, pan: 80, reverb: 120 });
  c.setChannel(CH.PAD, GM.SWEEP_PAD, { vol: 62, pan: 64, reverb: 118 });
  c.setChannel(CH.BELL, GM.GLOCKENSPIEL, { vol: 48, pan: 50, reverb: 124 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_1, { vol: 48, pan: 64, reverb: 112 });
  c.setChannel(CH.ARP, GM.CLAV, { vol: 52, pan: 44, reverb: 92 });
  c.setChannel(CH.DRUMS, 0, { vol: 92, reverb: 62 });

  const bar = c.bars(1);
  const A = [c.tri(0, 3), c.tri(0, 3), c.tri(5, 2), c.tri(6, 2)];
  const B = [c.tri(3, 2), c.tri(4, 2), c.tri(0, 3), c.tri(0, 3)];
  let t = 0;

  c.section('intro', t);
  // Bass and hats alone for four bars — the genre's own handshake.
  for (let b = 0; b < 4; b++) {
    c.note(CH.BASS, c.d(0, 2), t + b * bar, bar, 84);
    for (let i = 0; i < 8; i++) {
      c.drum(DRUM.HAT_CLOSED, t + b * bar + i * c.beats(0.5), 26 + i * 2);
    }
  }
  t += 4 * bar;

  c.section('A', t);
  fourOnFloor(c, t, 16, { kick: 102, noSnare: true, hat: 36 });
  pulsingBass(c, CH.BASS, t, A, 16, -24, 98);
  offbeatStabs(c, CH.KEYS, t, A, 16, 52, 2);
  sustainChords(c, CH.PAD, t, A, 16, 44);
  for (let b = 0; b < 16; b += 4) c.drum(DRUM.CLAP, t + b * bar + c.beats(2), 70);
  t += 16 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 60);
  sustainChords(c, CH.STRINGS, t, B, 8, 48, 1, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 88);
  for (let b = 0; b < 8; b++) {
    for (let i = 0; i < 4; i++) {
      c.drum(DRUM.HAT_CLOSED, t + b * bar + i * c.beats(1) + c.beats(0.5), 32);
    }
    if (b % 2 === 1) c.drum(DRUM.RIDE, t + b * bar + c.beats(2), 44);
  }
  c.arp(CH.BELL, [c.d(0, 6), c.d(4, 6), c.d(2, 6), c.d(6, 5)], t + 4 * bar, c.bars(2), 40);
  t += 8 * bar;

  c.section('A2', t);
  fourOnFloor(c, t, 16, { kick: 106, noSnare: true, hat: 42 });
  pulsingBass(c, CH.BASS, t, A, 16, -24, 104);
  offbeatStabs(c, CH.KEYS, t, A, 16, 58, 2);
  sustainChords(c, CH.PAD, t, A, 16, 50);
  sustainChords(c, CH.STRINGS, t, A, 16, 42, 1, 'upper');
  arpRun(c, CH.ARP, t + 8 * bar, A, 8, 46);
  for (let b = 0; b < 16; b += 2) c.drum(DRUM.CLAP, t + b * bar + c.beats(2), 74);
  for (let b = 0; b < 16; b += 8) c.drum(DRUM.CRASH, t + b * bar, 64);
  t += 16 * bar;

  c.section('outro', t);
  for (let b = 0; b < 4; b++) {
    c.note(CH.BASS, c.d(0, 2), t + b * bar, bar, 86 - b * 20);
    c.chord(CH.PAD, A[0]!, t + b * bar, bar, 46 - b * 10);
    if (b < 2) {
      for (let i = 0; i < 4; i++) c.drum(DRUM.KICK, t + b * bar + i * c.beats(1), 96 - b * 30);
    }
  }
}

/** Carrier Lost — noir. A saxophone over a room that has already emptied. */
function buildCarrierLost(c: Composer): void {
  c.setChannel(CH.LEAD, GM.ALTO_SAX, { vol: 78, pan: 62, reverb: 106 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 70, pan: 76, reverb: 92 });
  c.setChannel(CH.BASS, GM.FRETLESS_BASS, { vol: 88, pan: 64, reverb: 44 });
  c.setChannel(CH.PAD, GM.WARM_PAD, { vol: 56, pan: 64, reverb: 116 });
  c.setChannel(CH.STRINGS, GM.STRINGS, { vol: 50, pan: 60, reverb: 108 });
  c.setChannel(CH.BELL, GM.VIBES, { vol: 52, pan: 86, reverb: 110 });
  c.setChannel(CH.DRUMS, 0, { vol: 74, reverb: 66 });

  const bar = c.bars(1);
  const beat = c.beats(1);
  const A = [c.sev(0, 3), c.sev(3, 3), c.sev(5, 2), c.sev(4, 3)];
  const B = [c.sev(2, 3), c.sev(5, 2), c.sev(1, 3), c.sev(4, 3)];

  /** Brushed kit: side-stick on 2 and 4, ride keeping the swing. */
  const brushes = (start: number, bars: number, vel = 44) => {
    const j = (n: number) => n + Math.round((c.rng() - 0.5) * 8);
    for (let b = 0; b < bars; b++) {
      const x = start + b * bar;
      c.drum(DRUM.KICK_SOFT, x, j(vel + 6));
      c.drum(DRUM.SIDE_STICK, x + beat, j(vel));
      c.drum(DRUM.SIDE_STICK, x + beat * 3, j(vel));
      for (const off of [0, 1, 1.66, 2, 3, 3.66]) {
        c.drum(DRUM.RIDE, x + Math.round(off * beat), j(vel - 4));
      }
      // Nobody plays a jazz bar twice. A dropped ride, a bell accent, a
      // pushed kick — small, and the difference between a kit and a click.
      if (c.rng() < 0.3) c.drum(DRUM.RIDE_BELL, x + Math.round(beat * 2.66), vel + 4);
      if (c.rng() < 0.25) c.drum(DRUM.KICK_SOFT, x + Math.round(beat * 2.5), vel - 12);
      if (c.rng() < 0.2) c.drum(DRUM.SIDE_STICK, x + Math.round(beat * 3.66), vel - 20);
    }
  };

  let t = 0;

  c.section('intro', t);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 40);
  for (let b = 0; b < 4; b++) c.chord(CH.KEYS, comp(A[b]!), t + b * bar, bar, 40);
  t += 4 * bar;

  c.section('A', t);
  brushes(t, 12);
  bassRoots(c, CH.BASS, t, A, 12, -24, 72);
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat * 2, 48);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 42);
  }
  c.phrase(
    CH.LEAD,
    t + 2 * bar,
    [
      [c.d(4, 5), 1.5], [c.d(3, 5), 0.5], [c.d(2, 5), 2],
      [c.d(0, 5), 1], [c.d(2, 5), 1], [c.d(1, 5), 2],
      [null, 1], [c.d(4, 5), 1], [c.d(6, 5), 2],
      [c.d(4, 5), 3], [null, 1],
    ],
    70,
  );
  t += 12 * bar;

  c.section('B', t);
  brushes(t, 8, 30);
  bassRoots(c, CH.BASS, t, B, 8, -24, 58);
  sustainChords(c, CH.PAD, t, B, 8, 54);
  sustainChords(c, CH.STRINGS, t, B, 8, 44, 1, 'upper');
  for (let b = 0; b < 8; b++) {
    c.arp(CH.BELL, B[b % B.length]!.slice(0, 3).map((n) => n + 12), t + b * bar, bar, 38);
  }
  t += 8 * bar;

  c.section('A2', t);
  brushes(t, 12, 50);
  bassRoots(c, CH.BASS, t, A, 12, -24, 78);
  sustainChords(c, CH.PAD, t, A, 12, 48);
  sustainChords(c, CH.STRINGS, t, A, 12, 42, 1, 'upper');
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat * 2, 52);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 46);
  }
  // The solo takes the same shape up an octave and refuses to land on the root.
  c.phrase(
    CH.LEAD,
    t,
    [
      [c.d(4, 5), 1.5], [c.d(3, 5), 0.5], [c.d(2, 5), 2],
      [c.d(0, 6), 1], [c.d(6, 5), 1], [c.d(4, 5), 2],
      [c.d(2, 5), 1.5], [c.d(4, 5), 0.5], [c.d(6, 5), 2],
      [c.d(1, 6), 4],
    ],
    78,
  );
  c.phrase(
    CH.LEAD,
    t + 8 * bar,
    [
      [c.d(2, 5), 2], [c.d(4, 5), 2],
      [c.d(3, 5), 3], [c.d(2, 5), 1],
      [c.d(1, 5), 6], [null, 2],
    ],
    68,
  );
  t += 12 * bar;

  c.section('outro', t);
  for (let b = 0; b < 4; b++) {
    c.chord(CH.KEYS, comp(A[b]!), t + b * bar, bar, 42 - b * 8);
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 64 - b * 14);
  }
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 42);
  c.note(CH.LEAD, c.d(2, 5), t + c.bars(2), c.bars(2), 56);
}

// ════════════════════════════════════════════════════════════════════════════
// FACTORY — tier 4. The showpiece. This is what the top card is for.
// ════════════════════════════════════════════════════════════════════════════

/** Aurora Sixty-Four — every channel at once, because now you can. */
function buildAuroraSixtyFour(c: Composer): void {
  c.setChannel(CH.STRINGS, GM.STRINGS, { vol: 76, pan: 58, reverb: 110, chorus: 40 });
  c.setChannel(CH.PAD, GM.CHOIR_PAD, { vol: 66, pan: 70, reverb: 122, chorus: 30 });
  c.setChannel(CH.BASS, GM.SYNTH_BASS_1, { vol: 100, pan: 64, reverb: 24 });
  c.setChannel(CH.LEAD, GM.SAW_LEAD, { vol: 80, pan: 56, reverb: 88, chorus: 50 });
  c.setChannel(CH.EXTRA, GM.SYNTH_BRASS_1, { vol: 72, pan: 78, reverb: 84 });
  c.setChannel(CH.ARP, GM.CHIFF_LEAD, { vol: 56, pan: 46, reverb: 96 });
  c.setChannel(CH.BELL, GM.TUBULAR_BELLS, { vol: 58, pan: 90, reverb: 120 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 58, pan: 82, reverb: 90 });
  c.setChannel(CH.EXTRA2, GM.CHOIR_AAH, { vol: 54, pan: 58, reverb: 124 });
  c.setChannel(CH.DRUMS, 0, { vol: 96, reverb: 58 });

  const bar = c.bars(1);
  const A = [c.tri(0, 4), c.tri(4, 3), c.tri(5, 3), c.tri(3, 3)];
  const B = [c.tri(5, 3), c.tri(2, 4), c.tri(3, 3), c.tri(4, 3)];
  const fanfare: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 1], [c.d(2, 5), 1], [c.d(4, 5), 2],
    [c.d(3, 5), 1], [c.d(2, 5), 1], [c.d(0, 5), 2],
    [c.d(4, 5), 1.5], [c.d(6, 5), 0.5], [c.d(7, 5), 4],
  ];
  let t = 0;

  c.section('intro', t);
  sustainChords(c, CH.PAD, t, A, 4, 40);
  sustainChords(c, CH.EXTRA2, t, A, 4, 34, 1);
  c.note(CH.BELL, c.d(4, 5), t, c.bars(2), 54);
  c.note(CH.BASS, c.d(0, 2), t + c.bars(2), c.bars(2), 78);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.STRINGS, t, A, 16, 62, 1, 'upper');
  sustainChords(c, CH.PAD, t, A, 16, 48);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 94);
  fourOnFloor(c, t, 16, { kick: 98, snare: 78, hat: 40 });
  arpRun(c, CH.ARP, t, A, 16, 48, 8);
  for (let b = 0; b < 16; b++) {
    c.chord(CH.KEYS, comp(A[b % A.length]!).slice(-2), t + b * bar + c.beats(0.5), c.beats(1), 42);
  }
  c.phrase(CH.LEAD, t + 8 * bar, fanfare, 76);
  t += 16 * bar;

  c.section('B', t);
  sustainChords(c, CH.STRINGS, t, B, 8, 70, 1, 'upper');
  sustainChords(c, CH.PAD, t, B, 8, 56);
  sustainChords(c, CH.EXTRA2, t, B, 8, 46, 1);
  bassRoots(c, CH.BASS, t, B, 8, -24, 88);
  halfTime(c, t, 8, { kick: 94, snare: 82, hat: 30 });
  for (let b = 0; b < 8; b++) {
    // Brass answers the strings a bar behind — the call-and-response is the
    // only reason this section exists.
    if (b % 2 === 1) c.chord(CH.EXTRA, up(B[b % B.length]!), t + b * bar, c.beats(2), 62);
  }
  c.note(CH.BELL, c.d(4, 5), t, c.bars(4), 50);
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.STRINGS, t, A, 16, 72, 1, 'upper');
  sustainChords(c, CH.PAD, t, A, 16, 56);
  sustainChords(c, CH.EXTRA2, t, A, 16, 48, 1);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 100);
  fourOnFloor(c, t, 16, { kick: 104, snare: 84, hat: 48 });
  arpRun(c, CH.ARP, t, A, 16, 54, 8);
  for (let b = 0; b < 16; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord).slice(-2), t + b * bar + c.beats(0.5), c.beats(1), 46);
    if (b % 4 === 0) c.chord(CH.EXTRA, up(chord), t + b * bar, c.beats(3), 66);
    if (b % 8 === 0) c.drum(DRUM.CRASH, t + b * bar, 80);
  }
  c.phrase(CH.LEAD, t, fanfare, 84);
  // Octave-up restatement — the moment the card is paying for.
  c.phrase(
    CH.LEAD,
    t + 8 * bar,
    fanfare.map(([m, b]) => [m === null ? null : m + 12, b] as const),
    88,
  );
  c.note(CH.BELL, c.d(0, 6), t + 8 * bar, c.bars(4), 58);
  t += 16 * bar;

  c.section('outro', t);
  sustainChords(c, CH.STRINGS, t, A, 4, 58, 1, 'upper');
  sustainChords(c, CH.PAD, t, A, 4, 46);
  for (let b = 0; b < 4; b++) {
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 84 - b * 18);
  }
  c.note(CH.BELL, c.d(4, 6), t, c.bars(4), 56);
  c.chord(CH.EXTRA2, c.tri(0, 4), t, c.bars(4), 44);
}

// ════════════════════════════════════════════════════════════════════════════
// DROPS — found in the world, or posted to you by someone who was here first.
// ════════════════════════════════════════════════════════════════════════════

/**
 * Phantom Carrier — the previous owner's own release. The story track: it is
 * mailed to you early, before you have anything to play it on.
 */
function buildPhantomCarrier(c: Composer): void {
  c.setChannel(CH.PAD, GM.ATMOSPHERE, { vol: 70, pan: 64, reverb: 127 });
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 92, pan: 64, reverb: 30 });
  c.setChannel(CH.BELL, GM.MUSIC_BOX, { vol: 60, pan: 84, reverb: 122 });
  c.setChannel(CH.STRINGS, GM.BOWED_PAD, { vol: 58, pan: 56, reverb: 118 });
  c.setChannel(CH.LEAD, GM.SYNTH_VOICE, { vol: 62, pan: 56, reverb: 114 });
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 56, pan: 76, reverb: 100 });
  c.setChannel(CH.DRUMS, 0, { vol: 68, reverb: 76 });

  const bar = c.bars(1);
  // Harmonic minor — the raised seventh is what makes it sound like a warning.
  const A = [c.tri(0, 3), c.tri(5, 2), c.tri(4, 3), c.tri(0, 3)];
  const B = [c.tri(3, 2), c.tri(6, 2), c.tri(4, 3), c.tri(5, 2)];
  /** The music-box figure. It is the whole identity of the piece. */
  const boxFigure = [c.d(0, 6), c.d(2, 6), c.d(4, 6), c.d(2, 6), c.d(6, 5), c.d(0, 6)];
  let t = 0;

  c.section('intro', t);
  // Music box alone, no accompaniment. Someone left this running.
  c.arp(CH.BELL, boxFigure, t, c.bars(2), 44, 0.8);
  c.arp(CH.BELL, boxFigure, t + c.bars(2), c.bars(2), 38, 0.8);
  c.chord(CH.PAD, A[0]!, t + c.bars(2), c.bars(2), 30);
  t += 4 * bar;

  c.section('A', t);
  sustainChords(c, CH.PAD, t, A, 12, 48);
  bassRoots(c, CH.BASS, t, A, 12, -24, 82);
  for (let b = 0; b < 12; b++) {
    if (b % 2 === 0) c.arp(CH.BELL, boxFigure, t + b * bar, bar, 40, 0.8);
    c.chord(CH.KEYS, comp(A[b % A.length]!), t + b * bar + c.beats(2), c.beats(2), 38);
  }
  pulseKit(c, t + 4 * bar, 8, { kick: 62 });
  t += 12 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 58);
  sustainChords(c, CH.STRINGS, t, B, 8, 50, 1, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 78);
  c.phrase(
    CH.LEAD,
    t,
    [
      [c.d(0, 5), 4],
      [c.d(6, 4), 2], [c.d(4, 4), 2],
      [c.d(3, 4), 4],
      [c.d(4, 4), 2], [c.d(0, 5), 2],
      [null, 4], [c.d(6, 4), 4],
      [c.d(0, 5), 8],
    ],
    58,
  );
  t += 8 * bar;

  c.section('A2', t);
  sustainChords(c, CH.PAD, t, A, 12, 54);
  sustainChords(c, CH.STRINGS, t, A, 12, 46, 1, 'upper');
  bassRoots(c, CH.BASS, t, A, 12, -24, 86);
  halfTime(c, t, 12, { kick: 84, snare: 66, hat: 24 });
  // The box figure comes back inverted — the same room, someone else in it.
  for (let b = 0; b < 12; b++) {
    if (b % 2 === 0) {
      c.arp(CH.BELL, [...boxFigure].reverse(), t + b * bar, bar, 42, 0.8);
    }
    c.chord(CH.KEYS, comp(A[b % A.length]!), t + b * bar + c.beats(2), c.beats(2), 42);
  }
  c.phrase(
    CH.LEAD,
    t + 6 * bar,
    [
      [c.d(4, 5), 4], [c.d(6, 4), 4],
      [c.d(0, 5), 4], [null, 4],
      [c.d(6, 4), 8],
    ],
    62,
  );
  t += 12 * bar;

  c.section('outro', t);
  // Ends the way it started, and then stops mid-figure.
  c.arp(CH.BELL, boxFigure, t, c.bars(2), 40, 0.8);
  c.arp(CH.BELL, boxFigure.slice(0, 3), t + c.bars(2), c.bars(1), 32, 0.8);
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 40);
  c.note(CH.BASS, c.d(0, 2), t, c.bars(3), 64);
}

/** Hex Bloom — bright, fast, cheerful. The trainer's taste, not yours. */
function buildHexBloom(c: Composer): void {
  c.setChannel(CH.LEAD, GM.SQUARE_LEAD, { vol: 80, pan: 60, reverb: 70 });
  c.setChannel(CH.ARP, GM.MARIMBA, { vol: 62, pan: 50, reverb: 76 });
  // The bass used to lead this mix: the bright, buzzy SYNTH_BASS_1 at vol 96,
  // driving eighths in the sub-octave, on top of an otherwise thin marimba/clav
  // arrangement — so it read as the loudest, punchiest, lowest thing in the
  // room. Warmer patch, pulled back in level, a touch more space to sit under
  // rather than in front. It still drives; it no longer dominates.
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 82, pan: 64, reverb: 26 });
  c.setChannel(CH.KEYS, GM.CLAV, { vol: 60, pan: 78, reverb: 66 });
  c.setChannel(CH.PAD, GM.POLYSYNTH_PAD, { vol: 58, pan: 64, reverb: 96 });
  c.setChannel(CH.BELL, GM.CELESTA, { vol: 52, pan: 88, reverb: 100 });
  c.setChannel(CH.DRUMS, 0, { vol: 90, reverb: 34 });

  const bar = c.bars(1);
  const A = [c.tri(0, 4), c.tri(5, 3), c.tri(3, 3), c.tri(4, 3)];
  const B = [c.tri(2, 4), c.tri(5, 3), c.tri(0, 4), c.tri(4, 3)];
  const hook: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 0.5], [c.d(1, 5), 0.5], [c.d(2, 5), 1], [c.d(4, 5), 1], [c.d(2, 5), 1],
    [c.d(5, 5), 0.5], [c.d(4, 5), 0.5], [c.d(2, 5), 1], [c.d(0, 5), 2],
    [c.d(6, 4), 1], [c.d(0, 5), 1], [c.d(2, 5), 2],
    [null, 4],
  ];
  let t = 0;

  c.section('intro', t);
  arpRun(c, CH.ARP, t, A, 4, 44);
  c.note(CH.BASS, c.d(0, 2), t + c.bars(2), c.bars(2), 78);
  t += 4 * bar;

  c.section('A', t);
  arpRun(c, CH.ARP, t, A, 16, 54, 8);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 80);
  fourOnFloor(c, t, 16, { kick: 96, snare: 76, hat: 40 });
  offbeatStabs(c, CH.KEYS, t, A, 16, 46, 2);
  c.phrase(CH.LEAD, t + 4 * bar, hook, 78);
  c.phrase(CH.LEAD, t + 12 * bar, hook, 78);
  t += 16 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 60);
  bassRoots(c, CH.BASS, t, B, 8, -24, 78);
  pulseKit(c, t, 8, { kick: 76 });
  for (let b = 0; b < 8; b++) {
    c.arp(CH.BELL, B[b % B.length]!.map((n) => n + 12), t + b * bar, bar, 44);
  }
  t += 8 * bar;

  c.section('A2', t);
  arpRun(c, CH.ARP, t, A, 16, 58);
  pulsingBass(c, CH.BASS, t, A, 16, -24, 86);
  fourOnFloor(c, t, 16, { kick: 100, snare: 80, hat: 46 });
  offbeatStabs(c, CH.KEYS, t, A, 16, 52, 2);
  sustainChords(c, CH.PAD, t, A, 16, 44);
  // Second pass harmonises the hook a third above — same tune, more of it.
  // `c.third` walks the scale rather than adding a fixed interval, so the
  // harmony bends with the key instead of fighting the chord underneath.
  c.phrase(CH.LEAD, t, hook, 82);
  c.phrase(CH.LEAD, t + 8 * bar, hook, 84);
  c.phrase(
    CH.LEAD,
    t + 8 * bar,
    hook.map(([m, b]) => [m === null ? null : c.third(m), b] as const),
    52,
  );
  t += 16 * bar;

  c.section('outro', t);
  arpRun(c, CH.ARP, t, A, 3, 48);
  bassRoots(c, CH.BASS, t, A, 4, -24, 76);
  c.chord(CH.PAD, A[0]!, t + 3 * bar, bar, 46);
  c.note(CH.BELL, c.d(0, 6), t + 3 * bar, bar, 44);
}

/** Deadman Switch — the fastest thing in the collection. Pure adrenaline. */
function buildDeadmanSwitch(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 108, pan: 64, reverb: 8 });
  c.setChannel(CH.LEAD, GM.SAW_LEAD, { vol: 84, pan: 58, reverb: 72 });
  c.setChannel(CH.ARP, GM.SQUARE_LEAD, { vol: 58, pan: 48, reverb: 80 });
  c.setChannel(CH.PAD, GM.SWEEP_PAD, { vol: 60, pan: 64, reverb: 108 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_2, { vol: 54, pan: 64, reverb: 100 });
  c.setChannel(CH.EXTRA, GM.SYNTH_BRASS_1, { vol: 66, pan: 74, reverb: 78 });
  c.setChannel(CH.DRUMS, 0, { vol: 98, reverb: 30 });

  const bar = c.bars(1);
  const A = [c.tri(0, 3), c.tri(0, 3), c.tri(1, 3), c.tri(6, 2)];
  const B = [c.tri(3, 2), c.tri(1, 3), c.tri(4, 2), c.tri(0, 3)];
  let t = 0;

  c.section('intro', t);
  for (let b = 0; b < 4; b++) {
    c.note(CH.BASS, c.d(0, 2), t + b * bar, bar, 70 + b * 10);
    for (let i = 0; i < 16; i++) {
      c.drum(DRUM.HAT_CLOSED, t + b * bar + i * c.beats(0.25), 18 + b * 5 + (i % 2) * 6);
    }
  }
  c.drum(DRUM.CRASH, t + 4 * bar - c.beats(0.5), 80);
  t += 4 * bar;

  c.section('A', t);
  fourOnFloor(c, t, 20, { kick: 108, snare: 92, hat: 44 });
  pulsingBass(c, CH.BASS, t, A, 20, -24, 106);
  sustainChords(c, CH.PAD, t, A, 20, 44);
  arpRun(c, CH.ARP, t + 8 * bar, A, 12, 50);
  t += 20 * bar;

  c.section('B', t);
  halfTime(c, t, 8, { kick: 104, snare: 96, hat: 34 });
  bassRoots(c, CH.BASS, t, B, 8, -24, 96);
  sustainChords(c, CH.PAD, t, B, 8, 62);
  sustainChords(c, CH.STRINGS, t, B, 8, 52, 1, 'upper');
  for (let b = 4; b < 8; b++) {
    c.chord(CH.EXTRA, up(B[b % B.length]!), t + b * bar, c.beats(2), 52 + (b - 4) * 9);
  }
  t += 8 * bar;

  c.section('A2', t);
  fourOnFloor(c, t, 24, { kick: 112, snare: 96, hat: 50 });
  pulsingBass(c, CH.BASS, t, A, 24, -24, 110);
  sustainChords(c, CH.PAD, t, A, 24, 50);
  sustainChords(c, CH.STRINGS, t, A, 24, 46, 1, 'upper');
  arpRun(c, CH.ARP, t, A, 24, 54);
  // The lead is held back until the very last stretch of the track.
  const switchHook: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 1], [c.d(1, 5), 1], [c.d(0, 5), 1], [c.d(6, 4), 1],
    [c.d(4, 4), 2], [c.d(1, 5), 2],
    [c.d(0, 5), 1], [c.d(4, 5), 1], [c.d(1, 5), 2],
    [c.d(0, 5), 4],
  ];
  c.phrase(CH.LEAD, t + 8 * bar, switchHook, 88);
  c.phrase(CH.LEAD, t + 16 * bar, switchHook, 92);
  c.phrase(
    CH.EXTRA,
    t + 16 * bar,
    switchHook.map(([m, b]) => [m === null ? null : c.third(m), b] as const),
    62,
  );
  for (let b = 0; b < 24; b += 4) c.drum(DRUM.CRASH, t + b * bar, 76);
  t += 24 * bar;

  c.section('outro', t);
  // Stops dead rather than fading. It is called Deadman Switch.
  for (let b = 0; b < 2; b++) {
    fourOnFloor(c, t + b * bar, 1, { kick: 106, snare: 90, hat: 40 });
    c.note(CH.BASS, c.d(0, 2), t + b * bar, bar, 104);
  }
  c.chord(CH.PAD, A[0]!, t + 2 * bar, c.bars(2), 54);
  c.note(CH.BASS, c.d(0, 2), t + 2 * bar, c.beats(1), 100);
}

/** She Is A Histogram — for GHOST_7. Beautiful, and it is watching you. */
function buildSheIsAHistogram(c: Composer): void {
  c.setChannel(CH.PAD, GM.METALLIC_PAD, { vol: 68, pan: 64, reverb: 124 });
  c.setChannel(CH.ARP, GM.CHIFF_LEAD, { vol: 60, pan: 44, reverb: 106 });
  c.setChannel(CH.BASS, GM.SYNTH_BASS_2, { vol: 94, pan: 64, reverb: 26 });
  c.setChannel(CH.LEAD, GM.SYNTH_VOICE, { vol: 64, pan: 62, reverb: 118 });
  c.setChannel(CH.BELL, GM.GLOCKENSPIEL, { vol: 50, pan: 92, reverb: 126 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_1, { vol: 52, pan: 64, reverb: 112 });
  c.setChannel(CH.DRUMS, 0, { vol: 80, reverb: 70 });

  const bar = c.bars(1);
  const A = [c.tri(0, 3), c.tri(6, 2), c.tri(0, 3), c.tri(2, 3)];
  const B = [c.tri(5, 2), c.tri(3, 2), c.tri(6, 2), c.tri(4, 2)];
  let t = 0;

  c.section('intro', t);
  // A repeating four-note cell. It does not develop. That is the point.
  const cell = [c.d(0, 5), c.d(2, 5), c.d(1, 5), c.d(4, 5)];
  for (let b = 0; b < 4; b++) c.arp(CH.ARP, cell, t + b * bar, bar, 34 + b * 6);
  c.chord(CH.PAD, A[0]!, t + c.bars(2), c.bars(2), 34);
  t += 4 * bar;

  c.section('A', t);
  for (let b = 0; b < 16; b++) c.arp(CH.ARP, cell, t + b * bar, bar, 52);
  sustainChords(c, CH.PAD, t, A, 16, 48);
  bassRoots(c, CH.BASS, t, A, 16, -24, 88);
  halfTime(c, t + 4 * bar, 12, { kick: 88, snare: 70, hat: 22 });
  t += 16 * bar;

  c.section('B', t);
  sustainChords(c, CH.PAD, t, B, 8, 60);
  sustainChords(c, CH.STRINGS, t, B, 8, 50, 1, 'upper');
  bassRoots(c, CH.BASS, t, B, 8, -24, 82);
  c.phrase(
    CH.LEAD,
    t + bar,
    [
      [c.d(2, 5), 3], [c.d(1, 5), 1],
      [c.d(0, 5), 4],
      [c.d(6, 4), 2], [c.d(1, 5), 2],
      [c.d(0, 5), 4],
      [null, 4], [c.d(4, 5), 4],
    ],
    60,
  );
  t += 8 * bar;

  c.section('A2', t);
  // Same cell, but now one note of it has been changed. Nothing else moved.
  const cellAltered = [c.d(0, 5), c.d(2, 5), c.d(1, 5), c.d(5, 5)];
  for (let b = 0; b < 16; b++) {
    c.arp(CH.ARP, b % 4 === 3 ? cellAltered : cell, t + b * bar, bar, 56);
  }
  sustainChords(c, CH.PAD, t, A, 16, 54);
  sustainChords(c, CH.STRINGS, t, A, 16, 44, 1, 'upper');
  bassRoots(c, CH.BASS, t, A, 16, -24, 92);
  halfTime(c, t, 16, { kick: 92, snare: 76, hat: 28 });
  for (let b = 0; b < 16; b += 4) c.note(CH.BELL, c.d(0, 6), t + b * bar, bar, 40);
  t += 16 * bar;

  c.section('outro', t);
  for (let b = 0; b < 4; b++) {
    c.arp(CH.ARP, cell, t + b * bar, bar, 48 - b * 11);
  }
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 42);
  c.note(CH.BASS, c.d(0, 2), t, c.bars(4), 70);
  c.note(CH.BELL, c.d(1, 6), t + c.bars(3), bar, 36);
}

/** Saltwater Protocol — warm, dorian, unhurried. Somebody's day off. */
function buildSaltwaterProtocol(c: Composer): void {
  c.setChannel(CH.KEYS, GM.RHODES, { vol: 74, pan: 74, reverb: 92 });
  c.setChannel(CH.BASS, GM.FINGER_BASS, { vol: 88, pan: 64, reverb: 40 });
  c.setChannel(CH.PAD, GM.WARM_PAD, { vol: 62, pan: 64, reverb: 112 });
  c.setChannel(CH.LEAD, GM.FLUTE, { vol: 62, pan: 56, reverb: 102 });
  c.setChannel(CH.ARP, GM.NYLON_GUITAR, { vol: 60, pan: 46, reverb: 84 });
  c.setChannel(CH.BELL, GM.VIBES, { vol: 52, pan: 88, reverb: 108 });
  c.setChannel(CH.DRUMS, 0, { vol: 72, reverb: 60 });

  const bar = c.bars(1);
  const beat = c.beats(1);
  // Dorian: minor with a major sixth. Melancholy that isn't sad.
  const A = [c.sev(0, 3), c.sev(3, 3), c.sev(0, 3), c.sev(4, 3)];
  const B = [c.sev(1, 3), c.sev(4, 3), c.sev(5, 2), c.sev(0, 3)];

  const bossa = (start: number, bars: number, vel = 42) => {
    const j = (n: number) => n + Math.round((c.rng() - 0.5) * 8);
    for (let b = 0; b < bars; b++) {
      const x = start + b * bar;
      c.drum(DRUM.KICK_SOFT, x, j(vel + 12));
      c.drum(DRUM.KICK_SOFT, x + Math.round(beat * 2.5), j(vel));
      // The bossa clave alternates across the bar pair; playing one half of it
      // over and over is the thing that makes a bossa sound like a preset.
      c.drum(DRUM.SIDE_STICK, x + beat, j(vel + 4));
      c.drum(DRUM.SIDE_STICK, x + beat * (b % 2 === 0 ? 3 : 2.5), j(vel + 4));
      for (const off of [0.5, 1.5, 2.5, 3.5]) {
        c.drum(DRUM.SHAKER, x + Math.round(off * beat), j(vel - 12));
      }
      if (c.rng() < 0.25) c.drum(DRUM.TAMBOURINE, x + Math.round(beat * 1.75), vel - 16);
    }
  };

  let t = 0;

  c.section('intro', t);
  // The pad opens with the outro's chord already sounding — the track loops,
  // and coming back to a bare arpeggio after a nine-voice ending lurches.
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 34);
  for (let b = 0; b < 4; b++) c.arp(CH.ARP, up(A[b]!), t + b * bar, bar, 42);
  c.note(CH.BASS, A[0]![0]! - 24, t, c.bars(2), 52);
  t += 4 * bar;

  c.section('A', t);
  bossa(t, 12);
  bassRoots(c, CH.BASS, t, A, 12, -24, 74);
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat, 50);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 44);
    c.arp(CH.ARP, up(chord), t + b * bar, bar, 40);
  }
  t += 12 * bar;

  c.section('B', t);
  bossa(t, 8, 36);
  sustainChords(c, CH.PAD, t, B, 8, 56);
  bassRoots(c, CH.BASS, t, B, 8, -24, 72);
  c.phrase(
    CH.LEAD,
    t,
    [
      [c.d(2, 5), 1.5], [c.d(4, 5), 0.5], [c.d(5, 5), 2],
      [c.d(4, 5), 1], [c.d(2, 5), 1], [c.d(0, 5), 2],
      [c.d(1, 5), 1.5], [c.d(2, 5), 0.5], [c.d(4, 5), 2],
      [c.d(5, 5), 4],
      [null, 8],
    ],
    60,
  );
  t += 8 * bar;

  c.section('A2', t);
  bossa(t, 12, 46);
  bassRoots(c, CH.BASS, t, A, 12, -24, 78);
  sustainChords(c, CH.PAD, t, A, 12, 46);
  for (let b = 0; b < 12; b++) {
    const chord = A[b % A.length]!;
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(0.5), beat, 54);
    c.chord(CH.KEYS, comp(chord), t + b * bar + c.beats(2.5), beat, 48);
    // Guitar sits out the second pass — the vibes take its place.
    if (b % 2 === 0) c.arp(CH.BELL, chord.map((n) => n + 12), t + b * bar, bar, 40);
  }
  c.phrase(
    CH.LEAD,
    t + 4 * bar,
    [
      [c.d(5, 5), 2], [c.d(4, 5), 2],
      [c.d(2, 5), 3], [c.d(1, 5), 1],
      [c.d(0, 5), 4],
      [c.d(4, 5), 2], [c.d(2, 5), 2],
      [c.d(0, 5), 4],
    ],
    64,
  );
  t += 12 * bar;

  c.section('outro', t);
  bossa(t, 2, 34);
  for (let b = 0; b < 4; b++) {
    c.chord(CH.KEYS, comp(A[b]!), t + b * bar, bar, 46 - b * 9);
    c.note(CH.BASS, A[b]![0]! - 24, t + b * bar, bar, 66 - b * 14);
  }
  c.chord(CH.PAD, A[0]!, t, c.bars(4), 42);
}

/** Overclock The Planet — the movie homage. Big, silly, entirely sincere. */
function buildOverclockThePlanet(c: Composer): void {
  c.setChannel(CH.BASS, GM.SYNTH_BASS_1, { vol: 102, pan: 64, reverb: 20 });
  c.setChannel(CH.LEAD, GM.SAW_LEAD, { vol: 82, pan: 58, reverb: 84, chorus: 40 });
  c.setChannel(CH.EXTRA, GM.SYNTH_BRASS_1, { vol: 74, pan: 76, reverb: 80 });
  c.setChannel(CH.ARP, GM.SQUARE_LEAD, { vol: 58, pan: 46, reverb: 88 });
  c.setChannel(CH.PAD, GM.POLYSYNTH_PAD, { vol: 62, pan: 64, reverb: 104 });
  c.setChannel(CH.STRINGS, GM.SYNTH_STRINGS_1, { vol: 56, pan: 64, reverb: 100 });
  c.setChannel(CH.DRUMS, 0, { vol: 96, reverb: 42 });

  const bar = c.bars(1);
  const A = [c.tri(0, 4), c.tri(5, 3), c.tri(6, 3), c.tri(4, 3)];
  const B = [c.tri(3, 3), c.tri(4, 3), c.tri(5, 3), c.tri(6, 3)];
  const anthem: ReadonlyArray<readonly [number | null, number]> = [
    [c.d(0, 5), 1.5], [c.d(2, 5), 0.5], [c.d(4, 5), 1], [c.d(2, 5), 1],
    [c.d(6, 5), 2], [c.d(4, 5), 2],
    [c.d(2, 5), 1.5], [c.d(0, 5), 0.5], [c.d(6, 4), 2],
    [c.d(0, 5), 4],
  ];
  let t = 0;

  c.section('intro', t);
  breakbeat(c, t, 4, c.rng, { kick: 90, snare: 78, hat: 30 });
  sustainChords(c, CH.PAD, t, A, 4, 44);
  c.note(CH.BASS, c.d(0, 2), t + c.bars(2), c.bars(2), 84);
  t += 4 * bar;

  c.section('A', t);
  breakbeat(c, t, 20, c.rng, { kick: 102, snare: 90, hat: 40 });
  pulsingBass(c, CH.BASS, t, A, 20, -24, 96);
  sustainChords(c, CH.PAD, t, A, 20, 48);
  arpRun(c, CH.ARP, t + 8 * bar, A, 12, 48);
  c.phrase(CH.LEAD, t + 4 * bar, anthem, 78);
  c.phrase(CH.LEAD, t + 14 * bar, anthem, 74);
  t += 20 * bar;

  c.section('B', t);
  halfTime(c, t, 8, { kick: 96, snare: 86, hat: 30 });
  bassRoots(c, CH.BASS, t, B, 8, -24, 90);
  sustainChords(c, CH.PAD, t, B, 8, 62);
  sustainChords(c, CH.STRINGS, t, B, 8, 52, 1, 'upper');
  for (let b = 2; b < 8; b += 2) {
    c.chord(CH.EXTRA, up(B[b % B.length]!), t + b * bar, c.beats(3), 68);
  }
  t += 8 * bar;

  c.section('A2', t);
  breakbeat(c, t, 24, c.rng, { kick: 106, snare: 94, hat: 48 });
  pulsingBass(c, CH.BASS, t, A, 24, -24, 102);
  sustainChords(c, CH.PAD, t, A, 24, 54);
  sustainChords(c, CH.STRINGS, t, A, 24, 48, 1, 'upper');
  arpRun(c, CH.ARP, t, A, 24, 54);
  c.phrase(CH.LEAD, t, anthem, 84);
  // Brass doubles the anthem an octave down on the last pass. Subtlety is not
  // what this track is for.
  c.phrase(
    CH.EXTRA,
    t + 8 * bar,
    anthem.map(([m, b]) => [m === null ? null : m - 12, b] as const),
    70,
  );
  c.phrase(CH.LEAD, t + 8 * bar, anthem, 88);
  c.phrase(CH.LEAD, t + 16 * bar, anthem, 90);
  c.phrase(
    CH.EXTRA,
    t + 16 * bar,
    anthem.map(([m, b]) => [m === null ? null : m - 12, b] as const),
    74,
  );
  for (let b = 0; b < 24; b += 8) c.drum(DRUM.CRASH, t + b * bar, 82);
  t += 24 * bar;

  c.section('outro', t);
  breakbeat(c, t, 2, c.rng, { kick: 96, snare: 82, hat: 32 });
  bassRoots(c, CH.BASS, t, A, 4, -24, 82);
  sustainChords(c, CH.PAD, t, A, 4, 48);
  c.chord(CH.EXTRA, c.tri(0, 4), t + 3 * bar, bar, 62);
}

// ════════════════════════════════════════════════════════════════════════════
// Catalogue
// ════════════════════════════════════════════════════════════════════════════

export const TRACKS: readonly CatalogTrack[] = [
  // ── factory · tier 1 ──
  {
    id: 'boot-sector',
    title: 'Boot Sector',
    artist: 'vx_ansi',
    group: 'NULLSET',
    year: 2044,
    bpm: 92,
    mood: 'drift',
    root: 9, // A
    scale: 'natural_minor',
    origin: 'factory',
    tier: 1,
    nfo: nfo(`  BOOT SECTOR — vx_ansi / NULLSET · 2044
  written on a machine that was not mine, in a room that was not mine.
  four bars of nothing, then it starts. that's the joke.`),
    build: buildBootSector,
  },
  {
    id: 'cold-uplink',
    title: 'Cold Uplink',
    artist: 'SUBCARRIER',
    group: 'HALCYON',
    year: 2043,
    bpm: 118,
    mood: 'drive',
    root: 2, // D
    scale: 'natural_minor',
    origin: 'factory',
    tier: 1,
    nfo: nfo(`  COLD UPLINK — SUBCARRIER / HALCYON · 2043
  120 bpm was too fast. 116 was too slow. we argued for a week.
  play it while the handshake is still negotiating.`),
    build: buildColdUplink,
  },
  {
    id: 'null-route',
    title: 'Null Route',
    artist: 'pale_horse',
    group: 'IRON LUNG',
    year: 2045,
    bpm: 74,
    mood: 'menace',
    root: 6, // F#
    scale: 'phrygian',
    origin: 'factory',
    tier: 1,
    nfo: nfo(`  NULL ROUTE — pale_horse / IRON LUNG · 2045
  two chords. the second one is wrong on purpose.
  if this makes you nervous, that is the correct response.`),
    build: buildNullRoute,
  },

  // ── factory · tier 2 ──
  {
    id: 'packet-storm',
    title: 'Packet Storm',
    artist: 'd0tmatrix',
    group: 'CRUX',
    year: 2041,
    bpm: 172,
    mood: 'breakbeat',
    root: 7, // G
    scale: 'natural_minor',
    origin: 'factory',
    tier: 2,
    nfo: nfo(`  PACKET STORM — d0tmatrix / CRUX · 2041
  the old scene tracked at 172 and so do we. no apologies, no half-time.
  dedicated to everyone who ever watched a trace bar fill.`),
    build: buildPacketStorm,
  },
  {
    id: 'glass-relay',
    title: 'Glass Relay',
    artist: 'melancholia',
    group: 'HALCYON',
    year: 2046,
    bpm: 68,
    mood: 'ambient',
    root: 0, // C
    scale: 'lydian',
    origin: 'factory',
    tier: 2,
    nfo: nfo(`  GLASS RELAY — melancholia / HALCYON · 2046
  for reading other people's files at four in the morning.
  there is a drum in here somewhere. you will find it eventually.`),
    build: buildGlassRelay,
  },

  // ── factory · tier 3 ──
  {
    id: 'bounce-seven',
    title: 'Bounce Seven',
    artist: 'SUBCARRIER',
    group: 'HALCYON',
    year: 2045,
    bpm: 124,
    mood: 'drive',
    root: 10, // Bb
    scale: 'natural_minor',
    origin: 'factory',
    tier: 3,
    nfo: nfo(`  BOUNCE SEVEN — SUBCARRIER / HALCYON · 2045
  named after the hop you keep reusing.
  yes, they can see it. yes, we wrote a song about it.`),
    build: buildBounceSeven,
  },
  {
    id: 'carrier-lost',
    title: 'Carrier Lost',
    artist: 'nyx',
    group: 'SCANLINE',
    year: 2042,
    bpm: 84,
    mood: 'melancholy',
    root: 4, // E
    scale: 'natural_minor',
    origin: 'factory',
    tier: 3,
    nfo: nfo(`  CARRIER LOST — nyx / SCANLINE · 2042
  recorded in one pass. the sax player did not know it was being kept.
  she never came back for it, so it is ours now.`),
    build: buildCarrierLost,
  },

  // ── factory · tier 4 ──
  {
    id: 'aurora-sixty-four',
    title: 'Aurora Sixty-Four',
    artist: 'KRAB',
    group: 'NULLSET',
    year: 2046,
    bpm: 100,
    mood: 'triumph',
    root: 2, // D
    scale: 'major',
    origin: 'factory',
    tier: 4,
    nfo: nfo(`  AURORA SIXTY-FOUR — KRAB / NULLSET · 2046
  ten channels. we used all of them. if your card can't take it, get a better card.
  this is what we bought the hardware for.`),
    build: buildAuroraSixtyFour,
  },

  // ── drops ──
  {
    id: 'phantom-carrier',
    title: 'Phantom Carrier',
    artist: '[previous_owner]',
    group: '(no group)',
    year: 2046,
    bpm: 60,
    mood: 'drift',
    root: 9, // A
    scale: 'harmonic_minor',
    origin: 'mail',
    nfo: nfo(`  PHANTOM CARRIER — [previous_owner] · 2046
  not a release. i never sent this anywhere.
  the box figure is the modem my father owned. i sampled it from memory,
  which means it is wrong, which is why i kept it.

  if you are hearing this, the gateway is yours and i am not around.
  play it loud enough that the room is not quiet.`),
    build: buildPhantomCarrier,
  },
  {
    id: 'hex-bloom',
    title: 'Hex Bloom',
    artist: 'ECHO_3',
    group: 'SCANLINE',
    year: 2046,
    bpm: 108,
    mood: 'drive',
    root: 0, // C
    scale: 'natural_minor',
    origin: 'mail',
    nfo: nfo(`  HEX BLOOM — ECHO_3 / SCANLINE · 2046
  i make these between jobs. they are not very good and i do not care.
  new agents get one free. do not tell the others.`),
    build: buildHexBloom,
  },
  {
    id: 'deadman-switch',
    title: 'Deadman Switch',
    artist: 'pale_horse',
    group: 'IRON LUNG',
    year: 2046,
    bpm: 136,
    mood: 'menace',
    root: 5, // F
    scale: 'phrygian',
    origin: 'drop',
    nfo: nfo(`  DEADMAN SWITCH — pale_horse / IRON LUNG · 2046
  no fade-out. it stops when it stops.
  we have all had a session end like that.`),
    build: buildDeadmanSwitch,
  },
  {
    id: 'she-is-a-histogram',
    title: 'She Is A Histogram',
    artist: '(unsigned)',
    group: '(unsigned)',
    year: 2047,
    bpm: 90,
    mood: 'menace',
    root: 6, // F#
    scale: 'natural_minor',
    origin: 'drop',
    nfo: nfo(`  SHE IS A HISTOGRAM — (unsigned) · 2047
  found on a box i did not put it on. no group tag. no author.
  the arpeggio changes one note, once, near the end. i have counted.
  i do not know who is leaving these.`),
    build: buildSheIsAHistogram,
  },
  {
    id: 'saltwater-protocol',
    title: 'Saltwater Protocol',
    artist: 'melancholia',
    group: 'HALCYON',
    year: 2044,
    bpm: 96,
    mood: 'melancholy',
    root: 7, // G
    scale: 'dorian',
    origin: 'drop',
    nfo: nfo(`  SALTWATER PROTOCOL — melancholia / HALCYON · 2044
  written on a beach with a dead laptop and a notebook.
  transcribed six months later. some of it is wrong. leave it.`),
    build: buildSaltwaterProtocol,
  },
  {
    id: 'overclock-the-planet',
    title: 'Overclock The Planet',
    artist: 'd0tmatrix',
    group: 'CRUX',
    year: 2040,
    bpm: 128,
    mood: 'triumph',
    root: 9, // A
    scale: 'natural_minor',
    origin: 'drop',
    nfo: nfo(`  OVERCLOCK THE PLANET — d0tmatrix / CRUX · 2040
  they made a film about people like us and got everything wrong
  except the part where it feels like this.
  turn it up. mess with the best.`),
    build: buildOverclockThePlanet,
  },
];

/** Lookup by id. Undefined for an id that is not in the catalogue. */
export function trackById(id: string): CatalogTrack | undefined {
  return TRACKS.find((t) => t.id === id);
}
