import { useEffect, useMemo, useRef } from 'react';
import { useNetworkStore } from '../../../store/networkStore';
import { usePlayerStore } from '../../../store/playerStore';

/**
 * The rain.
 *
 * Two things make it this game's version rather than a screensaver. First, the
 * glyphs are not noise: as a column falls, characters resolve for a moment into
 * real values out of the live run — your gateway address, hosts you have
 * discovered, the box you hit last — before dissolving back. The machine is
 * hallucinating its own memory.
 *
 * Second, as the rain thins one column stays lit and spells the last line of
 * the joke. The lead that goes with it was already banked at trigger time (see
 * `eggStore`), so interrupting this has never cost the player anything.
 *
 * Canvas rather than DOM: sixty columns at thirty frames is four thousand node
 * mutations a second, and the shell has windows open underneath.
 */

const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:.=*+-<>¦｜╌';
const RABBIT = 'follow_the_white_rabbit';

interface Column {
  x: number;
  head: number;
  speed: number;
  len: number;
  /** A real string from the run, revealed a character at a time as it falls. */
  memory: string | null;
  memoryAt: number;
}

export function DigitalRain({ durationMs }: { durationMs: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Snapshot the run once, on mount. The rain is a memory, and a memory that
  // updates while you are looking at it is a live feed.
  const memories = useMemo(() => {
    const net = useNetworkStore.getState();
    const p = usePlayerStore.getState();
    const known = net.servers.filter((s) => net.discoveredServerIds.includes(s.id));
    const out = [
      '10.0.0.1',
      'gw-0001',
      ...known.slice(0, 14).map((s) => s.ip),
      ...known.slice(0, 6).map((s) => s.name.toLowerCase().replace(/\s+/g, '-')),
      `rating:${p.rating}`,
      `hacks:${p.totalHacks}`,
    ];
    return out.filter(Boolean);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cell = 17;
    let cols: Column[] = [];
    let rows = 0;

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rows = Math.ceil(window.innerHeight / cell);
      const count = Math.ceil(window.innerWidth / cell);
      cols = Array.from({ length: count }, (_, i) => ({
        x: i,
        head: -Math.floor(Math.random() * rows * 1.6),
        speed: 0.42 + Math.random() * 0.9,
        len: 8 + Math.floor(Math.random() * 22),
        memory: Math.random() < 0.22 && memories.length > 0
          ? memories[Math.floor(Math.random() * memories.length)]!
          : null,
        memoryAt: 0,
      }));
    };
    resize();
    window.addEventListener('resize', resize);

    // The column that keeps the last line of the joke. Centre-ish, so it is the
    // one the eye is already on when the rest starts thinning out.
    const rabbitCol = Math.floor(cols.length / 2) - Math.floor(RABBIT.length / 12);

    const start = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const t = (now - start) / durationMs;
      // Fade the whole field in and back out so it never *cuts* — a hard start
      // reads as a bug, and the settle is where the rabbit lives.
      const fieldAlpha = t < 0.08 ? t / 0.08 : t > 0.78 ? Math.max(0, (1 - t) / 0.22) : 1;

      ctx.fillStyle = 'rgba(3, 6, 4, 0.16)';
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.font = `${cell - 2}px "JetBrains Mono", monospace`;
      ctx.textBaseline = 'top';

      for (const col of cols) {
        col.head += col.speed;
        if (col.head - col.len > rows) {
          col.head = -Math.floor(Math.random() * 30);
          col.len = 8 + Math.floor(Math.random() * 22);
          col.memory =
            Math.random() < 0.22 && memories.length > 0
              ? memories[Math.floor(Math.random() * memories.length)]!
              : null;
          col.memoryAt = Math.floor(Math.random() * Math.max(1, col.len - 4));
        }

        const headRow = Math.floor(col.head);
        for (let d = 0; d < col.len; d++) {
          const row = headRow - d;
          if (row < 0 || row > rows) continue;

          // A memory occupies a short run of the tail, and is legible while it
          // passes. Everything above and below it stays noise.
          const inMemory =
            col.memory !== null && d >= col.memoryAt && d < col.memoryAt + col.memory.length;
          const ch = inMemory
            ? col.memory![d - col.memoryAt]!
            : GLYPHS[(row * 31 + col.x * 17 + Math.floor(now / 90)) % GLYPHS.length]!;

          const fade = 1 - d / col.len;
          if (d === 0) {
            ctx.fillStyle = `rgba(214, 255, 232, ${0.95 * fieldAlpha})`;
          } else if (inMemory) {
            ctx.fillStyle = `rgba(0, 200, 255, ${(0.35 + fade * 0.6) * fieldAlpha})`;
          } else {
            ctx.fillStyle = `rgba(51, 255, 153, ${fade * 0.82 * fieldAlpha})`;
          }
          ctx.fillText(ch, col.x * cell, row * cell);
        }
      }

      // The rabbit resolves in the last third, once the field is thinning.
      if (t > 0.62) {
        const reveal = Math.min(1, (t - 0.62) / 0.16);
        const shown = RABBIT.slice(0, Math.ceil(RABBIT.length * reveal));
        const baseRow = Math.floor(rows / 2);
        ctx.font = `700 ${cell - 1}px "JetBrains Mono", monospace`;
        for (let i = 0; i < shown.length; i++) {
          ctx.fillStyle = `rgba(51, 255, 153, ${0.5 + 0.5 * fieldAlpha})`;
          ctx.fillText(shown[i]!, (rabbitCol + i) * cell, baseRow * cell);
        }
      }

      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [durationMs, memories]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[27000] pointer-events-none"
      aria-hidden
      style={{ background: 'rgba(3, 6, 4, 0.86)' }}
    />
  );
}
