import { Haptics } from './Haptics';

/**
 * Timeline of the modem-dial handshake (ms), shared by the audio (SoundEngine.
 * modemHandshake) and the visual (components/hacking/Connecting) so the two
 * stay locked together: text lines land on the arpeggio tones and the phase
 * advances on the carrier lock. Single source of truth — change it here only.
 */
export const MODEM_TIMELINE = {
  /** Crackle burst before the handshake tones (informational). */
  crackleMs: 280,
  /** First arpeggio tone fires here. */
  arpeggioStartMs: 280,
  /** Gap between the arpeggio tones. */
  arpeggioStepMs: 110,
  /** Number of arpeggio tones. */
  toneCount: 4,
  /** Carrier-lock tone — the connection "lands" here. */
  carrierAtMs: 900,
  /** When the whole handshake is done (carrier fade complete). */
  totalMs: 1500,
} as const;

/**
 * Procedural Web Audio sound engine. Zero asset files — every sound is
 * synthesised on demand. Must be init()'d after a user gesture due to
 * browser autoplay policy.
 */
export class SoundEngine {
  private static ctx: AudioContext | null = null;
  // Both oscillators AND both gains are tracked. The 300Hz harmonic hangs off
  // its own gain straight on the bus (so the lowpass shapes only the 60Hz body),
  // which means stopAmbient has to fade and stop it explicitly — it is not
  // downstream of the main ambient gain. Missing it left a sine droning for the
  // rest of the session, one more stacked on with every hack.
  private static ambientNode: {
    osc: OscillatorNode;
    harm: OscillatorNode;
    gain: GainNode;
    harmGain: GainNode;
  } | null = null;
  private static enabled = true;

  // Single master bus sitting between every source and ctx.destination. Volume
  // and mute are applied here so one gain change affects all sounds at once.
  private static master: GainNode | null = null;
  private static masterVolume = 0.8;
  private static muted = false;

  // ── Music sub-bus ──────────────────────────────────────────────────────────
  // The soundtrack hangs off its own gain node UNDER the master, so the player
  // can turn music down without quietening the trace alarm, and so ducking is a
  // single gain change rather than per-note bookkeeping. Master volume and mute
  // still govern both. Nothing in the SFX path routes through here.
  private static music: GainNode | null = null;
  private static musicVolume = 0.55;
  private static musicMuted = false;
  /** Ducking multiplier owned by SoundcardEngine.duckGainFor. */
  private static musicDuck = 1;

