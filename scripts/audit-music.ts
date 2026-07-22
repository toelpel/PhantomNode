/**
 * Mix audit for the track catalogue.
 *
 * The soundtrack cannot be listened to in CI, but most of what makes
 * procedural music sound *bad* is measurable from the score: mud, masking, no
 * dynamic range, voices fighting for the same register, a loop seam that
 * lands wrong. This reports all of it so the fixes are aimed rather than
 * guessed.
 *
 *   npx tsx scripts/audit-music.ts            # all tracks, summary
 *   npx tsx scripts/audit-music.ts boot-sector  # one track, verbose
 *
 * Dev-only. Never bundled.
 */

import { TRACKS } from '../src/data/tracks';
import { compose, ticksToSec } from '../src/engine/MusicComposer';
import { profileForTier, channelsFor } from '../src/engine/SoundcardEngine';
import { CH, TPB, type ComposedTrack, type ScheduledNote } from '../src/types/music';

const CHAN_NAME: Record<number, string> = {
  [CH.BASS]: 'BASS',
  [CH.LEAD]: 'LEAD',
  [CH.PAD]: 'PAD',
  [CH.KEYS]: 'KEYS',
  [CH.ARP]: 'ARP',
  [CH.STRINGS]: 'STRG',
  [CH.BELL]: 'BELL',
  [CH.EXTRA]: 'EXTR',
  [CH.DRUMS]: 'DRUM',
  [CH.EXTRA2]: 'EXT2',
};

interface Finding {
  severity: 'high' | 'med' | 'low';
  code: string;
  detail: string;
}

const noteName = (m: number) =>
  ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][m % 12] +
  (Math.floor(m / 12) - 1);

/** Notes sounding at a given tick, excluding drums. */
function soundingAt(notes: readonly ScheduledNote[], tick: number): ScheduledNote[] {
  return notes.filter(
    (n) => n.channel !== CH.DRUMS && n.tick <= tick && n.tick + n.durTicks > tick,
  );
}

