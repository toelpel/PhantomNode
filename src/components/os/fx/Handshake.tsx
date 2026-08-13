import { useEffect, useRef } from 'react';
import { MODEM_TIMELINE, SoundEngine } from '../../../engine/SoundEngine';

/**
 * `atdt` — the handshake finally has a picture.
 *
 * The audio has existed since Phase 4.5 and was synchronised to the connecting
 * sequence in 5.5. This cue adds the scope and drives it from the **same**
 * `MODEM_TIMELINE`, so the two cannot drift: the crackle band, the four
 * arpeggio tones and the carrier lock are read from the timeline rather than
 * re-timed here.
 *
 * What you are looking at is not decoration either. The handshake noise is two
 * modems negotiating out loud, and the trace is drawn to match: broadband hash
 * while the line is noisy, discrete tones while they bid, then one clean
 * continuous carrier when they agree.
 */
export function Handshake({ durationMs }: { durationMs: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    SoundEngine.modemHandshake();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 720;
    const H = 200;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const start = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const ms = now - start;
      ctx.clearRect(0, 0, W, H);

      // Graticule.
      ctx.strokeStyle = 'rgba(35, 43, 56, 0.9)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(W, y + 0.5);
        ctx.stroke();
      }

      const mid = H / 2;
      ctx.beginPath();
      ctx.lineWidth = 1.6;

      const inCrackle = ms < MODEM_TIMELINE.crackleMs;
      const locked = ms >= MODEM_TIMELINE.carrierAtMs;
      // Which of the four negotiation tones is sounding right now.
      const toneIdx = Math.floor(
        (ms - MODEM_TIMELINE.arpeggioStartMs) / MODEM_TIMELINE.arpeggioStepMs,
      );

      for (let x = 0; x < W; x++) {
        const t = x / W;
        let y: number;
        if (inCrackle) {
          // Broadband hash — the line before anybody has agreed anything.
          y = mid + (Math.random() - 0.5) * 74;
        } else if (locked) {
          // One clean carrier. This is the sound of the argument being over.
          y = mid + Math.sin(t * 34 + ms / 90) * 40;
        } else {
          // Discrete bidding tones, rising as the two modems climb the ladder.
          const f = 8 + Math.max(0, Math.min(3, toneIdx)) * 9;
          y =
            mid +
            Math.sin(t * f + ms / 70) * 30 +
            Math.sin(t * f * 2.7 + ms / 40) * 9 +
            (Math.random() - 0.5) * 7;
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = locked ? 'rgb(51, 255, 153)' : 'rgb(0, 200, 255)';
      ctx.stroke();

      if (ms < durationMs) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [durationMs]);

  return (
    <div
      className="fixed inset-0 z-[26000] pointer-events-none flex items-center justify-center font-mono"
      aria-hidden
      style={{ background: 'rgb(var(--color-background) / 0.92)', animation: 'fade-in 0.25s ease forwards' }}
    >
      <div className="border border-border bg-surface p-4 elev-raised">
        <div className="flex items-baseline justify-between mb-2 type-micro tracking-[0.3em]">
          <span className="text-accent">ATDT — CARRIER NEGOTIATION</span>
          <span className="text-muted">31.5 kHz · V.34</span>
        </div>
        <div className="relative border border-border-hot bg-background overflow-hidden">
          <canvas ref={canvasRef} style={{ width: 720, height: 200, maxWidth: '86vw' }} />
          <div
            className="absolute inset-y-0 w-16 pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, transparent, rgb(var(--color-primary) / 0.10), transparent)',
              animation: `fx-scope-sweep ${MODEM_TIMELINE.totalMs}ms linear infinite`,
            }}
          />
        </div>
        <div className="mt-2 text-[10px] text-muted tracking-widest">
          everything after the whistle is two machines agreeing how badly they
          are allowed to lie to each other.
        </div>
      </div>
    </div>
  );
}
