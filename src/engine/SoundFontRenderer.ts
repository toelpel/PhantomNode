/**
 * The tier-2+ renderer: a Standard MIDI File built at runtime and played
 * through a SoundFont synth.
 *
 * This is where the sampled instruments come from — the reason ADR-0001 took
 * the one asset-file exception the project allows. The wavetable bank is
 * fetched lazily and cached for the session, so a Gateway on tier 0 or 1 never
 * touches the network.
 *
 * Impure and untested, and therefore free of musical decisions: it turns
 * `ComposedTrack` into bytes and hands them to the synth.
 */

import MidiWriter, { type Track as MwTrack } from 'midi-writer-js';
import { Sequencer, WorkletSynthesizer } from 'spessasynth_lib';
import { CH, TPB, type ComposedTrack, type FidelityProfile } from '../types/music';

const WORKLET_URL = `${import.meta.env.BASE_URL}spessasynth_processor.min.js`;
const SOUNDFONT_URL = `${import.meta.env.BASE_URL}audio/soundfont.sf3`;

/** MIDI continuous controllers we actually send. */
const CC_VOLUME = 7;
const CC_PAN = 10;
const CC_REVERB = 91;
const CC_CHORUS = 93;

const clamp127 = (n: number) => Math.max(0, Math.min(127, Math.round(n)));

/** Pan centre in MIDI CC10 terms. */
const PAN_CENTRE = 64;

/**
 * Where a channel's authored pan lands once the card's stereo profile is
 * applied.
 *
 * A mono card collapses everything to centre. A stereo card keeps the authored
 * position, and a card with `stereoWidth > 1` pushes it further out from centre
 * — which is how the top tier sounds wider than the one below without touching
 * the arrangement. Pure and exported so the widening is asserted without a
 * synth or an audio context.
 */
export function spreadPan(pan: number, profile: FidelityProfile): number {
  if (!profile.stereo) return PAN_CENTRE;
  return clamp127(PAN_CENTRE + (pan - PAN_CENTRE) * profile.stereoWidth);
}

/**
 * Serialise a composed track to Standard MIDI File bytes, with the sound
 * card's fidelity profile applied.
 *
 * Exported and pure, so the one part of this module worth asserting on — that
 * a cheap card really does drop channels and collapse the stereo field — is
 * testable without an audio context.
 */
export function toMidiFile(
  track: ComposedTrack,
  profile: FidelityProfile,
  allowedChannels: readonly number[],
): Uint8Array {
  const allowed = new Set(allowedChannels);

  // Tempo lives on its own track, the way a multi-track SMF expects.
  const master = new MidiWriter.Track();
  master.setTempo(track.bpm);
  const tracks: MwTrack[] = [master];

  const channels = [...track.channels.keys()]
    .filter((ch) => allowed.has(ch))
    .sort((a, b) => a - b);

  for (const ch of channels) {
    const cfg = track.channels.get(ch)!;
    const t = new MidiWriter.Track();
    // midi-writer-js channels are 1-indexed; ours (and MIDI's) are 0-indexed.
    const writerCh = ch + 1;

    // The drum channel ignores program changes — sending one there would pick
    // a melodic instrument on a synth that isn't paying attention.
    if (ch !== CH.DRUMS) {
      t.addEvent(new MidiWriter.ProgramChangeEvent({ instrument: cfg.program }));
    }

    const cc = (controllerNumber: number, controllerValue: number) => {
      t.addEvent(
        new MidiWriter.ControllerChangeEvent({
          controllerNumber,
          controllerValue: clamp127(controllerValue),
          channel: writerCh,
        } as never),
      );
    };
    cc(CC_VOLUME, cfg.volume);
    // A mono card puts everything dead centre; a stereo card keeps the authored
    // pan, and the top card spreads it wider (see spreadPan). The authored pan
    // stays in the data so the same track widens the moment a better card is in.
    cc(CC_PAN, spreadPan(cfg.pan, profile));
    cc(CC_REVERB, cfg.reverb * profile.reverb);
    cc(CC_CHORUS, cfg.chorus * profile.chorus);

    for (const n of track.notes) {
      if (n.channel !== ch) continue;
      t.addEvent(
        new MidiWriter.NoteEvent({
          pitch: [n.midi],
          duration: `T${n.durTicks}`,
          // midi-writer-js velocity is 1..100, ours is MIDI's 1..127.
          velocity: Math.max(1, Math.min(100, Math.round((n.velocity / 127) * 100))),
          channel: writerCh,
          startTick: n.tick,
        } as never),
      );
    }
    tracks.push(t);
  }

  return new MidiWriter.Writer(tracks).buildFile();
}