function analyse(id: string): { findings: Finding[]; stats: string[] } {
  const track = TRACKS.find((t) => t.id === id)!;
  const m: ComposedTrack = compose(track);
  const findings: Finding[] = [];
  const stats: string[] = [];
  const melodic = m.notes.filter((n) => n.channel !== CH.DRUMS);

  // ── 1. Register map ───────────────────────────────────────────────────────
  const byChan = new Map<number, ScheduledNote[]>();
  for (const n of m.notes) {
    const a = byChan.get(n.channel) ?? [];
    a.push(n);
    byChan.set(n.channel, a);
  }
  for (const [ch, ns] of [...byChan].sort((a, b) => a[0] - b[0])) {
    if (ch === CH.DRUMS) continue;
    const pitches = ns.map((n) => n.midi).sort((a, b) => a - b);
    const vels = ns.map((n) => n.velocity);
    const lo = pitches[0]!;
    const hi = pitches[pitches.length - 1]!;
    const vLo = Math.min(...vels);
    const vHi = Math.max(...vels);
    stats.push(
      `  ${(CHAN_NAME[ch] ?? ch).padEnd(5)} ${String(ns.length).padStart(4)}n  ` +
        `${noteName(lo)}–${noteName(hi)}`.padEnd(12) +
        `vel ${vLo}–${vHi}`,
    );

    // Flat dynamics read as a machine playing, not a person.
    if (vHi - vLo < 8 && ns.length > 20) {
      findings.push({
        severity: 'med',
        code: 'FLAT-DYNAMICS',
        detail: `${CHAN_NAME[ch]} has ${ns.length} notes spanning only ${vHi - vLo} velocity — mechanical`,
      });
    }
  }

  // ── 2. Low-register mud ───────────────────────────────────────────────────
  // Below C3 (48) anything tighter than a fifth turns to mud on real speakers;
  // below G2 (43) only octaves and fifths survive. This is the single most
  // common way an otherwise fine arrangement sounds like a blanket.
  let mud = 0;
  const mudExamples: string[] = [];
  const sampleTicks = Array.from({ length: 400 }, (_, i) =>
    Math.floor((i / 400) * m.durationTicks),
  );
  for (const t of sampleTicks) {
    const on = soundingAt(m.notes, t)
      .map((n) => n.midi)
      .sort((a, b) => a - b);
    for (let i = 1; i < on.length; i++) {
      const a = on[i - 1]!;
      const b = on[i]!;
      const iv = b - a;
      if (iv === 0) continue;
      const tooLow = b < 43 ? iv < 7 : b < 48 ? iv < 5 : false;
      if (tooLow) {
        mud++;
        if (mudExamples.length < 3) {
          mudExamples.push(`${noteName(a)}+${noteName(b)} (${iv}st) @${(ticksToSec(t, m.bpm)).toFixed(1)}s`);
        }
      }
    }
  }
  if (mud > sampleTicks.length * 0.05) {
    findings.push({
      severity: 'high',
      code: 'LOW-MUD',
      detail: `${((mud / sampleTicks.length) * 100).toFixed(0)}% of sampled moments have a muddy low interval — ${mudExamples.join(', ')}`,
    });
  }

  // ── 3. Clash vs. doubling between sustained voices ────────────────────────
  // These are NOT the same thing and an earlier version of this audit treated
  // them as one, which sent the fixes chasing their own tail.
  //
  //  - Two voices a SEMITONE apart, both sustained, is a genuine grind. Real.
  //  - Two voices on the SAME note is doubling, which is how orchestration has
  //    produced blend for four hundred years. Worth a look (it costs a voice on
  //    a cheap card) but it is not a defect.
  let clash = 0;
  let unison = 0;
  const clashEx: string[] = [];
  const unisonEx: string[] = [];
  for (const t of sampleTicks) {
    const on = soundingAt(m.notes, t).filter((n) => n.durTicks > 100);
    const seen = new Set<string>();
    for (let i = 0; i < on.length; i++) {
      for (let j = i + 1; j < on.length; j++) {
        const a = on[i]!;
        const b = on[j]!;
        if (a.channel === b.channel) continue;
        const iv = Math.abs(a.midi - b.midi);
        if (iv > 1) continue;
        // One pair per moment per channel-pair, so a four-note chord doubled
        // across two parts counts once rather than four times.
        const key = `${Math.min(a.channel, b.channel)}-${Math.max(a.channel, b.channel)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const label = `${CHAN_NAME[a.channel]}/${CHAN_NAME[b.channel]} ${noteName(a.midi)}~${noteName(b.midi)}`;
        if (iv === 1) {
          clash++;
          if (clashEx.length < 3) clashEx.push(label);
        } else {
          unison++;
          if (unisonEx.length < 3) unisonEx.push(label);
        }
      }
    }
  }
  if (clash > sampleTicks.length * 0.05) {
    findings.push({
      severity: 'med',
      code: 'SEMITONE-CLASH',
      detail: `${((clash / sampleTicks.length) * 100).toFixed(0)}% of moments grind a sustained semitone — ${clashEx.join(', ')}`,
    });
  }
  if (unison > sampleTicks.length * 0.5) {
    findings.push({
      severity: 'low',
      code: 'HEAVY-DOUBLING',
      detail: `${((unison / sampleTicks.length) * 100).toFixed(0)}% of moments double a note across parts — blend, but it costs voices on a cheap card (${unisonEx.join(', ')})`,
    });
  }

  // ── 4. Polyphony ──────────────────────────────────────────────────────────
  let busyPerBeat = 0;
  let peak = 0;
  let peakAt = 0;
  const polyHist: number[] = [];
  for (const t of sampleTicks) {
    const p = soundingAt(m.notes, t).length;
    polyHist.push(p);
    if (p > peak) {
      peak = p;
      peakAt = t;
    }
  }
  const avgPoly = polyHist.reduce((a, b) => a + b, 0) / polyHist.length;
  stats.push(
    `  poly  peak ${peak} @${ticksToSec(peakAt, m.bpm).toFixed(1)}s · avg ${avgPoly.toFixed(1)}`,
  );
  if (busyPerBeat > 6 && avgPoly > 7) {
    findings.push({
      severity: 'med',
      code: 'TOO-BUSY',
      detail: `${busyPerBeat.toFixed(1)} notes per beat at an average of ${avgPoly.toFixed(1)} simultaneous voices — nothing has room`,
    });
  }
  if (peak > 24) {
    findings.push({
      severity: 'med',
      code: 'POLY-PEAK',
      detail: `${peak} simultaneous voices at ${ticksToSec(peakAt, m.bpm).toFixed(1)}s — every synth will steal voices, and the mix will pump`,
    });
  }

  // ── 5. Same-channel overlap (voice stealing on a mono-ish patch) ─────────
  for (const [ch, ns] of byChan) {
    if (ch === CH.DRUMS || ch === CH.PAD || ch === CH.STRINGS) continue;
    const sorted = [...ns].sort((a, b) => a.tick - b.tick);
    let overlaps = 0;
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!;
      const cur = sorted[i]!;
      if (cur.tick < prev.tick + prev.durTicks && cur.midi !== prev.midi) overlaps++;
    }
    // A lead or bass that constantly overlaps itself is being played by a
    // patch that cannot hold two notes — on FM it just cuts itself off.
    if (ch === CH.BASS || ch === CH.LEAD) {
      const rate = overlaps / Math.max(1, sorted.length);
      if (rate > 0.25) {
        findings.push({
          severity: 'high',
          code: 'SELF-OVERLAP',
          detail: `${CHAN_NAME[ch]} overlaps itself on ${(rate * 100).toFixed(0)}% of notes — monophonic patch will chop`,
        });
      }
    }
  }

  // ── 6. Bass / chord separation ───────────────────────────────────────────
  // A bass note less than an octave under the chord it supports muddies the
  // root; more than three octaves and the arrangement has a hole in it.
  let tooClose = 0;
  let tooFar = 0;
  for (const t of sampleTicks) {
    const on = soundingAt(m.notes, t);
    const bass = on.filter((n) => n.channel === CH.BASS).map((n) => n.midi);
    const rest = on.filter((n) => n.channel !== CH.BASS).map((n) => n.midi);
    if (!bass.length || !rest.length) continue;
    const gap = Math.min(...rest) - Math.max(...bass);
    if (gap < 5) tooClose++;
    if (gap > 30) tooFar++;
  }
  if (tooClose > sampleTicks.length * 0.15) {
    findings.push({
      severity: 'high',
      code: 'BASS-CROWD',
      detail: `${((tooClose / sampleTicks.length) * 100).toFixed(0)}% of moments have under a fourth between bass and the next voice`,
    });
  }
  if (tooFar > sampleTicks.length * 0.4) {
    findings.push({
      severity: 'low',
      code: 'MID-HOLE',
      detail: `${((tooFar / sampleTicks.length) * 100).toFixed(0)}% of moments leave >2.5 octaves empty above the bass`,
    });
  }

  // ── 7. Silence / breathing ───────────────────────────────────────────────
  const gaps: number[] = [];
  let lastEnd = 0;
  for (const n of [...melodic].sort((a, b) => a.tick - b.tick)) {
    if (n.tick > lastEnd) gaps.push(n.tick - lastEnd);
    lastEnd = Math.max(lastEnd, n.tick + n.durTicks);
  }
  const longestGap = gaps.length ? Math.max(...gaps) : 0;
  stats.push(
    `  space longest melodic gap ${ticksToSec(longestGap, m.bpm).toFixed(2)}s · ` +
      `density ${(melodic.length / m.durationSec).toFixed(1)} notes/s`,
  );
  const perBeat = melodic.length / (m.durationSec * (m.bpm / 60));
  stats.push(`  pace  ${perBeat.toFixed(2)} melodic notes per beat`);
  // Density only crowds a mix when it is SIMULTANEOUS. A fast arpeggio is many
  // onsets and one voice; a stack of held chords is few onsets and no room.
  // Flagging on onsets alone punished the fast-and-thin tracks for being fast,
  // which is a threshold artefact rather than a defect — so both have to be
  // high before this means anything. (avgPoly is computed just below.)
  busyPerBeat = perBeat;

  // ── 8. Stereo balance ────────────────────────────────────────────────────
  let panSum = 0;
  let panWeight = 0;
  for (const [ch, cfg] of m.channels) {
    if (ch === CH.DRUMS) continue;
    const n = (byChan.get(ch) ?? []).length;
    panSum += (cfg.pan - 64) * cfg.volume * n;
    panWeight += cfg.volume * n;
  }
  const balance = panWeight ? panSum / panWeight : 0;
  stats.push(`  pan   balance ${balance > 0 ? '+' : ''}${balance.toFixed(1)} (0 = centred)`);
  if (Math.abs(balance) > 8) {
    findings.push({
      severity: 'med',
      code: 'PAN-LOPSIDED',
      detail: `weighted stereo balance ${balance.toFixed(1)} — the mix leans ${balance > 0 ? 'right' : 'left'}`,
    });
  }

  // ── 9. Loop seam ─────────────────────────────────────────────────────────
  // Tracks loop. If the last bar is still ringing and the first bar starts
  // cold, the seam clicks; if the outro ends dead and the intro is silent
  // too, the loop has a hole in it.
  const tailStart = m.durationTicks - Math.round(m.durationTicks * 0.02);
  const tail = soundingAt(m.notes, tailStart).length;
  const head = soundingAt(m.notes, Math.round(m.durationTicks * 0.01)).length;
  stats.push(`  loop  tail voices ${tail} → head voices ${head}`);
  if (tail > 6 && head < 2) {
    findings.push({
      severity: 'low',
      code: 'LOOP-SEAM',
      detail: `outro still has ${tail} voices ringing while the intro opens with ${head} — the loop will lurch`,
    });
  }

  // ── 10. Tier-1 survivability ─────────────────────────────────────────────
  // What the cheapest card actually plays. A track whose identity lives on a
  // channel the FM card drops sounds like a different, worse song there.
  const p1 = profileForTier(1)!;
  const kept = new Set(channelsFor(p1, m.channels.keys()));
  const droppedNotes = melodic.filter((n) => !kept.has(n.channel)).length;
  const dropShare = droppedNotes / Math.max(1, melodic.length);
  stats.push(
    `  tier1 keeps [${[...kept].map((c) => CHAN_NAME[c] ?? c).join(' ')}] · drops ${(dropShare * 100).toFixed(0)}% of melodic notes`,
  );
  if (!kept.has(CH.LEAD) && byChan.has(CH.LEAD)) {
    findings.push({
      severity: 'high',
      code: 'TIER1-NO-LEAD',
      detail: `the FM card drops the LEAD channel — the tune itself is missing on tier 1`,
    });
  }
  if (dropShare > 0.55) {
    findings.push({
      severity: 'med',
      code: 'TIER1-GUTTED',
      detail: `tier 1 loses ${(dropShare * 100).toFixed(0)}% of the melodic notes`,
    });
  }

  // ── 11. Section pacing ───────────────────────────────────────────────────
  for (const s of m.sections) {
    const sec = ticksToSec(s.endTick - s.startTick, m.bpm);
    if (sec > 55) {
      findings.push({
        severity: 'low',
        code: 'LONG-SECTION',
        detail: `section "${s.name}" runs ${sec.toFixed(0)}s without a structural change`,
      });
    }
  }


  // ═══ Musicality ═══════════════════════════════════════════════════════════
  // The checks above ask whether anything is broken. These ask whether the
  // track is doing anything — a piece can be perfectly voiced, perfectly
  // balanced, and still be four minutes of nothing happening.

  const barTicks = TPB * 4;
  const barCount = Math.max(1, Math.ceil(m.durationTicks / barTicks));
  const notesInBar = (bar: number, pred: (n: ScheduledNote) => boolean = () => true) =>
    m.notes.filter(
      (n) => pred(n) && n.tick >= bar * barTicks && n.tick < (bar + 1) * barTicks,
    );

  // ── 12. Does the track build? ─────────────────────────────────────────────
  // A2 is the second pass over the main material and should be the peak. If it
  // carries less weight than A, the track peaks in its first third and coasts.
  const sectionEnergy = (name: string) => {
    const sec = m.sections.find((x) => x.name === name);
    if (!sec) return null;
    const ns = m.notes.filter((n) => n.tick >= sec.startTick && n.tick < sec.endTick);
    const bars = Math.max(1, (sec.endTick - sec.startTick) / barTicks);
    return ns.reduce((acc, n) => acc + n.velocity, 0) / bars;
  };
  const eA = sectionEnergy('A');
  const eB = sectionEnergy('B');
  const eA2 = sectionEnergy('A2');
  if (eA && eA2) {
    stats.push(
      `  build A ${eA.toFixed(0)} → B ${(eB ?? 0).toFixed(0)} → A2 ${eA2.toFixed(0)} (per bar)`,
    );
    if (eA2 < eA * 1.05) {
      findings.push({
        severity: 'med',
        code: 'NO-BUILD',
        detail: `A2 carries ${((eA2 / eA - 1) * 100).toFixed(0)}% more weight than A — the climax does not climb`,
      });
    }
    if (eB && Math.abs(eB - eA) / eA < 0.12) {
      findings.push({
        severity: 'low',
        code: 'FLAT-CONTRAST',
        detail: `B sits within ${((Math.abs(eB - eA) / eA) * 100).toFixed(0)}% of A — the middle section is not a change of scene`,
      });
    }
  }

  // ── 13. Is the bass doing anything? ───────────────────────────────────────
  const bassNotes = (byChan.get(CH.BASS) ?? []).filter((n) => n.durTicks > 0);
  if (bassNotes.length > 12) {
    const distinct = new Set(bassNotes.map((n) => n.midi)).size;
    const sorted = [...bassNotes].sort((a, b) => a.tick - b.tick);
    let moves = 0;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.midi !== sorted[i - 1]!.midi) moves++;
    }
    stats.push(
      `  bass  ${distinct} distinct pitches · ${((moves / sorted.length) * 100).toFixed(0)}% of notes change pitch`,
    );
    if (distinct <= 2) {
      findings.push({
        severity: 'med',
        code: 'STATIC-BASS',
        detail: `the bass plays ${distinct} distinct pitch${distinct === 1 ? '' : 'es'} for the whole track`,
      });
    }
  }

  // ── 14. Melodic contour ───────────────────────────────────────────────────
  const lead = [...(byChan.get(CH.LEAD) ?? [])].sort((a, b) => a.tick - b.tick);
  if (lead.length > 8) {
    let leaps = 0;
    let repeats = 0;
    let longestRepeat = 0;
    let run = 1;
    for (let i = 1; i < lead.length; i++) {
      const iv = Math.abs(lead[i]!.midi - lead[i - 1]!.midi);
      if (iv > 4) leaps++;
      if (iv === 0) {
        repeats++;
        run++;
        longestRepeat = Math.max(longestRepeat, run);
      } else {
        run = 1;
      }
    }
    const range = Math.max(...lead.map((n) => n.midi)) - Math.min(...lead.map((n) => n.midi));
    stats.push(
      `  lead  range ${range}st · ${((leaps / lead.length) * 100).toFixed(0)}% leaps · longest repeat run ${longestRepeat}`,
    );
    if (range < 7) {
      findings.push({
        severity: 'med',
        code: 'NARROW-MELODY',
        detail: `the lead never travels more than ${range} semitones — no shape to remember`,
      });
    }
    if (leaps / lead.length > 0.55) {
      findings.push({
        severity: 'low',
        code: 'LEAPY-MELODY',
        detail: `${((leaps / lead.length) * 100).toFixed(0)}% of melodic intervals are leaps — hard to sing, hard to recall`,
      });
    }
    if (longestRepeat >= 4) {
      findings.push({
        severity: 'low',
        code: 'REPEATED-NOTE',
        detail: `the lead hits the same pitch ${longestRepeat} times in a row`,
      });
    }
  }

  // ── 15. Drum monotony ─────────────────────────────────────────────────────
  const drumBars = new Map<string, number>();
  let drumBarTotal = 0;
  for (let bar = 0; bar < barCount; bar++) {
    const hits = notesInBar(bar, (n) => n.channel === CH.DRUMS);
    if (!hits.length) continue;
    drumBarTotal++;
    const key = hits
      .map((n) => `${n.midi}@${n.tick - bar * barTicks}`)
      .sort()
      .join(',');
    drumBars.set(key, (drumBars.get(key) ?? 0) + 1);
  }
  if (drumBarTotal > 8) {
    const commonest = Math.max(...drumBars.values());
    stats.push(
      `  drums ${drumBars.size} distinct bar patterns across ${drumBarTotal} bars (commonest ${commonest}×)`,
    );
    if (commonest / drumBarTotal > 0.7) {
      findings.push({
        severity: 'med',
        code: 'DRUM-LOOP',
        detail: `${((commonest / drumBarTotal) * 100).toFixed(0)}% of drum bars are byte-identical — a loop, not a performance`,
      });
    }
  }

  // ── 16. Section transitions ───────────────────────────────────────────────
  // Sections that simply switch sound like a playlist. A fill, a crash or a
  // drop in the bar before is what makes an arrangement feel authored.
  let unmarked = 0;
  for (const sec of m.sections.slice(1)) {
    const prevBar = Math.floor(sec.startTick / barTicks) - 1;
    if (prevBar < 0) continue;
    const before = notesInBar(prevBar);
    const at = notesInBar(prevBar + 1);
    const hasCrash = at.some((n) => n.channel === CH.DRUMS && (n.midi === 49 || n.midi === 55));
    const hasFill =
      notesInBar(prevBar, (n) => n.channel === CH.DRUMS).length >
      notesInBar(Math.max(0, prevBar - 1), (n) => n.channel === CH.DRUMS).length * 1.3;
    const bigChange = Math.abs(at.length - before.length) / Math.max(1, before.length) > 0.35;
    // A drop in DYNAMICS is a transition too, and on a ballad it is the only
    // correct one — counting notes alone would demand a crash cymbal in the
    // middle of a jazz tune.
    const avgVel = (ns: ScheduledNote[]) =>
      ns.length ? ns.reduce((a, n) => a + n.velocity, 0) / ns.length : 0;
    const vBefore = avgVel(before);
    const vAt = avgVel(at);
    const dynShift = vBefore > 0 && Math.abs(vAt - vBefore) / vBefore > 0.18;
    if (!hasCrash && !hasFill && !bigChange && !dynShift) unmarked++;
  }
  if (unmarked > 0) {
    findings.push({
      severity: 'low',
      code: 'UNMARKED-TRANSITION',
      detail: `${unmarked} section change${unmarked === 1 ? '' : 's'} arrive with no fill, crash or change in density`,
    });
  }

  return { findings, stats };
}

// ── report ───────────────────────────────────────────────────────────────────

const only = process.argv[2];
const targets = only ? TRACKS.filter((t) => t.id === only) : TRACKS;
let high = 0;
let med = 0;
let low = 0;

for (const t of targets) {
  const { findings, stats } = analyse(t.id);
  const m = compose(t);
  const mins = Math.floor(m.durationSec / 60);
  const secs = Math.round(m.durationSec % 60).toString().padStart(2, '0');
  const flag = findings.some((f) => f.severity === 'high')
    ? '!!'
    : findings.length
      ? ' ·'
      : ' ✓';
  console.log(
    `\n${flag} ${t.id.padEnd(22)} ${t.bpm} bpm  ${mins}:${secs}  ${m.notes.length} notes`,
  );
  if (only) stats.forEach((s) => console.log(s));
  for (const f of findings) {
    if (f.severity === 'high') high++;
    else if (f.severity === 'med') med++;
    else low++;
    const tag = f.severity === 'high' ? 'HIGH' : f.severity === 'med' ? 'MED ' : 'LOW ';
    console.log(`     [${tag}] ${f.code}: ${f.detail}`);
  }
}

console.log(
  `\n── ${targets.length} tracks · ${high} high · ${med} med · ${low} low ──`,
);
