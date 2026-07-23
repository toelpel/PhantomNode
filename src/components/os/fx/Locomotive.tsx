import { useEffect, useState } from 'react';

/**
 * `sl` — the steam locomotive.
 *
 * The original could not be interrupted; that was the design, and it was meant
 * to teach you to type `ls` properly. It taught nobody anything and everybody
 * installed it on purpose. Here a keypress still ends it, because the joke is
 * the train, not the hostage-taking.
 *
 * Drawn over the whole desktop rather than inside a text box — a train that
 * only crosses one window is a train in a diorama.
 */

const ENGINE = [
  '      ====        ________                ___________',
  '  _D _|  |_______/        \\__I_I_____===__|_________|',
  '   |(_)---  |   H\\________/ |   |        =|___ ___|',
  '   /     |  |   H  |  |     |   |         ||_| |_||',
  '  |      |  |   H  |__--------------------| [___] |',
  '  | ________|___H__/__|_____/[][]~\\_______|       |',
  '  |/ |   |-----------I_____I [][] []  D   |=======|__',
  '__/ =| o |=-~~\\  /~~\\  /~~\\  /~~\\ ____Y___________|__',
  ' |/-=|___|=   O=====O=====O=====O|_____/~\\___/',
  '  \\_/      \\__/  \\__/  \\__/  \\__/      \\_/',
];

const CAR = [
  '   ____________________',
  '   |                  |',
  '   |  ▓ ▓ ▓ ▓ ▓ ▓ ▓   |',
  '   |__________________|',
  '   |__________________|',
  '     (O)          (O)  ',
];

interface Puff {
  id: number;
  /** vw at which the funnel was when this puff left it. */
  left: number;
}

/** Where the funnel is, in vw, at a given fraction of the run. */
function funnelAt(progress: number): number {
  // Matches `fx-train`: translateX from 102vw to -64ch, plus the funnel's own
  // offset into the sprite. Computed rather than eyeballed, because smoke that
  // does not come out of the chimney is just confetti.
  const FUNNEL_COL_VW = 3.4;
  return 102 - progress * 168 + FUNNEL_COL_VW;
}

export function Locomotive({ durationMs }: { durationMs: number }) {
  const [puffs, setPuffs] = useState<Puff[]>([]);

  useEffect(() => {
    // Smoke is emitted on a timer rather than baked into the sprite so it hangs
    // in the air after the funnel has gone past, the way smoke does.
    const started = performance.now();
    let n = 0;
    const id = window.setInterval(() => {
      const progress = (performance.now() - started) / durationMs;
      if (progress > 1) return;
      setPuffs((p) => [...p.slice(-16), { id: n++, left: funnelAt(progress) }]);
    }, 190);
    return () => clearInterval(id);
  }, [durationMs]);

  return (
    <div className="fixed inset-0 z-[26000] pointer-events-none overflow-hidden" aria-hidden>
      {puffs.map((p) => (
        <div
          key={p.id}
          className="absolute text-primary-dim/45 text-lg select-none"
          style={{
            left: `${p.left}vw`,
            top: '42.4vh',
            animation: 'fx-smoke-rise 2.6s ease-out forwards',
          }}
        >
          ✿
        </div>
      ))}
      <pre
        className="absolute text-primary text-[11px] leading-[1.05] whitespace-pre select-none"
        style={{
          top: '44vh',
          left: 0,
          animation: `fx-train ${durationMs}ms linear forwards`,
        }}
      >
        {ENGINE.join('\n')}
      </pre>
      <pre
        className="absolute text-primary-dim text-[11px] leading-[1.05] whitespace-pre select-none"
        style={{
          top: '47.6vh',
          left: 0,
          animation: `fx-train ${durationMs}ms linear forwards`,
          marginLeft: '54ch',
        }}
      >
        {CAR.join('\n')}
      </pre>
      {/* Rides WITH the train rather than sitting at a fixed point on the
          desktop. Parked mid-screen it read as a stray caption dropped on the
          NetMap by mistake; on the tender it reads as painted on the tender. */}
      <div
        className="absolute type-micro tracking-[0.4em] text-muted/70 whitespace-nowrap"
        style={{
          top: '52.6vh',
          left: 0,
          marginLeft: '58ch',
          animation: `fx-train ${durationMs}ms linear forwards`,
        }}
      >
        YOU MEANT ls
      </div>
    </div>
  );
}
