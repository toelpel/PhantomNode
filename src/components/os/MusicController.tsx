import { useEffect, useLayoutEffect, useRef } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { useMusicStore } from '../../store/musicStore';
import { MusicEngine } from '../../engine/MusicEngine';
import { SoundEngine } from '../../engine/SoundEngine';
import { availableTracks, trackById } from '../../engine/MusicLibrary';
import { duckGainFor } from '../../engine/SoundcardEngine';

/**
 * Headless. Keeps the soundtrack alive independently of the player window.
 *
 * Three jobs, none of which belong in `tracker.exe` — closing that window
 * should stop the *interface*, not the music:
 *
 *  1. **Ducking.** Music drops to a bed during a live hack and thins further
 *     past the 75% bail warning, so the trace alarm always cuts through and
 *     the room going quiet is itself a tell.
 *  2. **Auto-advance.** When a track ends, hand the store the playable library
 *     and start whatever it picks.
 *  3. **Card changes.** Swapping the sound card mid-session changes the
 *     renderer, the channel count and the stereo field, all of which are baked
 *     in at load time — so the current track is reloaded rather than left in a
 *     state that no longer matches the hardware.
 */
export function MusicController() {
  const inHack = useNetworkStore((s) => !!s.session?.connected);
  const traceProgress = useNetworkStore((s) => s.trace.progress);
  const soundcard = usePlayerStore((s) => s.hardware.soundcard);
  const unlocked = usePlayerStore((s) => s.unlockedTrackIds);

  // ── 1. Ducking ──
  useEffect(() => {
    SoundEngine.setMusicDuck(duckGainFor({ inHack, tracePct: traceProgress }));
  }, [inHack, traceProgress]);

  // ── 2. Auto-advance ──
  // The library is read at fire time rather than captured in the closure, so a
  // track unlocked mid-session is immediately eligible.
  const libRef = useRef({ soundcard, unlocked });
  // Written in a layout effect, not in render: a render may be discarded or
  // run twice, and a ref written there can keep a value no commit ever showed.
  // Layout (not passive) so the ref is current in the same frame as the paint
  // the value came from — `onTrackEnd` can fire at any moment.
  useLayoutEffect(() => {
    libRef.current = { soundcard, unlocked };
  });

  useEffect(() => {
    MusicEngine.onTrackEnd(() => {
      const { soundcard: tier, unlocked: have } = libRef.current;
      const ids = availableTracks(tier, have).map((t) => t.id);
      const nextId = useMusicStore.getState().next(ids, { auto: true });
      if (!nextId) return;
      const track = trackById(nextId);
      if (track) void MusicEngine.play(track, tier);
    });
    return () => MusicEngine.onTrackEnd(null);
  }, []);

  // ── 3. Card changes ──
  const firstTier = useRef(true);
  useEffect(() => {
    // Skip the mount pass: `tierChanged` would otherwise treat the initial
    // hardware read as an upgrade and restart nothing to no purpose.
    if (firstTier.current) {
      firstTier.current = false;
      return;
    }
    const restartId = MusicEngine.tierChanged(soundcard);
    // Losing the card entirely (identity reset) stops playback rather than
    // trying to reload into hardware that is no longer there.
    if (!restartId) {
      if (soundcard <= 0) useMusicStore.getState().reset();
      return;
    }
    const track = trackById(restartId);
    if (!track) return;
    if (useMusicStore.getState().playing) {
      void MusicEngine.play(track, soundcard);
    }
  }, [soundcard]);

  // A track that stopped being playable (card removed, identity reset) must
  // not linger as the selection.
  useEffect(() => {
    const ids = availableTracks(soundcard, unlocked).map((t) => t.id);
    useMusicStore.getState().ensurePlayable(ids);
  }, [soundcard, unlocked]);

  return null;
}
