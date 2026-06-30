import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { disabledToolId } from '../../engine/Nemesis';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';

const FULL_POOL = ['▲', '◇', '■', '●', '◐', '✦', '◆', '⬢', '◉', '⬡'];
const SEQUENCE_LENGTH = 4;
const MIN_POOL = SEQUENCE_LENGTH + 2; // at least 2 decoys at v5
const LAYER_TIME_MS = 13000;
const WRONG_TRACE_BUMP = 3;
const TIMEOUT_TRACE_BUMP = 5;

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
 * Cipher-style ProxyBreaker.
 *
 * Each proxy layer presents a 4-symbol target sequence. The player must
 * click the matching symbols in order from a candidate pool. Software
 * version shrinks the pool (8 → 6 → 4) and extends the per-layer time.
 * Wrong click reshuffles the pool and bumps the trace. Time-out also bumps
 * trace and resets that layer.
 */
export function ProxyBreaker() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const setPhaseProgress = useNetworkStore((s) => s.setPhaseProgress);
  const proxySoftware = usePlayerStore((s) => {
    const ordered = [...s.software]
      .filter((x) => x.category === 'proxy_bypass')
      .sort((a, b) => b.version - a.version);
    const sabotaged = disabledToolId();
    return ordered.find((x) => x.id !== sabotaged) ?? ordered[0];
  });

  const target = session ? getServerById(session.targetServerId) : null;
  const layerCount = target?.proxies ?? 0;
  const version = proxySoftware?.version ?? 1;

  // Floor: keep at least 2 decoys at max version so the game stays a game.
  const poolSize = useMemo(
    () => Math.max(MIN_POOL, 10 - version),
    [version],
  );
  // Better tool = *less* time, not more — better stays tense, not lazy.
  const layerTimeMs = useMemo(
    () => Math.max(5500, LAYER_TIME_MS - version * 900),
    [version],
  );

  const [currentLayer, setCurrentLayer] = useState(0);
  const [sequence, setSequence] = useState<string[]>([]);
  const [pool, setPool] = useState<string[]>([]);
  const [progress, setProgress] = useState(0); // 0..SEQUENCE_LENGTH
  const [timeLeft, setTimeLeft] = useState(layerTimeMs);
  const [shake, setShake] = useState(false);
  const [autopilot, setAutopilot] = useState(false);
  /** Used to award mastery only on hand-played, perfect completion. */
  const errorsRef = useRef(0);

  const allDone = layerCount === 0 || currentLayer >= layerCount;

  const mastery = usePlayerStore((s) => s.mastery.proxy_bypass);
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
    const seq = pickN(poolSyms, SEQUENCE_LENGTH);
    // Shuffle pool for display
    const display = [...poolSyms].sort(() => Math.random() - 0.5);
    setSequence(seq);
    setPool(display);
    setProgress(0);
    setTimeLeft(layerTimeMs);
  }, [layerTimeMs, poolSize]);

  // Build new layer on mount or layer change.
  useEffect(() => {
    if (!allDone) buildLayer();
  }, [currentLayer, allDone, buildLayer]);

  // Layer timeout countdown.
  useEffect(() => {
    if (allDone) return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        const next = t - 100;
        if (next <= 0) {
          SoundEngine.uiClick();
          const s = useNetworkStore.getState().session;
          if (s) {
            useNetworkStore.setState({
              session: {
                ...s,
                traceProgress: Math.min(100, s.traceProgress + TIMEOUT_TRACE_BUMP),
              },
            });
          }
          buildLayer();
          return layerTimeMs;
        }
        return next;
      });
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
        setProgress((p) => {
          const next = p + 1;
          if (next >= SEQUENCE_LENGTH) {
            SoundEngine.proxyCrunch();
            // Layer cleared.
            setTimeout(() => {
              setCurrentLayer((c) => c + 1);
            }, 220);
          }
          return next;
        });
      } else {
        SoundEngine.uiClick();
        setShake(true);
        errorsRef.current += 1;
        setTimeout(() => setShake(false), 250);
        const s = useNetworkStore.getState().session;
        if (s) {
          useNetworkStore.setState({
            session: {
              ...s,
              traceProgress: Math.min(100, s.traceProgress + WRONG_TRACE_BUMP),
            },
          });
        }
        // Reshuffle pool but keep sequence/progress.
        setPool((p) => [...p].sort(() => Math.random() - 0.5));
      }
    },
    [progress, sequence],
  );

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
      const t = setTimeout(() => setPhase('password'), 400);
      return () => clearTimeout(t);
    }
  }, [allDone, autopilot, layerCount, setPhase, target]);

  if (!target) return null;

  return (
    <HackOverlay
      title="PROXY BYPASS CIPHER"
      subtitle={
        <>
          target <span className="text-primary">{target.name}</span> ·{' '}
          {layerCount}-layer proxy · cipher pool <span className="text-accent">{poolSize}</span> · tool:{' '}
          <span className="text-accent">
            {proxySoftware?.name ?? 'NONE — install Proxy-Bypass'}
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
            wrong = +{WRONG_TRACE_BUMP}% trace · timeout = +{TIMEOUT_TRACE_BUMP}%
          </span>
          <span className={timeLeft < 3000 ? 'text-danger' : 'text-muted'}>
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

          {/* Sequence display */}
          <div className="flex items-center gap-2">
            {sequence.map((sym, i) => {
              const done = i < progress;
              const active = i === progress;
              return (
                <div
                  key={i}
                  className={[
                    'w-14 h-14 border flex items-center justify-center text-2xl',
                    done
                      ? 'border-primary text-primary bg-[#0a1a0f]'
                      : active
                        ? 'border-accent text-accent'
                        : 'border-border text-muted',
                  ].join(' ')}
                >
                  {done ? sym : active ? sym : '?'}
                </div>
              );
            })}
          </div>

          {/* Time bar */}
          <div className="w-[420px] h-1 bg-background border border-border overflow-hidden">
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

          {/* Symbol pool */}
          <div className="grid grid-cols-5 gap-2 max-w-[460px]">
            {pool.map((sym, i) => (
              <button
                key={`${sym}-${i}`}
                type="button"
                onClick={() => handlePick(sym)}
                className="w-16 h-16 border border-border bg-background text-2xl text-primary hover:border-accent hover:text-accent transition-colors"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      )}
    </HackOverlay>
  );
}
