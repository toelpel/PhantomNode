import { missingToolLabel } from './missingTool';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { buildKey } from '../../engine/proxyCipher';
import { disabledToolId } from '../../engine/Nemesis';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';

const FULL_POOL = ['▲', '◇', '■', '●', '◐', '✦', '◆', '⬢', '◉', '⬡'];
const SEQUENCE_LENGTH = 4;
// Floor keeps one decoy so even the softest target stays a decode, not a
// give-away. Cap is the full glyph set for mil-grade proxies.
const MIN_POOL = SEQUENCE_LENGTH + 1;
const MAX_POOL = FULL_POOL.length;
const WRONG_TRACE_BUMP = 3;
const TIMEOUT_TRACE_BUMP = 5;

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

function pickN<T>(arr: T[], n: number): T[] {
  const out: T[] = [];
  const pool = [...arr];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(idx, 1)[0]!);
  }
  return out;
}

/**
 * Substitution-cipher ProxyBreaker.
 *
 * Each proxy layer shows a KEY (a cyclic substitution, so no glyph maps to
 * itself) and a 4-glyph CIPHER code. The player must *decode* each glyph via
 * the key and click the plaintext in order — the answer is never shown, you
 * work it out. Software version pre-decodes some positions and shrinks the
 * pool; mastery pre-decodes one more. The layer always leaves at least two
 * positions to solve by hand. Wrong click reshuffles the pool + bumps trace;
 * timeout bumps trace and rebuilds the layer.
 */
