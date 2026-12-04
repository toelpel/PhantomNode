import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { MasteryEngine } from '../../engine/MasteryEngine';
import { getServerById } from '../../data/servers';
import { HackOverlay } from './HackOverlay';
import { AutopilotButton } from './AutopilotButton';

/**
 * Cash-laundering minigame. Triggered when a bank_transfer mission reaches
 * the access phase (in place of AccessTerminal).
 *
 * Visual: 5 mule accounts in a ring + source + sink. Player must move funds
 * from SOURCE → 3 distinct mules → SINK, in order, without re-using any
 * mule. Random "audit flag" pulses on mules; clicking the flagged one
 * during the pulse defuses (no penalty). Touching a flagged mule without
 * defusing first adds +12% trace.
 *
 * Time pressure: 22s base, scales with target.passwordStrength.
 */

const MULE_COUNT = 6;
const REQUIRED_HOPS = 3;
const BASE_TIME_MS = 28000;
const TELEGRAPH_MS = 350;
const TIMEOUT_TRACE_BUMP = 8;
const AUDIT_DURATION_MS = 900;

interface Mule {
  id: number;
  // 0..1 polar position around the source-sink axis
  angle: number;
  /** Telegraph (yellow) phase before the audit goes hot. */
  telegraph: { until: number } | null;
  audit: { active: boolean; until: number } | null;
}