/** Ticks-per-beat the writer is configured for, for the record. */
export const MIDI_TPB = TPB;

/** Cached across renderer instances — the bank is fetched at most once. */
let soundFontPromise: Promise<ArrayBuffer> | null = null;

/**
 * Fetch (and memoise) the wavetable bank.
 *
 * Callable ahead of playback so the HardwareManager can start the download the
 * moment the player buys a wavetable card — the purchase is the user gesture,
 * and the load has somewhere to belong.
 */
export function prefetchSoundFont(): Promise<ArrayBuffer> {
  if (!soundFontPromise) {
    soundFontPromise = fetch(SOUNDFONT_URL).then((r) => {
      if (!r.ok) {
        // Clear the cache so a transient failure can be retried rather than
        // poisoning every later attempt with the same rejected promise.
        soundFontPromise = null;
        throw new Error(`soundfont fetch failed: ${r.status}`);
      }
      return r.arrayBuffer();
    });
  }
  return soundFontPromise;
}

/** True once the bank is in memory — drives the "loading wavetable" readout. */
export function soundFontReady(): boolean {
  return soundFontLoaded;
}
let soundFontLoaded = false;

export class SoundFontRenderer {
  private ctx: AudioContext;
  /**
   * Loudness-calibration gain between the synth and the shared music bus. The
   * wavetable path is much hotter than the FM path on its own; this pulls it to
   * one reference so a card upgrade is heard, not just felt in the volume.
   */
  private trim: GainNode;
  private seq: Sequencer | null = null;
  private booting: Promise<void> | null = null;
  private endCb: (() => void) | null = null;
  private endPoll: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.trim = ctx.createGain();
    this.trim.connect(out);
  }

  /** Idempotent: worklet module + synth + bank + sequencer, once. */
  private boot(): Promise<void> {
    if (!this.booting) {
      this.booting = (async () => {
        await this.ctx.audioWorklet.addModule(WORKLET_URL);
        const synth = new WorkletSynthesizer(this.ctx);
        await synth.isReady;
        synth.connect(this.trim);
        const bank = await prefetchSoundFont();
        // The manager takes ownership of the buffer, so hand it a copy —
        // otherwise a second renderer instance gets a detached ArrayBuffer.
        await synth.soundBankManager.addSoundBank(bank.slice(0), 'main');
        soundFontLoaded = true;
        const seq = new Sequencer(synth, { skipToFirstNoteOn: false });
        seq.loopCount = 0;
        this.seq = seq;
      })().catch((err) => {
        // Let a later attempt retry from scratch rather than latching failure.
        this.booting = null;
        throw err;
      });
    }
    return this.booting;
  }

  async load(
    track: ComposedTrack,
    profile: FidelityProfile,
    allowed: number[],
  ): Promise<void> {
    await this.boot();
    const seq = this.seq;
    if (!seq) return;
    // Re-applied every load: a mid-session tier change (WAVE-16 → AURA-64) is a
    // reload, and each tier carries its own trim.
    this.trim.gain.value = profile.outputTrim;
    const bytes = toMidiFile(track, profile, allowed);
    seq.loadNewSongList([
      { binary: bytes.buffer as ArrayBuffer, fileName: 'track.mid' },
    ]);
    seq.loopCount = 0;
    seq.currentTime = 0;
    seq.pause();
  }

  play(): void {
    this.seq?.play();
    this.watchForEnd();
  }

  pause(): void {
    this.seq?.pause();
    this.clearWatch();
  }

  stop(): void {
    if (this.seq) {
      this.seq.pause();
      this.seq.currentTime = 0;
    }
    this.clearWatch();
  }

  seek(sec: number): void {
    if (this.seq) this.seq.currentTime = Math.max(0, sec);
  }

  position(): number {
    return this.seq?.currentTime ?? 0;
  }

  onEnd(cb: (() => void) | null): void {
    this.endCb = cb;
  }

  dispose(): void {
    this.stop();
    this.endCb = null;
  }

  /**
   * Poll for the end of the song.
   *
   * The sequencer parses MIDI off the main thread, so `duration` is not
   * populated for a few hundred milliseconds after a load — anything that
   * schedules against it up front schedules against NaN. Polling `isFinished`
   * sidesteps the race entirely.
   */
  private watchForEnd(): void {
    this.clearWatch();
    this.endPoll = setInterval(() => {
      const seq = this.seq;
      if (!seq) return;
      if (seq.isFinished) {
        this.clearWatch();
        this.endCb?.();
      }
    }, 400);
  }

  private clearWatch(): void {
    if (this.endPoll !== null) {
      clearInterval(this.endPoll);
      this.endPoll = null;
    }
  }
}