const MAX_PRESOLVE = SEQUENCE_LENGTH - 2; // always ≥2 positions to decode
export function ProxyBreaker() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const setPhaseProgress = useNetworkStore((s) => s.setPhaseProgress);
  const proxySoftware = usePlayerStore((s) => {
    const ordered = s.usableSoftware('proxy_bypass');
    const sabotaged = disabledToolId();
    return ordered.find((x) => x.id !== sabotaged) ?? ordered[0];
  });

  const target = session ? getServerById(session.targetServerId) : null;
  // A banked layer skip was already spent at connect; this is the reader.
  // Floored at zero rather than at one — a single-proxy host with a skip in
  // hand has no front door left, which is the point of the hook.
  const layerCount = Math.max(
    0,
    (target?.proxies ?? 0) - (session?.proxyLayersSkipped ?? 0),
  );
  const version = proxySoftware?.version ?? 1;
  const securityLevel = target?.securityLevel ?? 1;
  // Each fired sentinel RE-CIPHER grows the pool by one and rebuilds the layer.
  const reCipher = session?.sentinel?.reCipherNonce ?? 0;

  // Difficulty tracks the TARGET, not just the tool. A sec-1 early job is a
  // small, readable pool; a mil-grade sec-5 proxy fills the glyph set. A better
  // tool eases the pool a notch. Deliberately gentle at the low end — rookies
  // on weak targets get a 5-glyph pool, and even sec-5 tops out at 8, not 10.
  const poolSize = useMemo(
    () =>
      clamp(3 + securityLevel - Math.max(0, version - 2) + reCipher, MIN_POOL, MAX_POOL),
    [securityLevel, version, reCipher],
  );
  // Generous wall-clock so decoding under pressure never feels frantic; a
  // better tool trims it so power play stays tense. Time scales with the
  // visual load rather than a flat cap.
  const layerTimeMs = useMemo(
    () => clamp(11000 + poolSize * 900 - version * 400, 9500, 20000),
    [poolSize, version],
  );

  const [currentLayer, setCurrentLayer] = useState(0);
  const [sequence, setSequence] = useState<string[]>([]); // decoded plaintext
  const [code, setCode] = useState<string[]>([]); // shown cipher glyphs
  const [cipherKey, setCipherKey] = useState<Record<string, string>>({});
  const [pool, setPool] = useState<string[]>([]);
  const [progress, setProgress] = useState(0); // 0..SEQUENCE_LENGTH
  const [timeLeft, setTimeLeft] = useState(layerTimeMs);
  const timeLeftRef = useRef(layerTimeMs);
  const [shake, setShake] = useState(false);
  const [autopilot, setAutopilot] = useState(false);
  /** Used to award mastery only on hand-played, perfect completion. */
  const errorsRef = useRef(0);

  const allDone = layerCount === 0 || currentLayer >= layerCount;

  const mastery = usePlayerStore((s) => s.mastery.proxy_bypass);

  // A perimeter foldout from a Cold Approach (the `proxy` door) pre-decodes
  // extra positions. Read once at mount and consumed when the phase resolves,
  // mirroring how PasswordCracker reads and consumes a phished credential.
  const [foldout] = useState(() => {
    if (!target) return undefined;
    const p = usePlayerStore
      .getState()
      .coldPayoutFor(target.id, useNetworkStore.getState().currentTick);
    return p?.kind === 'proxy' ? p : undefined;
  });
  const foldoutConsumedRef = useRef(false);
  // Full foldout decodes two positions, a partial one. The MAX_PRESOLVE cap
  // below still guarantees ≥2 positions are left to solve by hand, so even a
  // full foldout never auto-passes the layer (M4: how you play, never whether).
  const foldoutDecode = foldout ? Math.max(1, Math.round(foldout.quality * 2)) : 0;

  // How many code positions the tool + muscle memory + a foldout pre-decode.
  const preSolved = useMemo(
    () =>
      Math.min(
        MAX_PRESOLVE,
        Math.max(0, version - 2) +
          MasteryEngine.proxyPreSolveBonus(mastery) +
          foldoutDecode,
      ),
    [version, mastery, foldoutDecode],
  );
  const eligibility = useMemo(
    () =>
      MasteryEngine.canAutopilot({
        category: 'proxy_bypass',
        mastery,
        targetSecurity: target?.securityLevel ?? 1,
        softwareVersion: version,
      }),
    [mastery, target?.securityLevel, version],
  );

  const engageAutopilot = useCallback(() => {
    setAutopilot(true);
    setCurrentLayer(layerCount);
  }, [layerCount]);

  const buildLayer = useCallback(() => {
    const poolSyms = pickN(FULL_POOL, poolSize);
    const key = buildKey(poolSyms);
    // The cipher code is drawn from the *cipher* glyphs (the key's domain).
    const cipher = pickN(poolSyms, SEQUENCE_LENGTH);
    const decoded = cipher.map((c) => key[c]!);
    const display = [...poolSyms].sort(() => Math.random() - 0.5);
    setCipherKey(key);
    setCode(cipher);
    setSequence(decoded);
    setPool(display);
    setProgress(0);
    timeLeftRef.current = layerTimeMs;
    setTimeLeft(layerTimeMs);
  }, [layerTimeMs, poolSize]);

  // Build new layer on mount or layer change.
  useEffect(() => {
    // Deliberate: `buildLayer` draws a fresh substitution key and cipher from
    // Math.random. That cannot be derived during render — a render must be a
    // pure function of its inputs, and deriving it there would reshuffle the
    // puzzle on every repaint. It is gated on the layer actually changing, so
    // it does not cascade.
    // oxlint-disable-next-line react/set-state-in-effect
    if (!allDone) buildLayer();
  }, [currentLayer, allDone, buildLayer]);

  // Layer timeout countdown.
  useEffect(() => {
    if (allDone) return;
    // The clock lives in a ref and the interval callback does the side effects
    // itself. They used to sit INSIDE the `setTimeLeft` updater — and an updater
    // runs during render, so a timeout mutated the network store mid-render
    // ("Cannot update TraceHUD while rendering ProxyBreaker"), and StrictMode's
    // double-invoke billed the +5% trace twice.
    const id = window.setInterval(() => {
      const next = timeLeftRef.current - 100;
      if (next <= 0) {
        SoundEngine.uiClick();
        useNetworkStore.getState().bumpTrace(TIMEOUT_TRACE_BUMP);
        buildLayer();
        return;
      }
      timeLeftRef.current = next;
      setTimeLeft(next);
    }, 100);
    return () => window.clearInterval(id);
  }, [allDone, buildLayer, layerTimeMs]);

  // Phase progress mirror.
  useEffect(() => {
    const pct =
      layerCount === 0
        ? 100
        : ((currentLayer + progress / SEQUENCE_LENGTH) / layerCount) * 100;
    setPhaseProgress(pct);
  }, [currentLayer, layerCount, progress, setPhaseProgress]);

  const handlePick = useCallback(
    (sym: string) => {
      const expected = sequence[progress];
      if (sym === expected) {
        SoundEngine.passwordChar();
        // Computed here, not inside a `setProgress` updater: an updater runs
        // during render and is double-invoked by StrictMode, which scheduled
        // the layer advance twice and skipped a layer in dev.
        const next = progress + 1;
        setProgress(next);
        if (next >= SEQUENCE_LENGTH) {
          SoundEngine.proxyCrunch();
          // Layer cleared.
          setTimeout(() => {
            setCurrentLayer((c) => c + 1);
          }, 220);
        }
      } else {
        SoundEngine.uiClick();
        setShake(true);
        errorsRef.current += 1;
        setTimeout(() => setShake(false), 250);
        // A fumbled glyph is a tell the sentinel reads (no-op off sentinel targets).
        useNetworkStore.getState().feedSentinel('fumble');
        useNetworkStore.getState().bumpTrace(WRONG_TRACE_BUMP);
        // Reshuffle pool but keep sequence/progress.
        setPool((p) => [...p].sort(() => Math.random() - 0.5));
      }
    },
    [progress, sequence],
  );

  // Keyboard: 1–9 and 0 pick the pool cell with that label. The cipher was the
  // one minigame with no key path at all — the cracker has Space, the scrubber
  // has D — and it is the one where a hand already on the number row is
  // fastest. Labels follow the cell, so a reshuffle moves the glyph, not the key.
  const poolRef = useRef(pool);
  useLayoutEffect(() => {
    poolRef.current = pool;
  }, [pool]);
  useEffect(() => {
    if (allDone || autopilot) return;
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (!m) return;
      const idx = m[1] === '0' ? 9 : Number(m[1]) - 1;
      const sym = poolRef.current[idx];
      if (sym === undefined) return;
      e.preventDefault();
      handlePick(sym);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [allDone, autopilot, handlePick]);

  useEffect(() => {
    if (allDone) {
      // Award mastery only when the player hand-flew the layers — skipping
      // via AUTOPILOT or trivial (zero-layer) targets gains nothing.
      if (!autopilot && layerCount > 0 && target) {
        usePlayerStore
          .getState()
          .gainMastery(
            'proxy_bypass',
            target.securityLevel,
            errorsRef.current === 0,
          );
      }
      // Spend the foldout here, once the layers are actually cleared — a bailed
      // connection keeps it, exactly like the auth credential.
      if (foldout && target && !foldoutConsumedRef.current) {
        foldoutConsumedRef.current = true;
        usePlayerStore.getState().consumeColdPayout(target.id);
      }
      const t = setTimeout(() => setPhase('password'), 400);
      return () => clearTimeout(t);
    }
  }, [allDone, autopilot, layerCount, setPhase, target, foldout]);

  if (!target) return null;

  return (
    <HackOverlay
      title="PROXY BYPASS CIPHER"
      subtitle={
        <>
          target <span className="text-primary">{target.name}</span> ·{' '}
          {layerCount}-layer proxy · cipher pool <span className="text-accent">{poolSize}</span>
          {preSolved > 0 && (
            <>
              {' '}
              · <span className="text-primary">{preSolved}</span> pre-decoded
              {foldout && (
                <span className="text-accent"> (cold-approach exploit)</span>
              )}
            </>
          )}{' '}
          · tool:{' '}
          <span className="text-accent">
            {proxySoftware?.name ?? missingToolLabel('proxy_bypass', 'Proxy-Bypass')}
          </span>
        </>
      }
      autopilot={
        layerCount > 0 && !allDone ? (
          <AutopilotButton eligibility={eligibility} onEngage={engageAutopilot} />
        ) : null
      }
      footer={
        <div className="flex items-center justify-between text-[10px] mt-2 tracking-widest">
          <span className="text-muted">
            <span className="hidden sm:inline">
              click or [1]–[{poolSize >= 10 ? '0' : poolSize}] ·{' '}
            </span>
            wrong = +{WRONG_TRACE_BUMP}% trace · timeout = +{TIMEOUT_TRACE_BUMP}%
          </span>
          <span
            className={`shrink-0 whitespace-nowrap pl-2 ${timeLeft < 3000 ? 'text-danger' : 'text-muted'}`}
          >
            T-{(timeLeft / 1000).toFixed(1)}s
          </span>
        </div>
      }
    >
      {layerCount === 0 ? (
        <div className="text-muted italic">
          No proxy layers detected — advancing to authentication.
        </div>
      ) : (
        <div className={`flex flex-col items-center gap-5 my-4 ${shake ? 'animate-pulse' : ''}`}>
          <div className="text-[10px] tracking-[0.4em] text-muted">
            LAYER {currentLayer + 1} / {layerCount}
          </div>

          {/* KEY legend — decode each cipher glyph with this substitution. */}
          <div className="flex flex-col items-center gap-1">
            <div className="text-[9px] tracking-[0.3em] text-muted">
              SUBSTITUTION KEY
            </div>
            {/* The key is the thing being READ under the timer, and on desktop it
                was the smallest glyph row on the panel (14px beside 24px cipher
                cells). Each pair is now a boxed cell at the cipher's own scale.
                Deliberately NOT highlighting the pair for the position being
                decoded: finding it IS the deduction (Phase 5.5), and lighting it
                up would turn the cipher into a lookup. */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[520px]">
              {Object.entries(cipherKey).map(([c, p]) => (
                <span
                  key={c}
                  className="flex items-center gap-1.5 px-2 h-9 border border-border/70 text-2xl sm:text-xl leading-none tabular-nums"
                >
                  <span className="text-accent">{c}</span>
                  <span className="text-muted/60 text-xs">→</span>
                  <span className="text-primary">{p}</span>
                </span>
              ))}
            </div>
          </div>

          {/* CIPHER code — apply the key, click the plaintext below in order. */}
          <div className="flex flex-col items-center gap-1">
            <div className="text-[9px] tracking-[0.3em] text-muted">
              CIPHER — DECODE &amp; CLICK PLAINTEXT
            </div>
            <div className="flex items-center gap-2">
              {code.map((c, i) => {
                const done = i < progress;
                const active = i === progress;
                const isPreSolved = i < preSolved;
                const plain = sequence[i];
                return (
                  <div
                    key={i}
                    className={[
                      'w-14 flex flex-col items-center border',
                      done
                        ? 'border-primary bg-[#0a1a0f]'
                        : active
                          ? shake
                            ? 'border-danger bg-danger/15'
                            : 'border-accent'
                          : 'border-border',
                    ].join(' ')}
                  >
                    <div className="text-2xl sm:text-lg text-accent h-9 sm:h-8 flex items-center">
                      {c}
                    </div>
                    <div
                      className={[
                        'text-3xl sm:text-2xl h-12 sm:h-10 flex items-center border-t w-full justify-center',
                        done
                          ? 'border-primary/40 text-primary'
                          : isPreSolved
                            ? 'border-border text-primary/50'
                            : 'border-border text-muted',
                      ].join(' ')}
                    >
                      {done ? plain : isPreSolved ? plain : '?'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Time bar */}
          <div className="w-full max-w-[420px] h-1 bg-background border border-border overflow-hidden">
            <div
              className={
                timeLeft < 3000 ? 'h-full bg-danger' : 'h-full bg-accent'
              }
              style={{
                width: `${(timeLeft / layerTimeMs) * 100}%`,
                transition: 'width 80ms linear',
              }}
            />
          </div>

          {/* Symbol pool — cells fill the grid columns so they stay finger-
              sized on desktop and shrink to fit a portrait phone. */}
          <div className="grid grid-cols-5 gap-2 w-full max-w-[460px]">
            {pool.map((sym, i) => (
              <button
                key={`${sym}-${i}`}
                type="button"
                onClick={() => handlePick(sym)}
                className="tap relative aspect-square w-full min-w-0 border border-border bg-background text-3xl sm:text-2xl text-primary hover:border-accent hover:text-accent active:border-accent active:text-accent transition-colors"
              >
                <span className="hidden sm:block absolute top-1 left-1.5 text-[9px] leading-none text-muted/70 tabular-nums">
                  {i === 9 ? 0 : i + 1}
                </span>
                {sym}
              </button>
            ))}
          </div>
        </div>
      )}
    </HackOverlay>
  );
}
