import { useEffect, useRef } from 'react';

/**
 * `tempest` — the screen is a radio transmitter.
 *
 * The first version of this tried to render an offset ghost copy of the shell
 * with two `backdrop-filter` sheets, and it drew **nothing**: a backdrop filter
 * always samples what is directly behind the element, so translating the
 * element moves the sampling window with it. There is no way to get a displaced
 * copy of the page out of CSS.
 *
 * Which turned out to be the better answer anyway. A van Eck receiver does not
 * get a clean copy of your screen — it gets a monochrome reconstruction off the
 * raster timings, rolling because the horizontal sync it recovered is close to
 * but not the same as yours, smeared where the signal was weak, and confident
 * only about edges. So this draws what the van outside sees, not what you see.
 * Its readout counts up the way a real reconstruction converges.
 */
export function EmLeak({ durationMs }: { durationMs: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The reconstruction is drawn as scan lines whose brightness follows a
    // per-line "signal" — strong where the original raster had an edge, noise
    // everywhere else. Deterministic per line so the picture holds still under
    // the roll instead of boiling.
    const LINE_H = 3;
    const lines = Math.ceil(H / LINE_H);
    const signal = Array.from({ length: lines }, (_, i) => {
      const x = i * 12.9898;
      const n = Math.abs(Math.sin(x) * 43758.5453) % 1;
      // Bands of "content" separated by quiet — the shape of a windowed UI
      // seen by something that only recovers contrast.
      const band = Math.sin(i * 0.09) * 0.5 + 0.5;
      return { n, band, w: 0.25 + n * 0.7 };
    });

    const start = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const t = (now - start) / durationMs;
      // Fade in and back out; the van tunes in and loses it again.
      const gain = t < 0.1 ? t / 0.1 : t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1;

      ctx.clearRect(0, 0, W, H);

      // Vertical roll — the recovered sync is a fraction off, so the whole
      // picture creeps upward. This is the single most recognisable artefact
      // of a receiver locked to the wrong frequency.
      const roll = ((now - start) * 0.09) % H;

      for (let i = 0; i < lines; i++) {
        const s = signal[i]!;
        const y = ((i * LINE_H - roll) % H + H) % H;
        // Horizontal smear: each line is offset by its own noise, which is why
        // a reconstruction looks torn rather than merely blurry.
        const jitter = (Math.sin(now / 90 + i * 0.7) * 6 + (s.n - 0.5) * 14) * s.w;
        const bright = (0.10 + s.band * 0.42 * s.w) * gain;

        ctx.fillStyle = `rgba(190, 230, 210, ${bright})`;
        ctx.fillRect(jitter, y, W - Math.abs(jitter), LINE_H - 1);

        // Every so often a line comes through clean and bright — the moment
        // the receiver briefly agrees with the monitor.
        if (s.n > 0.965) {
          ctx.fillStyle = `rgba(220, 255, 235, ${0.55 * gain})`;
          ctx.fillRect(jitter * 0.4, y, W * (0.3 + s.n * 0.6), 1);
        }
      }

      // The sync bar: a dark band rolling down the picture, the thing that
      // makes a mistuned raster read as *mistuned* rather than as noise.
      const barY = ((now - start) * 0.22) % (H + 180) - 180;
      const grad = ctx.createLinearGradient(0, barY, 0, barY + 180);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.45, `rgba(0,0,0,${0.55 * gain})`);
      grad.addColorStop(0.55, `rgba(200,255,225,${0.10 * gain})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, barY, W, 180);

      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [durationMs]);

  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      {/* Opaque, because the point is that this is what SOMEBODY ELSE sees.
          Leaving your own screen visible underneath would say the opposite. */}
      <div className="absolute inset-0 bg-black" style={{ opacity: 0.94 }} />
      <canvas ref={canvasRef} className="absolute inset-0" />
      <div className="absolute inset-0 flex flex-col items-center justify-between py-[9vh] font-mono">
        <div className="text-center border border-danger bg-background/90 px-5 py-2">
          <div className="type-micro tracking-[0.45em] text-danger">
            ⌁ EM SIGNATURE ACQUIRED
          </div>
          <div className="text-[10px] text-muted tracking-widest mt-1">
            31.5 kHz H · 60 Hz V · RECEIVER 40 m NNE
          </div>
        </div>
        <div className="text-[10px] text-muted/80 tracking-widest bg-background/85 px-3 py-1.5 border border-border">
          this is not your screen. this is your screen from the street.
        </div>
      </div>
    </div>
  );
}
