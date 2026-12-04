import { missingToolLabel } from './missingTool';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { PhishingEngine } from '../../engine/PhishingEngine';
import { disabledToolId } from '../../engine/Nemesis';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';

const TRACK_WIDTH = 480;
const CURSOR_TICK_MS = 16; // ~60fps
const WRONG_TRACE_BUMP = 4;
const MAX_SWEET_WIDTH = 56; // even v5 can't trivialise this
const MIN_CURSOR_SPEED = 2.0; // even v5 still feels brisk
const MISS_LIMIT = 4; // misses on a single slot before the lock hardens

/**
 * Lockpick-style PasswordCracker.
 *
 * Each char position has a horizontal track. A cursor sweeps left↔right at
 * a speed inversely proportional to the cracker software version (higher
 * version = slower cursor = easier). A randomly-placed "sweet spot" must be
 * hit by clicking [LOCK] or pressing Space. Sweet-spot width scales up with
 * software version and down with target.passwordStrength.
 *
 * Hit = lock the slot, advance to next.
 * Miss = +5% trace and the sweet spot relocates.
 *
 * No auto-tick. Real skill. Higher cracker = bigger margin.
 */

/**
 * Where a held credential came from, for the readout. Three approaches now bank
 * one: social engineering, a stolen credential file, and a Cold Approach exploit
 * chained out of a captured image. The credential itself is identical by design
 * — only the label distinguishes them, so the player is told which of their own
 * choices is paying off here.
 */
function credSourceLabel(cred?: { coldSourceId?: string; assetSourceId?: string }): string {
  if (cred?.coldSourceId) return 'cold-approach exploit';
  if (cred?.assetSourceId) return 'stolen credentials';
  return 'phished creds';
}