export function BankWash({
  onResolved,
}: {
  onResolved: (success: boolean) => void;
}) {
  const session = useNetworkStore((s) => s.session);
  // Difficulty scales with the target's password strength — easier targets
  // give you breathing room, finale banks give you 13s.
  const target = session ? getServerById(session.targetServerId) : null;
  const totalMs = useMemo(() => {
    const strength = target?.passwordStrength ?? 3;
    return Math.max(13000, BASE_TIME_MS - (strength - 1) * 2500);
  }, [target]);
  const pathRef = useRef<number[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [mules, setMules] = useState<Mule[]>(() =>
    Array.from({ length: MULE_COUNT }, (_, i) => ({
      id: i,
      angle: i / MULE_COUNT,
      telegraph: null,
      audit: null,
    })),
  );
  const [timeLeft, setTimeLeft] = useState(totalMs);
  const timeLeftRef = useRef(totalMs);
  const [defusedAt, setDefusedAt] = useState<number | null>(null);
  const [resolved, setResolved] = useState(false);
  const mulesRef = useRef(mules);
  // Layout effect rather than a render-phase write — the timer callbacks read
  // this and must not see a render that never committed.
  useLayoutEffect(() => {
    mulesRef.current = mules;
  });
  // Mastery tracking. A "perfect" wash = no audit touches + no wrong sinks.
  const errorsRef = useRef(0);

  // Autopilot eligibility — wash mastery gates skipping the minigame.
  const mastery = usePlayerStore((s) => s.mastery.bank_wash);
  const bankTool = usePlayerStore((s) => s.usableSoftware('bank_tool')[0]);
  const eligibility = useMemo(
    () =>
      MasteryEngine.canAutopilot({
        category: 'bank_wash',
        mastery,
        targetSecurity: target?.securityLevel ?? 1,
        softwareVersion: bankTool?.version ?? 1,
      }),
    [mastery, target?.securityLevel, bankTool?.version],
  );
  const autopilotRef = useRef(false);
  const engageAutopilot = useCallback(() => {
    autopilotRef.current = true;
    SoundEngine.autopilotEngage();
    setResolved(true);
    setTimeout(() => onResolved(true), 300);
  }, [onResolved]);

  // Audit pulses fire ~every 1.6s, with a 350ms yellow telegraph before the
  // red goes hot. We skip pulses targeting a mule already in the player's
  // path or one currently telegraphing — no surprise audits on already-
  // committed hops or double-stacked audits.
  useEffect(() => {
    if (resolved) return;
    const id = window.setInterval(() => {
      setMules((prev) => {
        const candidates = prev.filter(
          (m) =>
            !pathRef.current.includes(m.id) &&
            !m.telegraph &&
            !m.audit?.active,
        );
        if (candidates.length === 0) return prev;
        const pick =
          candidates[Math.floor(Math.random() * candidates.length)]!;
        return prev.map((m) =>
          m.id === pick.id
            ? { ...m, telegraph: { until: Date.now() + TELEGRAPH_MS } }
            : m,
        );
      });
    }, 1600);
    return () => window.clearInterval(id);
  }, [resolved]);

  // Telegraph → audit promotion. Audit clear on expiry.
  useEffect(() => {
    if (resolved) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setMules((prev) =>
        prev.map((m) => {
          if (m.telegraph && m.telegraph.until <= now) {
            SoundEngine.auditPulse();
            return {
              ...m,
              telegraph: null,
              audit: { active: true, until: now + AUDIT_DURATION_MS },
            };
          }
          if (m.audit && m.audit.until <= now) {
            return { ...m, audit: null };
          }
          return m;
        }),
      );
    }, 80);
    return () => window.clearInterval(id);
  }, [resolved]);

  // Time pressure.
  useEffect(() => {
    if (resolved) return;
    const id = window.setInterval(() => {
      // Side effects run here, in the interval callback — never inside a
      // `setTimeLeft` updater, which executes during render (and twice under
      // StrictMode: two toasts, two trace bumps, two `onResolved` calls).
      const next = timeLeftRef.current - 100;
      if (next <= 0) {
        timeLeftRef.current = 0;
        setTimeLeft(0);
        setResolved(true);
        SoundEngine.uiClick();
        useUIStore.getState().pushToast({
          kind: 'warning',
          title: 'TIME OUT',
          body: 'audit window closed before laundering finished',
          ttl: 3500,
        });
        useNetworkStore.getState().bumpTrace(TIMEOUT_TRACE_BUMP);
        setTimeout(() => onResolved(false), 200);
        return;
      }
      timeLeftRef.current = next;
      setTimeLeft(next);
    }, 100);
    return () => window.clearInterval(id);
  }, [resolved, onResolved]);

  const bumpTrace = useCallback((amount: number) => {
    useNetworkStore.getState().bumpTrace(amount);
  }, []);

  const handleMule = useCallback(
    (id: number) => {
      if (resolved || path.includes(id)) return;
      const mule = mulesRef.current[id];
      if (!mule) return;
      const isAuditing = mule.audit?.active;
      if (isAuditing) {
        // Defused — no penalty, mule consumed but doesn't count as a hop.
        SoundEngine.proxyBypassed();
        setMules((prev) =>
          prev.map((m) => (m.id === id ? { ...m, audit: null } : m)),
        );
        setDefusedAt(id);
        setTimeout(() => setDefusedAt(null), 400);
        return;
      }
      SoundEngine.passwordChar();
      const next = [...path, id];
      setPath(next);
      pathRef.current = next;
      if (next.length >= REQUIRED_HOPS) {
        setResolved(true);
        SoundEngine.missionComplete();
        // Award mastery if hand-played + flawless (no audit touches, no
        // wrong sink clicks). Autopilot completions never earn mastery.
        if (target && !autopilotRef.current) {
          usePlayerStore
            .getState()
            .gainMastery(
              'bank_wash',
              target.securityLevel,
              errorsRef.current === 0,
            );
        }
        setTimeout(() => onResolved(true), 300);
      }
    },
    [path, resolved, onResolved, target],
  );

  const handleSinkClick = useCallback(() => {
    if (resolved) return;
    if (path.length >= REQUIRED_HOPS) {
      setResolved(true);
      SoundEngine.missionComplete();
      if (target && !autopilotRef.current) {
        usePlayerStore
          .getState()
          .gainMastery(
            'bank_wash',
            target.securityLevel,
            errorsRef.current === 0,
          );
      }
      setTimeout(() => onResolved(true), 300);
    } else {
      bumpTrace(8);
      errorsRef.current += 1;
      SoundEngine.uiClick();
    }
  }, [path.length, resolved, bumpTrace, onResolved, target]);

  const handleAccidentTouch = useCallback(
    (auditing: boolean) => {
      if (auditing) {
        bumpTrace(12);
        errorsRef.current += 1;
        SoundEngine.uiClick();
      }
    },
    [bumpTrace],
  );

  const W = 560;
  const H = 320;
  const cx = W / 2;
  const cy = H / 2;
  const radius = 110;

  return (
    <HackOverlay
      title="BANK WASH — LAUNDER FUNDS"
      autopilot={
        <AutopilotButton eligibility={eligibility} onEngage={engageAutopilot} />
      }
      subtitle={
        <>
          route the wire through{' '}
          <span className="text-primary">3 mules</span> before the audit
          window closes · don't touch a flagged mule · ⚠ flagged = audit
          active
        </>
      }
      footer={
        <div className="flex items-center justify-between text-[10px] mt-2 tracking-widest">
          <span className="text-muted">
            hops {path.length}/{REQUIRED_HOPS} · path: {path.join(' → ') || '—'}
          </span>
          <span className={timeLeft < 5000 ? 'text-danger' : 'text-muted'}>
            T-{(timeLeft / 1000).toFixed(1)}s
          </span>
        </div>
      }
    >
      <div className="flex items-center justify-center my-2">
        {/* viewBox lets the fixed 560×320 board scale down to fit a portrait
            phone; SVG maps pointer coords through it so the mule hit-targets
            stay correct at any scale. */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          className="overflow-visible"
          style={{ maxWidth: '100%', height: 'auto' }}
        >
          {/* Path lines: source → already-visited mules → sink */}
          {(() => {
            const points: Array<{ x: number; y: number }> = [
              { x: 50, y: cy },
              ...path.map((id) => {
                const m = mules.find((x) => x.id === id)!;
                const a = m.angle * Math.PI * 2 - Math.PI / 2;
                return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius };
              }),
            ];
            if (path.length >= REQUIRED_HOPS) {
              points.push({ x: W - 50, y: cy });
            }
            return (
              <polyline
                points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="rgb(var(--color-primary))"
                strokeWidth={2}
                strokeDasharray="6 4"
                style={{ animation: 'dash-flow 1s linear infinite' }}
              />
            );
          })()}

          {/* SOURCE */}
          <g>
            <rect
              x={20}
              y={cy - 18}
              width={60}
              height={36}
              fill="#0a1a0f"
              stroke="rgb(var(--color-primary))"
              strokeWidth={2}
            />
            <text
              x={50}
              y={cy + 4}
              fontSize="11"
              fill="rgb(var(--color-primary))"
              textAnchor="middle"
              style={{ fontFamily: 'JetBrains Mono', fontWeight: 700 }}
            >
              SOURCE
            </text>
          </g>

          {/* MULES */}
          {mules.map((m) => {
            const a = m.angle * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(a) * radius;
            const y = cy + Math.sin(a) * radius;
            const visited = path.includes(m.id);
            const auditing = !!m.audit?.active;
            const telegraph = !!m.telegraph;
            const defused = defusedAt === m.id;
            const ringColor = auditing
              ? 'rgb(var(--color-danger))'
              : telegraph
                ? 'rgb(var(--color-warn))'
                : visited
                  ? 'rgb(var(--color-primary))'
                  : '#4a5568';
            return (
              <g key={m.id} style={{ cursor: 'pointer' }}>
                <circle
                  cx={x}
                  cy={y}
                  r={26}
                  fill={
                    visited
                      ? '#0a1a0f'
                      : defused
                        ? '#0a1a1a'
                        : telegraph
                          ? '#1a1408'
                          : '#0f0a0a'
                  }
                  stroke={ringColor}
                  strokeWidth={auditing ? 2.5 : telegraph ? 2 : 1.5}
                  onClick={() => handleMule(m.id)}
                  onMouseDown={() => handleAccidentTouch(auditing && !visited)}
                  style={{
                    filter: auditing
                      ? 'drop-shadow(0 0 8px rgba(255,51,85,0.7))'
                      : telegraph
                        ? 'drop-shadow(0 0 6px rgb(var(--color-warn) / 0.55))'
                        : undefined,
                  }}
                />
                {auditing && (
                  <circle
                    cx={x}
                    cy={y}
                    r={32}
                    fill="none"
                    stroke="rgb(var(--color-danger))"
                    strokeWidth={1}
                    opacity={0.5}
                  >
                    <animate
                      attributeName="r"
                      values="26;38;26"
                      dur="0.9s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
                <text
                  x={x}
                  y={y + 4}
                  fontSize="11"
                  fill={ringColor}
                  textAnchor="middle"
                  style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, pointerEvents: 'none' }}
                >
                  M{m.id + 1}
                </text>
                {(auditing || telegraph) && (
                  <text
                    x={x}
                    y={y - 32}
                    fontSize="9"
                    fill={auditing ? 'rgb(var(--color-danger))' : 'rgb(var(--color-warn))'}
                    textAnchor="middle"
                    style={{ fontFamily: 'JetBrains Mono', pointerEvents: 'none' }}
                  >
                    {auditing ? 'AUDIT' : 'INCOMING…'}
                  </text>
                )}
              </g>
            );
          })}

          {/* SINK */}
          <g style={{ cursor: 'pointer' }}>
            <rect
              x={W - 80}
              y={cy - 18}
              width={60}
              height={36}
              fill={path.length >= REQUIRED_HOPS ? '#0a1a0f' : '#0a0c0f'}
              stroke={path.length >= REQUIRED_HOPS ? 'rgb(var(--color-primary))' : '#4a5568'}
              strokeWidth={path.length >= REQUIRED_HOPS ? 2 : 1.5}
              onClick={handleSinkClick}
            />
            <text
              x={W - 50}
              y={cy + 4}
              fontSize="11"
              fill={path.length >= REQUIRED_HOPS ? 'rgb(var(--color-primary))' : '#a0a8b4'}
              textAnchor="middle"
              style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, pointerEvents: 'none' }}
            >
              SINK
            </text>
          </g>
        </svg>
      </div>

      {/* Time bar */}
      <div className="w-full h-1 bg-background border border-border overflow-hidden mt-2">
        <div
          className={timeLeft < 5000 ? 'h-full bg-danger' : 'h-full bg-accent'}
          style={{
            width: `${(timeLeft / totalMs) * 100}%`,
            transition: 'width 80ms linear',
          }}
        />
      </div>
      <div className="mt-2 text-[10px] text-muted tracking-widest text-center italic">
        click pulsing mule during its 0.9s window to defuse · clicking
        without defusing = +12% trace · time-out = mission fails
      </div>
    </HackOverlay>
  );
}
