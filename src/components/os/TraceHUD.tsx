import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { TraceReadout, type TraceFidelity } from '../../engine/TraceReadout';
import {
  HUD_COLLAPSED_HEIGHT,
  HUD_HEIGHT,
  HUD_WIDTH,
  hudDefaultPos,
  readZoom,
} from './layout';

const POS_KEY = 'phantomnode_tracehud_pos_v2';

const getZoom = readZoom;
const defaultPos = () => hudDefaultPos();

function loadPos(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p?.x === 'number' && typeof p?.y === 'number') return p;
  } catch {
    /* ignore */
  }
  return null;
}

function savePos(p: { x: number; y: number }) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function TraceHUD() {
  const session = useNetworkStore((s) => s.session);
  const trace = useNetworkStore((s) => s.trace);
  const route = useNetworkStore((s) =>
    s.session ? s.session.bounceRoute : s.selectedRoute,
  );
  // The real persisted law-enforcement heat. This used to be a fake derived
  // from the tick counter (`tick / 200`), which meant the HUD and the taskbar
  // showed two different HEAT numbers side by side from tick 200 onward.
  const heat = usePlayerStore((s) => s.heat);

  const [pos, setPos] = useState<{ x: number; y: number }>(
    () => loadPos() ?? defaultPos(),
  );
  const posRef = useRef(pos);
  // Layout effect rather than a render-phase write, so the drag handlers never
  // read a position from a render that was discarded. See Window.tsx.
  useLayoutEffect(() => {
    posRef.current = pos;
  });

  // Re-clamp on viewport resize so the HUD never strands offscreen.
  useEffect(() => {
    const onResize = () => {
      const z = getZoom();
      const vw = window.innerWidth / z;
      const vh = window.innerHeight / z;
      const cx = Math.min(Math.max(0, posRef.current.x), vw - 40);
      const cy = Math.min(Math.max(0, posRef.current.y), vh - 28);
      if (cx !== posRef.current.x || cy !== posRef.current.y) {
        const next = { x: cx, y: cy };
        setPos(next);
        savePos(next);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const dragState = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    zoom: number;
    pointerId: number;
    moved: boolean;
  } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragState.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: posRef.current.x,
        startY: posRef.current.y,
        zoom: getZoom(),
        pointerId: e.pointerId,
        moved: false,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      const dx = (e.clientX - s.startClientX) / s.zoom;
      const dy = (e.clientY - s.startClientY) / s.zoom;
      if (!s.moved && Math.abs(dx) + Math.abs(dy) > 2) s.moved = true;
      const vw = window.innerWidth / s.zoom;
      const vh = window.innerHeight / s.zoom;
      const nx = Math.max(
        -(HUD_WIDTH - 80),
        Math.min(vw - 40, s.startX + dx),
      );
      const ny = Math.max(0, Math.min(vh - 28, s.startY + dy));
      if (nx !== posRef.current.x || ny !== posRef.current.y) {
        setPos({ x: nx, y: ny });
      }
    },
    [],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      if (s.moved) savePos(posRef.current);
      dragState.current = null;
    },
    [],
  );

  const onDoubleClick = useCallback(() => {
    const next = defaultPos();
    setPos(next);
    savePos(next);
  }, []);

  const target = session ? getServerById(session.targetServerId) : null;
  const targetIp = target?.ip ?? null;

  const active = session?.connected ? session.traceProgress : 0;
  const passive = trace.active ? trace.progress : 0;
  // Instrument fidelity — without a Trace-Tracker the meters read in coarse
  // bands rather than digits. The two Trace-Tracker SKUs used to be a dead
  // purchase: the shop sold "trace ETA" and nothing in the app read the
  // category. See `engine/TraceReadout`.
  const fidelity = usePlayerStore((s) => s.traceFidelity());
  const readable = TraceReadout.showsPercent(fidelity);
  const danger = readable
    ? active >= 70 || passive >= 40
    : TraceReadout.band(active).danger || TraceReadout.band(passive).index >= 1;

  // Idle = nothing to report. The instrument used to occupy its full 94px with
  // five zeroes (`--.--.--.--`, `00%`, `00%`, `0/8`, `00`) at the most valuable
  // point on the screen. Collapsed, it is a single rail; arming a route or
  // connecting unfolds it, which also gives the connection a moment of theatre.
  const armed = route.length > 0;
  const live = !!session?.connected || trace.active;
  const expanded = live || armed;
  const accent = danger ? 'rgb(var(--color-danger))' : live ? 'rgb(var(--color-primary))' : 'rgb(var(--color-border))';

  return (
    <div
      onDoubleClick={onDoubleClick}
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        // Pinned to the SAME constants the cockpit reserves space against, so
        // the reservation cannot drift out of sync with what is drawn. Add a
        // row to the instrument and it overflows this box visibly and locally,
        // instead of silently growing over the contracts window (which is how
        // the pre-5.12 overlap went unnoticed). No `overflow: hidden` — the
        // spill is the signal.
        width: HUD_WIDTH,
        height: expanded ? HUD_HEIGHT : HUD_COLLAPSED_HEIGHT,
        zIndex: 9998,
        touchAction: 'none',
        // The HUD is an instrument, not a click target. Leaving it
        // `pointer-events: auto` across its whole 208×94 footprint made it eat
        // clicks on whatever sat beneath — measurably including the close
        // button of any maximised window. Only the drag rail takes input.
        pointerEvents: 'none',
        transition: 'height 180ms ease-out',
      }}
      data-hud="trace"
      className="select-none phosphor"
    >
      {/* The screen-edge TraceFrame carries the *feeling*; this instrument
          carries the *number*. Hairline meters under each readout give the
          eye a shape to track without competing with the frame.

          `bg-surface` is deliberately OPAQUE: at 92% the contracts window
          behind it bled straight through the readout — the same
          transparency-instead-of-dimming mistake that made unfocused windows
          look broken in 5.12. A backdrop-blur cannot save a HUD that has to be
          read at a glance. */}
      <div
        className="border bg-surface elev-pop h-full flex flex-col"
        style={{ borderColor: accent }}
      >
        {/* Instrument header — a labelled rail, and the only part that takes
            pointer input (drag to move, double-click to reset). */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          title="Drag to move · double-click to reset"
          className="flex items-center justify-between px-2 h-[18px] shrink-0"
          style={{
            background: danger
              ? 'rgb(var(--color-danger) / 0.16)'
              : live
                ? 'rgb(var(--color-primary) / 0.12)'
                : 'rgb(var(--color-border) / 0.55)',
            borderBottom: expanded ? `1px solid ${accent}` : undefined,
            pointerEvents: 'auto',
            cursor: 'move',
          }}
        >
          <span
            className={
              danger
                ? 'type-micro text-danger glow-text-red glitch tracking-[0.34em] font-bold'
                : live
                  ? 'type-micro text-primary tracking-[0.34em] font-bold'
                  : 'type-micro text-muted tracking-[0.34em] font-bold'
            }
          >
            TRACE
          </span>
          <span className="type-micro text-muted tracking-wider tabular-nums">
            {targetIp ?? (armed ? `${route.length} HOP ARMED` : 'IDLE')}
          </span>
        </div>

        {expanded && (
          <>
            <div className="px-2 pt-1.5 pb-1 flex flex-col gap-1">
              <Meter
                label="ACTV"
                value={active}
                fidelity={fidelity}
                danger={
                  readable ? active >= 70 : TraceReadout.band(active).danger
                }
              />
              <Meter
                label="PASV"
                value={passive}
                fidelity={fidelity}
                danger={
                  readable
                    ? passive >= 40
                    : TraceReadout.band(passive).index >= 1
                }
              />
            </div>

            <div className="mt-auto flex items-center justify-between px-2 pb-1.5 type-micro tracking-wider tabular-nums">
              <span className="text-muted">
                HOPS <span className="text-text">{route.length}</span>
                <span className="text-border-hot">/8</span>
              </span>
              <span
                className={
                  heat >= 67
                    ? 'text-danger'
                    : heat >= 34
                      ? 'text-trace-warm'
                      : 'text-muted'
                }
              >
                HEAT {Math.round(heat).toString().padStart(2, '0')}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A labelled readout with a 2px fill rail underneath. The rail is what makes
 * a 3% change legible at a glance — the digits alone read as static noise.
 */
function Meter({
  label,
  value,
  fidelity,
  danger = false,
}: {
  label: string;
  value: number;
  fidelity: TraceFidelity;
  danger?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const tint = danger ? 'rgb(var(--color-danger))' : pct >= 40 ? 'rgb(var(--color-trace-warm))' : 'rgb(var(--color-accent))';
  // The needle is quantised to the band without an instrument, so it can't hand
  // back the precision the digits are withholding.
  const shown = TraceReadout.displayFraction(pct, fidelity) * 100;
  const readable = TraceReadout.showsPercent(fidelity);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="type-micro text-muted tracking-[0.18em]">{label}</span>
        <span
          className={readable ? 'type-data tabular-nums' : 'type-micro tracking-[0.14em]'}
          style={{ color: pct === 0 ? '#4a5568' : tint }}
          title={
            readable
              ? undefined
              : 'No Trace-Tracker installed — coarse reading only'
          }
        >
          {readable
            ? `${Math.round(pct).toString().padStart(2, '0')}%`
            : TraceReadout.band(pct).label}
        </span>
      </div>
      <div className="h-[2px] mt-[2px] bg-border/70">
        <div
          className="h-full"
          style={{
            width: `${shown}%`,
            background: tint,
            boxShadow: pct > 0 ? `0 0 5px ${tint}` : undefined,
            transition: 'width 300ms linear',
          }}
        />
      </div>
    </div>
  );
}
