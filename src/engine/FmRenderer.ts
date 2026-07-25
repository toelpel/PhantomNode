/**
 * The tier-1 renderer: two-operator FM synthesis on raw Web Audio.
 *
 * This is what an AdLib-class card sounded like, and it is deliberately what
 * the cheapest sound card in the game sounds like. There is no sample bank
 * here and nothing is fetched — a player who never buys a wavetable card never
 * downloads a byte of one (ADR-0001).
 *
 * "Cheap" and "broken" are neighbours, so the patches are period-correct
 * rather than degraded: a real FM card had a handful of algorithmic voices and
 * a percussion mode, not a muffled version of a wavetable. Each channel gets
 * one fixed patch, chosen by what that channel is *for* — which is exactly how
 * you programmed one of these.
 *
 * Impure by nature and therefore untested, which is why it makes no musical
 * decisions: it consumes `ComposedTrack` and nothing else.
 */

import { CH, type ComposedTrack, type FidelityProfile } from '../types/music';
import { ticksToSec } from './MusicComposer';

/** One FM voice: a modulator feeding a carrier's frequency. */
interface Patch {
  carrier: OscillatorType;
  modulator: OscillatorType;
  /** Modulator frequency as a multiple of the carrier's. */
  ratio: number;
  /** Modulation depth, in Hz per unit of carrier frequency. */
  index: number;
  attack: number;
  decay: number;
  /** Fraction of peak held while the note sounds. */
  sustain: number;
  release: number;
  /** Output level before the channel's own volume. */
  gain: number;
}

/**
 * Patch per channel role. A real OPL2 had nine voices and one timbre each —
 * matching that constraint is what keeps this from sounding like a bad
 * wavetable instead of a good FM card.
 */
const PATCHES: Record<number, Patch> = {
  [CH.BASS]: {
    carrier: 'square', modulator: 'sine', ratio: 1, index: 1.4,
    attack: 0.004, decay: 0.09, sustain: 0.72, release: 0.06, gain: 0.30,
  },
  [CH.LEAD]: {
    carrier: 'sawtooth', modulator: 'sine', ratio: 2, index: 1.1,
    attack: 0.012, decay: 0.14, sustain: 0.66, release: 0.12, gain: 0.19,
  },
  [CH.PAD]: {
    carrier: 'triangle', modulator: 'sine', ratio: 1, index: 0.6,
    attack: 0.34, decay: 0.5, sustain: 0.8, release: 0.55, gain: 0.15,
  },
  [CH.KEYS]: {
    carrier: 'sine', modulator: 'sine', ratio: 3, index: 2.2,
    attack: 0.003, decay: 0.28, sustain: 0.28, release: 0.2, gain: 0.20,
  },
  [CH.ARP]: {
    carrier: 'square', modulator: 'sine', ratio: 2, index: 0.9,
    attack: 0.003, decay: 0.07, sustain: 0.4, release: 0.05, gain: 0.14,
  },
  [CH.STRINGS]: {
    carrier: 'sawtooth', modulator: 'sine', ratio: 1, index: 0.5,
    attack: 0.22, decay: 0.4, sustain: 0.78, release: 0.4, gain: 0.12,
  },
  [CH.BELL]: {
    carrier: 'sine', modulator: 'sine', ratio: 3.5, index: 4.2,
    attack: 0.002, decay: 0.6, sustain: 0.1, release: 0.5, gain: 0.16,
  },
  [CH.EXTRA]: {
    carrier: 'sawtooth', modulator: 'square', ratio: 1, index: 1.6,
    attack: 0.02, decay: 0.16, sustain: 0.7, release: 0.14, gain: 0.16,
  },
  [CH.EXTRA2]: {
    carrier: 'triangle', modulator: 'sine', ratio: 2, index: 0.8,
    attack: 0.3, decay: 0.4, sustain: 0.75, release: 0.5, gain: 0.12,
  },
};

const DEFAULT_PATCH = PATCHES[CH.LEAD]!;

/** Equal temperament, A4 = 440 = MIDI 69. */
const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * How far ahead of the playhead we schedule, and how often we top it up. The
 * classic Web Audio look-ahead: `setInterval` is jittery, the audio clock is
 * not, so we let a coarse timer feed a precise scheduler.
 */
const LOOKAHEAD_SEC = 0.6;
const TICK_MS = 200;

