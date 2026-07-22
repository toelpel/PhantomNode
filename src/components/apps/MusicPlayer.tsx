import { useEffect, useRef, useState } from 'react';
import { AppHeader, HeaderPill } from '../ui/AppHeader';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { useMusicStore } from '../../store/musicStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { MusicEngine } from '../../engine/MusicEngine';
import { availableTracks, lockedTracks } from '../../engine/MusicLibrary';
import { profileForTier } from '../../engine/SoundcardEngine';
import { TRACKS } from '../../data/tracks';
import { compose } from '../../engine/MusicComposer';
import type { CatalogTrack } from '../../types/music';

/** seconds → m:ss. */
function clock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * What an anonymous slot says about itself.
 *
 * Enough to tell the player whether the thing is bought or found — otherwise
 * the collection is a wall of question marks with no way in — but never enough
 * to say *which host*. The app is a tape deck, not a treasure map.
 */
const LOCKED_HINT: Record<CatalogTrack['origin'], string> = {
  factory: 'ships with a better card',
  drop: 'unreleased · somewhere on the wire',
  mail: 'unreleased · nobody has sent you this',
};

/** Track length, memoised across renders — composing is not free. */
const lengthCache = new Map<string, number>();
function lengthOf(track: CatalogTrack): number {
  const hit = lengthCache.get(track.id);
  if (hit !== undefined) return hit;
  const sec = compose(track).durationSec;
  lengthCache.set(track.id, sec);
  return sec;
}

/**
 * tracker.exe — the Gateway's music player.
 *
 * Two things gate what you hear and they are deliberately independent: the
 * sound card decides *how it sounds*, the world decides *what you have*. With
 * no card the app is a shop window for the upgrade; with one it is a demoscene
 * tape deck.
 */
