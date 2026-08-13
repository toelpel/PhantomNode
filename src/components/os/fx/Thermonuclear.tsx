import { useEffect, useMemo, useState } from 'react';
import { useNetworkStore } from '../../../store/networkStore';
import { SoundEngine } from '../../../engine/SoundEngine';

/**
 * `nuke` — the machine plays it against itself.
 *
 * Trajectories are drawn between the player's *own* known hosts, using their
 * real map positions, because the whole point of the film is that the map on
 * the wall is somebody's actual country. Every simulation resolves to a draw,
 * and the count is visible, so the player watches the machine arrive at the
 * thing they already knew.
 *
 * Self-contained: it reads server positions and draws its own SVG rather than
 * reaching into the NetMap window, which may not even be open.
 */

interface Arc {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  delay: number;
}

export function Thermonuclear({ durationMs }: { durationMs: number }) {
  const [round, setRound] = useState(0);
  const [done, setDone] = useState(false);

  const nodes = useMemo(() => {
    const net = useNetworkStore.getState();
    const known = net.servers.filter((s) => net.discoveredServerIds.includes(s.id));
    const pool = known.length >= 4 ? known : net.servers.slice(0, 12);
    // Project world coordinates into a 0..100 box. Player-arranged positions
    // win, exactly as they do on the map.
    const pts = pool.map((s) => {
      const l = net.layout[s.id];
      return { id: s.id, name: s.name, x: l?.x ?? s.x, y: l?.y ?? s.y };
    });
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    // Projected into a 16:9 box rather than a square one. With a square
    // viewBox, `slice` cropped most of the map off the screen and `none`
    // stretched the coordinate space until markers became slabs and arcs
    // bowed. Matching the viewport's own ratio makes both problems vanish:
    // circles stay circles and the whole map fits.
    return pts.map((p) => ({
      ...p,
      px: 14 + ((p.x - minX) / spanX) * 132,
      py: 14 + ((p.y - minY) / spanY) * 62,
    }));
  }, []);

  const arcs = useMemo<Arc[]>(() => {
    if (nodes.length < 2) return [];
    // Every ordered pair, so a small known map still fills with traffic. The
    // first version indexed with two strides into the same array and, on a
    // five-node map, produced three arcs and a lot of self-pairs.
    const pairs: Array<[number, number]> = [];
    for (let a = 0; a < nodes.length; a++) {
      for (let b = 0; b < nodes.length; b++) {
        if (a !== b) pairs.push([a, b]);
      }
    }
    const take = Math.min(pairs.length, 34);
    return pairs.slice(0, take).map(([ai, bi], i) => ({
      id: i,
      from: { x: nodes[ai]!.px, y: nodes[ai]!.py },
      to: { x: nodes[bi]!.px, y: nodes[bi]!.py },
      delay: (i / take) * durationMs * 0.62,
    }));
  }, [nodes, durationMs]);

  useEffect(() => {
    // Rounds tick over faster and faster, the way the film's does once the
    // machine stops taking it seriously.
    const marks = [0.1, 0.22, 0.32, 0.4, 0.47, 0.53, 0.58, 0.63, 0.67, 0.71, 0.74, 0.77];
    const timers = marks.map((m, i) =>
      window.setTimeout(() => {
        setRound(i + 1);
        SoundEngine.uiClick();
      }, durationMs * m),
    );
    timers.push(
      window.setTimeout(() => {
        setDone(true);
        SoundEngine.traceWarning();
      }, durationMs * 0.82),
    );
    return () => timers.forEach(clearTimeout);
  }, [durationMs]);

  return (
    <div
      className="fixed inset-0 z-[26000] pointer-events-none font-mono"
      aria-hidden
      style={{ background: 'rgba(6, 3, 4, 0.86)', animation: 'fade-in 0.3s ease forwards' }}
    >
      {/* A 16:9 coordinate space, matching the viewport. `none` stretched it
          and turned every 2×2 marker into a 38×21 slab; a square box with
          `slice` then cropped most of the map off the screen. Matching the
          ratio fixes both — circles stay circles and the whole map fits. */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid meet"
      >
        {arcs.map((a) => {
          // A ballistic arc bows away from the straight line, so overlapping
          // pairs stay legible instead of stacking into one stroke.
          const mx = (a.from.x + a.to.x) / 2;
          const my = (a.from.y + a.to.y) / 2 - Math.abs(a.to.x - a.from.x) * 0.3 - 3;
          const d = `M ${a.from.x} ${a.from.y} Q ${mx} ${my} ${a.to.x} ${a.to.y}`;
          return (
            <path
              key={a.id}
              d={d}
              fill="none"
              stroke="rgb(var(--color-danger))"
              strokeWidth={0.55}
              vectorEffect="non-scaling-stroke"
              style={{
                strokeDasharray: 220,
                ['--arc-len' as string]: '220',
                animation: `fx-arc-draw 900ms linear ${a.delay}ms forwards`,
                strokeDashoffset: 220,
                opacity: 0.95,
                filter: 'drop-shadow(0 0 3px rgb(var(--color-danger) / 0.8))',
              }}
            />
          );
        })}
        {/* Impact bloom. Arcs alone read as a wiring diagram; what makes this
            a bombardment is that the ends of them go off. */}
        {arcs.map((a) => (
          <circle
            key={`hit-${a.id}`}
            cx={a.to.x}
            cy={a.to.y}
            r={0}
            fill="none"
            stroke="rgb(var(--color-danger))"
            strokeWidth={0.8}
            vectorEffect="non-scaling-stroke"
            opacity={0}
          >
            <animate
              attributeName="r"
              values="0.5;7"
              dur="700ms"
              begin={`${a.delay + 900}ms`}
              repeatCount="1"
              fill="freeze"
            />
            <animate
              attributeName="opacity"
              values="1;0"
              dur="700ms"
              begin={`${a.delay + 900}ms`}
              repeatCount="1"
              fill="freeze"
            />
          </circle>
        ))}
        {nodes.map((n) => (
          <g key={n.id}>
            {/* A silo, not a slab: a hairline ring plus a small centre, sized
                in the square coordinate space and stroked without scaling. */}
            <circle
              cx={n.px}
              cy={n.py}
              r={1.5}
              fill="none"
              stroke="rgb(var(--color-trace-warm))"
              strokeWidth={1.4}
              vectorEffect="non-scaling-stroke"
            >
              <animate
                attributeName="opacity"
                values="1;0.35;1"
                dur="1.4s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx={n.px} cy={n.py} r={0.55} fill="rgb(var(--color-trace-warm))" />
            {/* Labels flip to the inside for nodes in the right third, so a
                silo near the edge does not have its name run off the tube. */}
            <text
              x={n.px + (n.px > 112 ? -2 : 2)}
              y={n.py + 0.6}
              textAnchor={n.px > 112 ? 'end' : 'start'}
              fill="rgb(var(--color-trace-warm))"
              fontSize={2.1}
              opacity={0.95}
              className="font-mono"
            >
              {n.name.toUpperCase().slice(0, 14)}
            </text>
          </g>
        ))}
      </svg>

      <div className="absolute top-[8vh] left-1/2 -translate-x-1/2 text-center">
        <div
          className="type-display-l tracking-[0.35em] text-danger mb-2"
          style={{ textShadow: '0 0 18px rgb(var(--color-danger) / 0.55)' }}
        >
          GLOBAL THERMONUCLEAR WAR
        </div>
        <div className="text-[11px] text-trace-warm tracking-[0.3em]">
          SIMULATION {String(round).padStart(3, '0')} / 012 · WINNER: NONE
        </div>
      </div>

      {done && (
        <div className="absolute inset-x-0 bottom-[16vh] text-center fade-in">
          <div className="type-display-l text-primary tracking-[0.3em]">
            A STRANGE GAME.
          </div>
          <div className="text-[11px] text-muted tracking-widest mt-2">
            THE ONLY WINNING MOVE IS NOT TO PLAY.
          </div>
          <div className="text-[10px] text-muted/60 tracking-widest mt-4">
            HOW ABOUT A NICE GAME OF CHESS?
          </div>
        </div>
      )}
    </div>
  );
}