export class FmRenderer {
  private ctx: AudioContext;
  /**
   * Loudness-calibration gain between every voice and the shared music bus, so
   * the FM path and the wavetable path reach the bus at the same reference
   * level. Every voice connects here instead of the bus directly. See
   * `FidelityProfile.outputTrim`.
   */
  private trim: GainNode;
  private track: ComposedTrack | null = null;
  private profile: FidelityProfile | null = null;
  private allowed = new Set<number>();

  /** Notes sorted by time in seconds, and how far through them we are. */
  private queue: Array<{ at: number; note: ComposedTrack['notes'][number] }> = [];
  private cursor = 0;

  /** ctx.currentTime that corresponds to track position 0. */
  private startedAt = 0;
  /** Position (sec) captured at pause, resumed from on the next play. */
  private offset = 0;
  private playing = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private live: Array<{ stop: number; nodes: AudioScheduledSourceNode[] }> = [];
  private endCb: (() => void) | null = null;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.trim = ctx.createGain();
    this.trim.connect(out);
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async load(track: ComposedTrack, profile: FidelityProfile, allowed: number[]): Promise<void> {
    this.stop();
    this.track = track;
    this.profile = profile;
    this.trim.gain.value = profile.outputTrim;
    this.allowed = new Set(allowed);
    this.queue = track.notes
      .filter((n) => this.allowed.has(n.channel))
      .map((n) => ({ at: ticksToSec(n.tick, track.bpm), note: n }));
    this.cursor = 0;
    this.offset = 0;
  }

  play(): void {
    if (!this.track || this.playing) return;
    this.playing = true;
    this.startedAt = this.ctx.currentTime - this.offset;
    // Re-seek the cursor so a resume doesn't replay what already sounded.
    this.cursor = this.queue.findIndex((q) => q.at >= this.offset);
    if (this.cursor === -1) this.cursor = this.queue.length;
    this.pump();
    this.timer = setInterval(() => this.pump(), TICK_MS);
  }

  pause(): void {
    if (!this.playing) return;
    this.offset = this.position();
    this.playing = false;
    this.clearTimer();
    this.silence();
  }

  stop(): void {
    this.playing = false;
    this.offset = 0;
    this.cursor = 0;
    this.clearTimer();
    this.silence();
  }

  seek(sec: number): void {
    const wasPlaying = this.playing;
    this.pause();
    this.offset = Math.max(0, sec);
    if (wasPlaying) this.play();
  }

  position(): number {
    if (!this.playing) return this.offset;
    return this.ctx.currentTime - this.startedAt;
  }

  onEnd(cb: (() => void) | null): void {
    this.endCb = cb;
  }

  dispose(): void {
    this.stop();
    this.track = null;
  }

  // ── internals ──

  private clearTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Hard-stop everything currently sounding (pause, stop, track change). */
  private silence(): void {
    const now = this.ctx.currentTime;
    for (const v of this.live) {
      for (const n of v.nodes) {
        try {
          n.stop(now);
        } catch {
          /* already stopped */
        }
      }
    }
    this.live = [];
  }

  /** Schedule every note that falls inside the look-ahead window. */
  private pump(): void {
    const track = this.track;
    const profile = this.profile;
    if (!track || !profile || !this.playing) return;

    const pos = this.position();
    const horizon = pos + LOOKAHEAD_SEC;

    while (this.cursor < this.queue.length && this.queue[this.cursor]!.at <= horizon) {
      const { at, note } = this.queue[this.cursor]!;
      this.voice(note, this.startedAt + at, track, profile);
      this.cursor++;
    }

    // Reap finished voices so `live` doesn't grow for the length of the track.
    const now = this.ctx.currentTime;
    if (this.live.length > 64) this.live = this.live.filter((v) => v.stop > now);

    if (this.cursor >= this.queue.length && pos >= track.durationSec) {
      const cb = this.endCb;
      this.playing = false;
      this.clearTimer();
      this.offset = 0;
      this.cursor = 0;
      cb?.();
    }
  }