  static init() {
    if (this.ctx) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.masterVolume;
      this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain();
      this.music.gain.value = this.musicLevel();
      this.music.connect(this.master);
    } catch {
      this.ctx = null;
      this.master = null;
      this.music = null;
    }
  }

  /** The live AudioContext, initialising it if a gesture has already happened. */
  static context(): AudioContext | null {
    this.init();
    return this.ctx;
  }

  /** The node music renderers connect to. Null before init(). */
  static musicBus(): GainNode | null {
    this.init();
    return this.music;
  }

  private static musicLevel(): number {
    return this.musicMuted ? 0 : this.musicVolume * this.musicDuck;
  }

  /**
   * Apply the music level. Ducking ramps rather than jumps — a hard cut on
   * connect sounds like a bug, a 300ms fall sounds like the room going quiet.
   */
  private static applyMusicLevel(rampSec = 0.3) {
    if (!this.music || !this.ctx) return;
    const g = this.music.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(this.musicLevel(), now + rampSec);
  }

  /** 0..1 music level, independent of the SFX master. */
  static setMusicVolume(v: number) {
    this.musicVolume = Math.max(0, Math.min(1, v));
    this.applyMusicLevel(0.05);
  }

  static setMusicMuted(v: boolean) {
    this.musicMuted = v;
    this.applyMusicLevel(0.08);
  }

  /** Ducking factor, 0..1. See SoundcardEngine.duckGainFor. */
  static setMusicDuck(v: number) {
    const next = Math.max(0, Math.min(1, v));
    if (next === this.musicDuck) return;
    this.musicDuck = next;
    this.applyMusicLevel();
  }

  /**
   * Destination every source connects to — the master bus when initialised,
   * else the raw destination as a fallback. Sources route here instead of
   * ctx.destination so master volume/mute apply globally.
   */
  private static bus(): AudioNode | null {
    if (!this.ctx) return null;
    return this.master ?? this.ctx.destination;
  }

  static setEnabled(v: boolean) {
    this.enabled = v;
    if (!v) this.stopAmbient();
  }

  /** 0..1 master output level. Applied live via the master gain node. */
  static setMasterVolume(v: number) {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.masterVolume;
  }

  static setMuted(v: boolean) {
    this.muted = v;
    if (this.master) this.master.gain.value = v ? 0 : this.masterVolume;
  }

  private static beep(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.06,
  ) {
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = 0;
    osc.connect(g).connect(this.bus()!);
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.start(now);
    osc.stop(now + duration);
  }

  private static noiseBurst(duration: number, gain = 0.04) {
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    src.connect(filter).connect(g).connect(this.bus()!);
    src.start();
  }

  static uiClick() {
    this.beep(880, 0.04, 'sine', 0.04);
  }

  /** Phishing lure landed — soft rising two-tone chime. */
  static phishLand() {
    this.beep(523, 0.09, 'sine', 0.05);
    setTimeout(() => this.beep(784, 0.14, 'sine', 0.05), 90);
  }

  /** Phishing lure bounced — low descending buzz. */
  static phishBounce() {
    this.beep(220, 0.12, 'sawtooth', 0.045);
    setTimeout(() => this.beep(150, 0.18, 'sawtooth', 0.04), 100);
  }

  static keystroke() {
    this.noiseBurst(0.02, 0.02);
  }

  static keyThock() {
    // Low-passed click — used for password lockpicking lock-ins.
    Haptics.tick();
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const bufferSize = ctx.sampleRate * 0.04;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = 0.07;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.4;
    src.connect(filter).connect(g).connect(this.bus()!);
    src.start();
  }

  static modemHandshake() {
    // Composed sound: noise crackle → arpeggio → carrier lock.
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    // Crackle (200ms)
    const bufferSize = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = i < 0.4 * bufferSize ? 1 - i / (0.4 * bufferSize) : 0;
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    src.connect(filter).connect(g).connect(this.bus()!);
    src.start();

    // Arpeggio 220 → 440 → 660 → 880 (4 tones, square wave, telephony feel).
    // Timings come from MODEM_TIMELINE so the Connecting text lands on each tone.
    const tones = [220, 440, 660, 880];
    tones.forEach((freq, i) => {
      setTimeout(
        () => this.beep(freq, 0.12, 'square', 0.04),
        MODEM_TIMELINE.arpeggioStartMs + i * MODEM_TIMELINE.arpeggioStepMs,
      );
    });

    // Carrier lock at end — pure tone fades in then out.
    setTimeout(() => {
      const osc = ctx.createOscillator();
      const gg = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1320;
      gg.gain.value = 0;
      osc.connect(gg).connect(this.bus()!);
      const now = ctx.currentTime;
      gg.gain.linearRampToValueAtTime(0.05, now + 0.04);
      gg.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.6);
    }, MODEM_TIMELINE.carrierAtMs);
  }

  static proxyCrunch() {
    // Used when a proxy layer breaks: filtered white noise + low sine sweep.
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    this.noiseBurst(0.16, 0.05);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 110;
    g.gain.value = 0.05;
    osc.connect(g).connect(this.bus()!);
    const now = ctx.currentTime;
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.18);
    g.gain.linearRampToValueAtTime(0, now + 0.22);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  static auditPulse() {
    // BankWash audit pulse — quick double square at 980Hz.
    this.beep(980, 0.04, 'square', 0.05);
    setTimeout(() => this.beep(880, 0.04, 'square', 0.05), 90);
  }

  static scannerProbe() {
    // Soft sonar ping when the player begins a scanner probe.
    this.beep(620, 0.08, 'sine', 0.04);
    setTimeout(() => this.beep(440, 0.12, 'sine', 0.03), 90);
  }

  static scannerComplete() {
    // Resolved a ghost: upward two-tone with a tiny noise tail.
    this.beep(660, 0.06, 'sine', 0.05);
    setTimeout(() => this.beep(990, 0.08, 'sine', 0.05), 70);
    setTimeout(() => this.noiseBurst(0.05, 0.018), 170);
  }

  static proxyBypassed() {
    this.beep(440, 0.08, 'square', 0.05);
    setTimeout(() => this.beep(660, 0.1, 'square', 0.05), 80);
  }

  static passwordChar() {
    this.beep(1320, 0.025, 'square', 0.03);
  }

  static missionComplete() {
    Haptics.success();
    this.beep(660, 0.08, 'sine', 0.06);
    setTimeout(() => this.beep(990, 0.12, 'sine', 0.06), 90);
    setTimeout(() => this.beep(1320, 0.2, 'sine', 0.05), 220);
  }

  static autopilotEngage() {
    // Confident "I've got this" four-tone ascending arpeggio + breath of noise.
    this.beep(440, 0.05, 'square', 0.04);
    setTimeout(() => this.beep(660, 0.05, 'square', 0.04), 70);
    setTimeout(() => this.beep(880, 0.05, 'square', 0.04), 140);
    setTimeout(() => this.beep(1320, 0.18, 'sine', 0.05), 210);
    setTimeout(() => this.noiseBurst(0.16, 0.02), 240);
  }

  static creditGain() {
    this.beep(880, 0.06, 'sine', 0.05);
    setTimeout(() => this.beep(1320, 0.06, 'sine', 0.05), 60);
  }

  static traceWarning() {
    Haptics.warning();
    if (!this.enabled) return;
    this.beep(220, 0.18, 'square', 0.06);
    setTimeout(() => this.beep(220, 0.18, 'square', 0.06), 220);
    setTimeout(() => this.beep(220, 0.18, 'square', 0.06), 440);
  }

  /**
   * Adaptive Sentinel countermeasure cue — a cold "it noticed" snap: a high
   * blip dropping into a detuned sawtooth dyad. Mechanical and distinct from the
   * trace's flat square pulses, so the player feels the AI adapt without looking.
   */
  static sentinelStrike() {
    Haptics.warning();
    if (!this.enabled) return;
    this.beep(1200, 0.09, 'triangle', 0.05);
    setTimeout(() => this.beep(720, 0.16, 'sawtooth', 0.05), 90);
    setTimeout(() => this.beep(680, 0.16, 'sawtooth', 0.04), 110);
  }

  static gatewaySeized() {
    Haptics.heavy();
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 880;
    g.gain.value = 0.08;
    osc.connect(g).connect(this.bus()!);
    const now = ctx.currentTime;
    osc.frequency.exponentialRampToValueAtTime(60, now + 1.4);
    g.gain.linearRampToValueAtTime(0, now + 1.5);
    osc.start(now);
    osc.stop(now + 1.5);
  }

  // ── shell easter eggs ─────────────────────────────────────────────────────
  // Still procedural, still no asset files (§10). Each of these is one gesture:
  // a coil, a blip, a wobble.

  /**
   * The degauss thunk.
   *
   * A real degauss is a mains-frequency burst through a copper loop, damping
   * over about a third of a second — so this is 50Hz amplitude-modulated noise
   * with an exponential decay, not a beep. It is the most physically satisfying
   * sound any computer ever made and it deserves to be modelled rather than
   * approximated with a sine.
   */
  static degauss() {
    Haptics.heavy();
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.42;

    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      // 50Hz hum modulating broadband noise, both decaying together.
      const decay = Math.exp(-t * 9);
      const hum = Math.sin(2 * Math.PI * 50 * t);
      data[i] = (Math.random() * 2 - 1) * 0.5 * hum * decay;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    src.connect(filter).connect(g).connect(this.bus()!);
    src.start(now);

    // The mechanical clunk of the relay that puts the coil across the mains.
    this.beep(70, 0.09, 'square', 0.06);
  }

  /** 1985. Square wave, no envelope worth mentioning, straight up the scale. */
  static arcadeBlip() {
    this.beep(523, 0.05, 'square', 0.05);
    setTimeout(() => this.beep(784, 0.05, 'square', 0.05), 60);
    setTimeout(() => this.beep(1047, 0.05, 'square', 0.05), 120);
    setTimeout(() => this.beep(1568, 0.16, 'square', 0.05), 180);
  }

  static startAmbient() {
    if (!this.enabled) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx || this.ambientNode) return;
    // 60Hz sub-bass + 5th harmonic for body. Filtered so it doesn't muddy.
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.value = 60;
    harm.type = 'sine';
    harm.frequency.value = 300; // 5th harmonic
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.6;
    gain.gain.value = 0.028;
    osc.connect(filter).connect(gain).connect(this.bus()!);
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.006;
    harm.connect(harmGain).connect(this.bus()!);
    osc.start();
    harm.start();
    this.ambientNode = { osc, harm, gain, harmGain };
  }

  static stopAmbient() {
    if (!this.ambientNode || !this.ctx) return;
    const { osc, harm, gain, harmGain } = this.ambientNode;
    const now = this.ctx.currentTime;
    gain.gain.linearRampToValueAtTime(0, now + 0.4);
    harmGain.gain.linearRampToValueAtTime(0, now + 0.4);
    setTimeout(() => {
      for (const node of [osc, harm]) {
        try {
          node.stop();
        } catch {
          /* already stopped */
        }
      }
    }, 500);
    this.ambientNode = null;
  }
}