export function PasswordCracker() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const setPhaseProgress = useNetworkStore((s) => s.setPhaseProgress);
  const cracker = usePlayerStore((s) => {
    const ordered = s.usableSoftware('password_cracker');
    const sabotaged = disabledToolId();
    // If GHOST_7 disabled the player's top cracker, drop to the next-best.
    return ordered.find((x) => x.id !== sabotaged) ?? ordered[0];
  });

  const target = session ? getServerById(session.targetServerId) : null;
  const strength = target?.passwordStrength ?? 1;
  const slotCount = Math.max(3, strength * 2);
  const version = cracker?.version ?? 1;

  // Phished credentials pre-solve part (or all) of the key. Read once,
  // non-consuming, so the StrictMode double-mount can't drop it; the credential
  // is only *consumed* when the phase actually resolves (see the allDone effect).
  const [cred] = useState(() =>
    target ? usePlayerStore.getState().credentialFor(target.id) : undefined,
  );
  const credPreSolved = cred
    ? PhishingEngine.authPreSolve(cred.quality, slotCount)
    : 0;
  const fullyPhished = credPreSolved >= slotCount;

  /**
   * Lockout mode — entered after MISS_LIMIT misses on a single slot. The
   * cursor doubles speed and the sweet spot halves. No escape, no abort.
   * The player has to clear the remaining slots under duress.
   */
  const [lockout, setLockout] = useState(false);

  const cursorSpeed = useMemo(() => {
    const base = Math.max(MIN_CURSOR_SPEED, 4.4 - version * 0.5 + strength * 0.35);
    return lockout ? base * 1.6 : base;
  }, [version, strength, lockout]);

  const masteryForWidth = usePlayerStore((s) => s.mastery.password_cracker);
  const sweetWidth = useMemo(() => {
    // Software sets the base margin; mastery ("muscle memory") widens it on top
    // — you get better at *playing*, you never skip. Lockout still halves it.
    const base = Math.min(
      MAX_SWEET_WIDTH,
      Math.max(32, 26 + version * 8 - strength * 4),
    );
    const withPerk = base + MasteryEngine.sweetSpotBonus(masteryForWidth);
    return lockout ? Math.max(20, withPerk * 0.7) : withPerk;
  }, [version, strength, lockout, masteryForWidth]);

  const [activeSlot, setActiveSlot] = useState(credPreSolved);
  const [autopilot, setAutopilot] = useState(false);
  const totalMissesRef = useRef(0);
  const credConsumedRef = useRef(false);

  const [cursorX, setCursorX] = useState(0);
  const cursorXRef = useRef(0);
  const directionRef = useRef<1 | -1>(1);

  // The lockpick physics live in a fixed TRACK_WIDTH coordinate space (so the
  // sweep speed + sweet-spot difficulty are identical on every device). We only
  // change how it is RENDERED: the visible track fills the panel (capped at
  // TRACK_WIDTH so desktop is unchanged), and positions are mapped by
  // `renderScale`. This guarantees the cursor + sweet-spot always fit on screen
  // — no CSS-transform overflow that pushed the band off a narrow phone.
  const trackWrapRef = useRef<HTMLDivElement>(null);
  const [trackW, setTrackW] = useState(TRACK_WIDTH);
  useEffect(() => {
    const el = trackWrapRef.current;
    if (!el) return;
    const measure = () =>
      setTrackW(Math.min(TRACK_WIDTH, el.clientWidth || TRACK_WIDTH));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const renderScale = trackW / TRACK_WIDTH;
  const speedRef = useRef(cursorSpeed);
  // Layout effect rather than a render-phase write. The cursor interval reads
  // this every tick, so it has to be current in the committed frame.
  useLayoutEffect(() => {
    speedRef.current = cursorSpeed;
  });

  // Sweet spot start position per slot, generated on demand.
  const [sweetStart, setSweetStart] = useState(() =>
    Math.random() * (TRACK_WIDTH - sweetWidth),
  );
  const [hitFlash, setHitFlash] = useState<'hit' | 'miss' | null>(null);
  const [misses, setMisses] = useState(0);
  // Which slots are locked in. Read during render (the slot row below), so
  // this is state rather than a ref — a ref mutated in a handler leaves the
  // row showing whatever the last unrelated re-render happened to paint.
  const [locked, setLocked] = useState<boolean[]>(() =>
    Array.from({ length: slotCount }, (_, i) => i < credPreSolved),
  );

  const mastery = usePlayerStore((s) => s.mastery.password_cracker);
  const eligibility = useMemo(
    () =>
      MasteryEngine.canAutopilot({
        category: 'password_cracker',
        mastery,
        targetSecurity: target?.securityLevel ?? 1,
        softwareVersion: version,
      }),
    [mastery, target?.securityLevel, version],
  );

  const engageAutopilot = useCallback(() => {
    setAutopilot(true);
    setLocked(Array.from({ length: slotCount }, () => true));
    setActiveSlot(slotCount);
  }, [slotCount]);

  const allDone = activeSlot >= slotCount;

  // Cursor animation loop.
  useEffect(() => {
    if (allDone) return;
    const id = window.setInterval(() => {
      let next = cursorXRef.current + speedRef.current * directionRef.current;
      if (next >= TRACK_WIDTH) {
        next = TRACK_WIDTH;
        directionRef.current = -1;
      } else if (next <= 0) {
        next = 0;
        directionRef.current = 1;
      }
      cursorXRef.current = next;
      setCursorX(next);
    }, CURSOR_TICK_MS);
    return () => window.clearInterval(id);
  }, [allDone]);

  useEffect(() => {
    setPhaseProgress((activeSlot / slotCount) * 100);
  }, [activeSlot, slotCount, setPhaseProgress]);

  const attemptLock = useCallback(() => {
    if (allDone || hitFlash) return;
    const cursorCenter = cursorXRef.current;
    const inSweet =
      cursorCenter >= sweetStart && cursorCenter <= sweetStart + sweetWidth;
    if (inSweet) {
      SoundEngine.keyThock();
      setLocked((prev) => {
        const next = [...prev];
        next[activeSlot] = true;
        return next;
      });
      setHitFlash('hit');
      setTimeout(() => {
        setHitFlash(null);
        setActiveSlot((s) => s + 1);
        // Reset cursor for next slot at the opposite end for visual variety.
        cursorXRef.current = directionRef.current === 1 ? 0 : TRACK_WIDTH;
        setCursorX(cursorXRef.current);
        setSweetStart(Math.random() * (TRACK_WIDTH - sweetWidth));
      }, 220);
    } else {
      SoundEngine.uiClick();
      setHitFlash('miss');
      // Trace bump escalates pre-lockout to discourage spam — but caps once
      // lockout is engaged, so the player has a recoverable window on top
      // of the already-harder geometry.
      const rawBump = WRONG_TRACE_BUMP + misses * 2;
      const bump = lockout ? Math.min(12, rawBump) : rawBump;
      useNetworkStore.getState().bumpTrace(bump);
      // A missed lock is a tell the sentinel reads (no-op off sentinel targets).
      useNetworkStore.getState().feedSentinel('fumble');
      totalMissesRef.current += 1;
      const nextMisses = misses + 1;
      setMisses(nextMisses);
      if (nextMisses >= MISS_LIMIT && !lockout) {
        // Don't bail — make the rest of the lock harder. Player is committed.
        setLockout(true);
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'LOCK HARDENED',
          body: 'narrower band · faster cursor. finish the job.',
          ttl: 4000,
        });
      }
      setTimeout(() => {
        setHitFlash(null);
        setSweetStart(Math.random() * (TRACK_WIDTH - sweetWidth));
      }, 280);
    }
  }, [activeSlot, allDone, hitFlash, misses, sweetStart, sweetWidth, lockout]);

  // Spacebar to lock.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      attemptLock();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [attemptLock]);

  // Auto-advance phase when done. Awards mastery if hand-played (perfect =
  // no missed clicks) — but not when phished credentials solved the whole key
  // (you didn't play it). The phished credential is *consumed* here, at genuine
  // completion, so a StrictMode throwaway mount can't spend it early.
  useEffect(() => {
    if (!allDone) return;
    if (!autopilot && !fullyPhished && target) {
      usePlayerStore
        .getState()
        .gainMastery(
          'password_cracker',
          target.securityLevel,
          totalMissesRef.current === 0,
        );
    }
    const t = setTimeout(() => {
      if (cred && target && !credConsumedRef.current) {
        credConsumedRef.current = true;
        usePlayerStore.getState().consumeCredential(target.id);
      }
      setPhase('access');
    }, fullyPhished ? 700 : 500);
    return () => clearTimeout(t);
  }, [allDone, autopilot, fullyPhished, cred, setPhase, target]);

  // Lockout = harder play, not an abort. Earlier code branched to
  // disconnect() — that was a free exit and removed all tension. Keep going.

  if (!target) return null;

  return (
    <HackOverlay
      title="PASSWORD ACQUISITION"
      subtitle={
        <>
          target <span className="text-primary">{target.name}</span> ·{' '}
          {slotCount}-char key · cracker:{' '}
          <span className="text-accent">
            {cracker?.name ?? missingToolLabel('password_cracker', 'Password-Cracker')}
          </span>
          {MasteryEngine.sweetSpotBonus(masteryForWidth) > 0 && (
            <span className="text-primary">
              {' '}
              · muscle memory +{MasteryEngine.sweetSpotBonus(masteryForWidth)}px
            </span>
          )}
          {credPreSolved > 0 && (
            <span className="text-accent">
              {' '}
              {/* Name the work that earned this. A credential now has three
                  provenances and calling them all "phished" tells a player who
                  spent ten minutes enumerating an image that they were doing
                  something else. */}
              · {credSourceLabel(cred)} pre-solved {credPreSolved}/{slotCount}
            </span>
          )}
        </>
      }
      autopilot={
        !allDone ? (
          <AutopilotButton eligibility={eligibility} onEngage={engageAutopilot} />
        ) : null
      }
      footer={
        <div className="flex items-center justify-between text-[10px] mt-2 tracking-widest">
          <span className="text-muted">
            [SPACE] or [LOCK] · catch cursor in green band · wrong = +
            {WRONG_TRACE_BUMP}% trace (escalates)
          </span>
          <span
            className={
              lockout
                ? 'text-danger'
                : misses >= MISS_LIMIT - 1
                  ? 'text-warn'
                  : 'text-muted'
            }
          >
            {lockout ? 'LOCK HARDENED · FASTER · NARROWER' : `MISS ${misses}/${MISS_LIMIT}`}
          </span>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 my-4">
        {/* Locked slots display */}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: slotCount }).map((_, i) => {
            const isLocked = locked[i] === true;
            const isActive = i === activeSlot;
            return (
              <div
                key={i}
                className={[
                  'w-8 h-10 border flex items-center justify-center text-base font-bold',
                  isLocked
                    ? 'border-primary text-primary'
                    : isActive
                      ? 'border-accent text-accent'
                      : 'border-border text-muted',
                ].join(' ')}
                style={{ fontFamily: 'JetBrains Mono' }}
              >
                {isLocked ? '✓' : isActive ? '▼' : '·'}
              </div>
            );
          })}
        </div>

        {/* Lockpick track — fills the panel (capped at TRACK_WIDTH), positions
            mapped from the logical space so it always fits on screen. */}
        <div ref={trackWrapRef} className="w-full max-w-full flex justify-center">
          <div className="relative" style={{ width: trackW, height: 64 }}>
            {/* Track */}
            <div
              className="absolute left-0 right-0 top-1/2 h-3 -translate-y-1/2 border bg-background"
              style={{
                borderColor:
                  hitFlash === 'hit'
                    ? 'rgb(var(--color-primary))'
                    : hitFlash === 'miss'
                      ? 'rgb(var(--color-danger))'
                      : 'rgb(var(--color-border))',
                transition: 'border-color 120ms',
              }}
            />
            {/* Sweet spot */}
            <div
              className="absolute top-1/2 h-3 -translate-y-1/2"
              style={{
                left: sweetStart * renderScale,
                width: sweetWidth * renderScale,
                background:
                  'linear-gradient(180deg, rgb(var(--color-primary) / 0.85), rgb(var(--color-primary) / 0.35))',
                boxShadow:
                  '0 0 12px rgb(var(--color-primary) / 0.65), inset 0 0 4px rgba(255,255,255,0.2)',
              }}
            />
            {/* Cursor */}
            <div
              className="absolute top-1/2 w-1 h-10 -translate-y-1/2 -translate-x-1/2"
              style={{
                left: cursorX * renderScale,
                background: hitFlash === 'hit' ? 'rgb(var(--color-primary))' : 'rgb(var(--color-warn))',
                boxShadow:
                  hitFlash === 'hit'
                    ? '0 0 14px rgb(var(--color-primary) / 0.8)'
                    : '0 0 8px rgb(var(--color-warn) / 0.6)',
                transition: 'background 120ms, box-shadow 120ms',
              }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={attemptLock}
          disabled={allDone}
          className={[
            'tap px-8 py-3 min-h-[48px] border text-xs tracking-[0.4em]',
            allDone
              ? 'border-border text-muted'
              : 'border-primary text-primary hover:bg-primary hover:text-background active:bg-primary active:text-background',
          ].join(' ')}
        >
          [ LOCK ]
        </button>
      </div>
    </HackOverlay>
  );
}
