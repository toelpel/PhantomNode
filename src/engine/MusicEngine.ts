/**
 * The one surface the store and the app talk to.
 *
 * Picks a renderer from the installed sound card's profile and forwards to it,
 * so nothing upstream knows — or needs to know — whether the Gateway is running
 * FM oscillators or a wavetable bank. Swapping cards mid-session swaps the
 * renderer underneath a playing track.
 *
 * Impure. All musical decisions live in `MusicComposer`; all capability
 * decisions live in `SoundcardEngine`. This module is plumbing.
 */

import { compose } from './MusicComposer';
import { channelsFor, profileForTier } from './SoundcardEngine';
import { FmRenderer } from './FmRenderer';
import { SoundEngine } from './SoundEngine';
import type { SoundFontRenderer } from './SoundFontRenderer';
import type { ComposedTrack, FidelityProfile, TrackDef } from '../types/music';

/**
 * The wavetable path is code-split.
 *
 * The SoundFont synth and the MIDI writer are ~115 kB gzipped, and bundling
 * them into the entry chunk would mean every player pays for the wavetable
 * card whether or not they own one — which is precisely the cost ADR-0001
 * promised to keep off the backs of tier-0 and tier-1 Gateways. The FM path
 * stays in the main bundle: it is a few oscillators and costs nothing.
 */
const loadSoundFontModule = () => import('./SoundFontRenderer');

type Renderer = FmRenderer | SoundFontRenderer;

/** Composed tracks are deterministic, so composing one twice is pure waste. */
const composed = new Map<string, ComposedTrack>();

function composedFor(track: TrackDef): ComposedTrack {
  const hit = composed.get(track.id);
  if (hit) return hit;
  const built = compose(track);
  composed.set(track.id, built);
  return built;
}

let fm: FmRenderer | null = null;
let sf: SoundFontRenderer | null = null;
let active: Renderer | null = null;
let currentTrackId: string | null = null;
let currentTier = 0;
let endCb: (() => void) | null = null;
/** Set while the wavetable bank is in flight, for the app's loading readout. */
let loading = false;

async function rendererFor(
  profile: FidelityProfile,
  out: AudioNode,
  ctx: AudioContext,
): Promise<Renderer> {
  if (profile.renderer === 'fm') {
    fm ??= new FmRenderer(ctx, out);
    return fm;
  }
  if (!sf) {
    const mod = await loadSoundFontModule();
    sf = new mod.SoundFontRenderer(ctx, out);
  }
  return sf;
}

export const MusicEngine = {
  /** True while the wavetable bank is downloading. */
  isLoading(): boolean {
    return loading;
  },

  currentTrackId(): string | null {
    return currentTrackId;
  },

  /**
   * Start the wavetable download without playing anything.
   *
   * Called when the player buys a tier-2+ card: the purchase click is a real
   * user gesture, and it is the honest moment for the load — the card ships
   * with its wavetable ROM.
   */
  prefetch(tier: number): void {
    if (profileForTier(tier)?.renderer !== 'soundfont') return;
    loading = true;
    void loadSoundFontModule()
      .then((mod) => mod.prefetchSoundFont())
      .catch(() => undefined)
      .finally(() => {
        loading = false;
      });
  },

  /**
   * Load and play a track at the given card tier.
   *
   * Returns false when the Gateway has no audio hardware — the caller shows
   * the "no sound card" state rather than silently doing nothing.
   */
  async play(track: TrackDef, tier: number): Promise<boolean> {
    const profile = profileForTier(tier);
    if (!profile) return false;

    // init() is safe here: every path into playback starts at a click.
    const ctx = SoundEngine.context();
    const bus = SoundEngine.musicBus();
    if (!ctx || !bus) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        /* some browsers refuse outside a gesture — playback just stays silent */
      }
    }

    const next = await rendererFor(profile, bus, ctx);
    if (active && active !== next) {
      active.stop();
      active.onEnd(null);
    }

    const model = composedFor(track);
    const allowed = channelsFor(profile, model.channels.keys());

    loading = profile.renderer === 'soundfont';
    try {
      await next.load(model, profile, allowed);
    } catch {
      loading = false;
      return false;
    }
    loading = false;

    active = next;
    currentTrackId = track.id;
    currentTier = tier;
    next.onEnd(() => endCb?.());
    next.play();
    return true;
  },

  resume(): void {
    active?.play();
  },

  pause(): void {
    active?.pause();
  },

  stop(): void {
    active?.stop();
    currentTrackId = null;
  },

  seek(sec: number): void {
    active?.seek(sec);
  },

  position(): number {
    return active?.position() ?? 0;
  },

  /** Fired when the current track reaches its end — drives auto-advance. */
  onTrackEnd(cb: (() => void) | null): void {
    endCb = cb;
  },

  /**
   * React to a card upgrade mid-session.
   *
   * Returns the track that needs restarting, so the caller can put it back on
   * rather than leaving the player silently stopped. Every tier change reloads,
   * not only a generation change: channel count, stereo and the effect sends
   * are baked in at load time, so a WAVE-16 → WAVE-32 step needs the same
   * treatment as FM → wavetable.
   */
  tierChanged(tier: number): string | null {
    if (tier === currentTier) return null;
    const profile = profileForTier(tier);
    currentTier = tier;
    if (!profile) {
      this.stop();
      return null;
    }
    const id = currentTrackId;
    if (id) active?.stop();
    return id;
  },

  /** Drop everything — identity reset / game over. */
  dispose(): void {
    fm?.dispose();
    sf?.dispose();
    fm = null;
    sf = null;
    active = null;
    currentTrackId = null;
    endCb = null;
  },
};