export function MusicPlayer() {
  const soundcard = usePlayerStore((s) => s.hardware.soundcard);
  const unlocked = usePlayerStore((s) => s.unlockedTrackIds);
  const musicVolume = useUIStore((s) => s.musicVolume);
  const musicMuted = useUIStore((s) => s.musicMuted);
  const setMusicVolume = useUIStore((s) => s.setMusicVolume);
  const setMusicMuted = useUIStore((s) => s.setMusicMuted);

  const currentTrackId = useMusicStore((s) => s.currentTrackId);
  const playing = useMusicStore((s) => s.playing);
  const shuffle = useMusicStore((s) => s.shuffle);
  const repeat = useMusicStore((s) => s.repeat);

  const profile = profileForTier(soundcard);
  const library = availableTracks(soundcard, unlocked);
  const locked = lockedTracks(soundcard, unlocked);
  const current = library.find((t) => t.id === currentTrackId) ?? null;

  const [pos, setPos] = useState(0);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  // Position readout. A 250ms poll is plenty for a progress bar and costs
  // nothing next to running the synth.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setPos(MusicEngine.position()), 250);
    return () => clearInterval(t);
  }, [playing]);

  const start = async (id: string) => {
    const track = library.find((t) => t.id === id);
    if (!track) return;
    SoundEngine.uiClick();
    setBusy(true);
    useMusicStore.getState().select(id);
    const ok = await MusicEngine.play(track, soundcard);
    setBusy(false);
    if (!ok) useMusicStore.getState().setPlaying(false);
    setPos(0);
  };

  const toggle = () => {
    SoundEngine.uiClick();
    if (!current) {
      if (library[0]) void start(library[0].id);
      return;
    }
    if (playing) {
      MusicEngine.pause();
      useMusicStore.getState().setPlaying(false);
    } else if (MusicEngine.currentTrackId() === current.id) {
      MusicEngine.resume();
      useMusicStore.getState().setPlaying(true);
    } else {
      void start(current.id);
    }
  };

  const step = (dir: 1 | -1) => {
    SoundEngine.uiClick();
    const ids = library.map((t) => t.id);
    const next =
      dir === 1
        ? useMusicStore.getState().next(ids)
        : useMusicStore.getState().prev(ids);
    if (next) void start(next);
  };

  // ── No audio hardware ────────────────────────────────────────────────────
  if (!profile) {
    return (
      <div className="font-mono text-xs h-full flex flex-col">
        <AppHeader title="Tracker" meta="no audio device">
          <HeaderPill tone="danger">NO SOUND CARD</HeaderPill>
        </AppHeader>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
          <div className="text-muted tracking-[0.3em] text-[10px]">
            ─── AUDIO SUBSYSTEM ABSENT ───
          </div>
          <div className="text-text max-w-[46ch] leading-relaxed">
            This gateway shipped without an audio device. The previous owner
            stripped it, or never fitted one.
          </div>
          <div className="text-muted max-w-[52ch] leading-relaxed">
            Fit a card in <span className="text-primary">gateway.exe</span>. An
            <span className="text-primary"> OPL-2 FM</span> board is ¢1,200 and
            comes with three releases. Wavetable cards cost more and sound like
            it.
          </div>
          {unlocked.length > 0 && (
            <div className="border border-warn/40 bg-warn/5 text-trace-warm px-3 py-2 mt-2">
              {unlocked.length} release{unlocked.length === 1 ? '' : 's'} in
              storage with nothing to play {unlocked.length === 1 ? 'it' : 'them'} on.
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Player ───────────────────────────────────────────────────────────────
  return (
    <div className="font-mono text-xs h-full flex flex-col">
      <AppHeader
        title="Tracker"
        meta={`${library.length}/${TRACKS.length} releases`}
      >
        <HeaderPill tone="accent" title={profile.blurb}>
          {profile.name}
        </HeaderPill>
      </AppHeader>

      <div className="flex-1 flex gap-3 min-h-0">
        {/* ── Library ─────────────────────────────────────────────────── */}
        <div
          ref={listRef}
          className="w-[46%] min-w-[190px] overflow-y-auto border border-border bg-background"
        >
          {library.map((t) => {
            const on = t.id === current?.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => void start(t.id)}
                className={[
                  'w-full text-left px-2 py-1.5 border-b border-border/60 transition-colors',
                  on
                    ? 'bg-primary-ghost/25 border-l-2 border-l-primary'
                    : 'hover:bg-surface border-l-2 border-l-transparent',
                ].join(' ')}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={on ? 'text-primary truncate' : 'text-text truncate'}>
                    {on && playing ? '▸ ' : ''}
                    {t.title}
                  </span>
                  <span className="type-micro text-muted tabular-nums flex-shrink-0">
                    {clock(lengthOf(t))}
                  </span>
                </div>
                <div className="type-micro text-muted truncate">
                  {t.artist} · {t.group} · {t.bpm} bpm
                  {t.origin === 'drop' && (
                    <span className="text-accent"> · found</span>
                  )}
                </div>
              </button>
            );
          })}

          {/* Undiscovered releases show as anonymous slots: the collection has
              a visible shape without the app becoming a map of which box holds
              what. */}
          {locked.map((t) => (
            <div
              key={t.id}
              className="px-2 py-1.5 border-b border-border/60 border-l-2 border-l-transparent opacity-45"
              title="Not in your collection yet"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-muted tracking-[0.25em]">▚▚▚▚▚▚▚▚</span>
                <span className="type-micro text-muted flex-shrink-0">—:——</span>
              </div>
              <div className="type-micro text-muted">
                {LOCKED_HINT[t.origin]}
              </div>
            </div>
          ))}
        </div>

        {/* ── NFO + transport ─────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 border border-border bg-background p-2 overflow-y-auto min-h-0">
            {current ? (
              <>
                <div className="text-primary tracking-widest mb-0.5">
                  {current.title.toUpperCase()}
                </div>
                <div className="type-micro text-muted mb-2">
                  {current.artist} / {current.group} · {current.year} ·{' '}
                  {current.mood} · {current.bpm} bpm
                </div>
                <pre className="text-[10px] leading-[1.45] text-muted whitespace-pre-wrap break-words">
                  {current.nfo}
                </pre>
              </>
            ) : (
              <div className="text-muted h-full flex items-center justify-center text-center px-4">
                Pick a release.
              </div>
            )}
          </div>

          {/* Progress */}
          <div className="mt-2 flex items-center gap-2">
            <span className="type-micro text-muted tabular-nums w-9 text-right">
              {clock(pos)}
            </span>
            <div className="flex-1 h-[3px] bg-border relative">
              <div
                className="absolute inset-y-0 left-0 bg-primary"
                style={{
                  width: current
                    ? `${Math.min(100, (pos / Math.max(1, lengthOf(current))) * 100)}%`
                    : '0%',
                }}
              />
            </div>
            <span className="type-micro text-muted tabular-nums w-9">
              {current ? clock(lengthOf(current)) : '0:00'}
            </span>
          </div>

          {/* Transport */}
          <div className="mt-2 flex items-center gap-1">
            <Ctl label="⏮" title="Previous" onClick={() => step(-1)} disabled={!library.length} />
            <Ctl
              label={busy ? '…' : playing ? '❚❚' : '▶'}
              title={playing ? 'Pause' : 'Play'}
              onClick={toggle}
              disabled={!library.length || busy}
              wide
              active={playing}
            />
            <Ctl label="⏭" title="Next" onClick={() => step(1)} disabled={!library.length} />
            <Ctl
              label="⇄"
              title={shuffle ? 'Shuffle: on' : 'Shuffle: off'}
              onClick={() => {
                SoundEngine.uiClick();
                useMusicStore.getState().toggleShuffle();
              }}
              active={shuffle}
            />
            <Ctl
              label={repeat === 'one' ? '↺¹' : '↺'}
              title={`Repeat: ${repeat}`}
              onClick={() => {
                SoundEngine.uiClick();
                useMusicStore.getState().cycleRepeat();
              }}
              active={repeat !== 'off'}
            />

            <div className="flex-1" />

            <Ctl
              label={musicMuted ? '🔇' : '♪'}
              title={musicMuted ? 'Music muted' : 'Mute music'}
              onClick={() => {
                SoundEngine.uiClick();
                setMusicMuted(!musicMuted);
              }}
              active={!musicMuted}
            />
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(musicVolume * 100)}
              onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
              className="w-20 accent-primary"
              title="Music level — independent of the SFX master"
              aria-label="Music volume"
            />
          </div>

          <div className="type-micro text-muted mt-1.5 leading-relaxed">
            {profile.blurb}
            <br />
            wavetable: GeneralUser GS by S. Christian Collins · synth:
            SpessaSynth
          </div>
        </div>
      </div>
    </div>
  );
}

function Ctl({
  label,
  title,
  onClick,
  active,
  disabled,
  wide,
}: {
  label: string;
  title: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={[
        'h-[22px] flex items-center justify-center border text-[11px] transition-colors',
        wide ? 'w-10' : 'w-7',
        disabled
          ? 'border-border text-muted/40'
          : active
            ? 'border-primary text-primary bg-primary-ghost/25'
            : 'border-border text-muted hover:text-primary hover:border-primary',
      ].join(' ')}
    >
      {label}
    </button>
  );
}