  private voice(
    note: ComposedTrack['notes'][number],
    when: number,
    track: ComposedTrack,
    profile: FidelityProfile,
  ): void {
    const cfg = track.channels.get(note.channel);
    const chanVol = (cfg?.volume ?? 90) / 127;
    const durSec = Math.max(0.03, ticksToSec(note.durTicks, track.bpm));

    if (note.channel === CH.DRUMS) {
      this.percussion(note.midi, when, note.velocity / 127, chanVol);
      return;
    }

    const patch = PATCHES[note.channel] ?? DEFAULT_PATCH;
    const freq = midiToFreq(note.midi);
    const peak = patch.gain * chanVol * (note.velocity / 127);

    const carrier = this.ctx.createOscillator();
    carrier.type = patch.carrier;
    carrier.frequency.value = freq;

    // The FM part: a modulator oscillator driving the carrier's frequency
    // through a gain stage. Depth scales with pitch so the timbre stays
    // consistent across the keyboard rather than turning to mud in the bass.
    const modulator = this.ctx.createOscillator();
    modulator.type = patch.modulator;
    modulator.frequency.value = freq * patch.ratio;
    const modDepth = this.ctx.createGain();
    modDepth.gain.value = freq * patch.index;
    modulator.connect(modDepth).connect(carrier.frequency);

    const env = this.ctx.createGain();
    env.gain.value = 0;
    carrier.connect(env);

    let tail: AudioNode = env;
    if (profile.stereo && cfg) {
      const panner = this.ctx.createStereoPanner();
      // Authored pan, spread by the card's stereo width and clamped to the
      // hardware's [-1, 1] — the same widening the wavetable path applies.
      const spread = ((cfg.pan - 64) / 64) * profile.stereoWidth;
      panner.pan.value = Math.max(-1, Math.min(1, spread));
      env.connect(panner);
      tail = panner;
    }
    tail.connect(this.trim);

    const a = when + patch.attack;
    const d = a + patch.decay;
    const end = when + durSec;
    const g = env.gain;
    g.setValueAtTime(0.0001, when);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), a);
    g.exponentialRampToValueAtTime(Math.max(0.0001, peak * patch.sustain), d);
    g.setValueAtTime(Math.max(0.0001, peak * patch.sustain), Math.max(d, end));
    g.exponentialRampToValueAtTime(0.0001, Math.max(d, end) + patch.release);

    const stopAt = Math.max(d, end) + patch.release + 0.02;
    carrier.start(when);
    modulator.start(when);
    carrier.stop(stopAt);
    modulator.stop(stopAt);
    this.live.push({ stop: stopAt, nodes: [carrier, modulator] });
  }

  /**
   * Percussion, FM-card style: filtered noise plus a pitch-swept body. A real
   * OPL had a dedicated rhythm mode rather than drum samples, and this is the
   * same trick.
   */
  private percussion(drum: number, when: number, vel: number, chanVol: number): void {
    const isKick = drum === 36 || drum === 35;
    const isSnare = drum === 38 || drum === 40 || drum === 39 || drum === 37;
    const isCrash = drum === 49 || drum === 51 || drum === 53;
    const isOpenHat = drum === 46;

    const level = 0.34 * vel * chanVol;

    if (isKick) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, when);
      osc.frequency.exponentialRampToValueAtTime(44, when + 0.11);
      g.gain.setValueAtTime(level * 1.5, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
      osc.connect(g).connect(this.trim);
      osc.start(when);
      osc.stop(when + 0.26);
      this.live.push({ stop: when + 0.26, nodes: [osc] });
      return;
    }

    // Everything else is a shaped noise burst. Length and filter decide
    // whether it reads as a snare, a hat or a crash.
    const dur = isCrash ? 0.9 : isSnare ? 0.16 : isOpenHat ? 0.26 : 0.045;
    const buf = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = isSnare ? 'bandpass' : 'highpass';
    filter.frequency.value = isSnare ? 1900 : isCrash ? 5200 : 7600;
    filter.Q.value = isSnare ? 0.9 : 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level * (isCrash ? 0.5 : 1), when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter).connect(g).connect(this.trim);
    src.start(when);
    this.live.push({ stop: when + dur, nodes: [src] });

    // A snare is noise plus a short tone; without the body it reads as a hat.
    if (isSnare) {
      const tone = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(240, when);
      tone.frequency.exponentialRampToValueAtTime(160, when + 0.1);
      tg.gain.setValueAtTime(level * 0.5, when);
      tg.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
      tone.connect(tg).connect(this.trim);
      tone.start(when);
      tone.stop(when + 0.15);
      this.live.push({ stop: when + 0.15, nodes: [tone] });
    }
  }
}
