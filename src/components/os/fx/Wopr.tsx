import { useEffect, useState } from 'react';
import { SoundEngine } from '../../../engine/SoundEngine';

/**
 * `joshua` — the one image everybody has of the oldest reference in the
 * collection.
 *
 * The hook's own text says he did not write this one; it was already in the
 * firmware when he bought the box. So the cue is deliberately *older* looking
 * than everything else in the shell: no gradients, no depth, one weight of
 * line, and a cursor that waits for an answer it is not going to get.
 */

const GREETING = 'GREETINGS PROFESSOR FALKEN.';
const GAMES = [
  'FALKEN\'S MAZE',
  'BLACK JACK',
  'GIN RUMMY',
  'HEARTS',
  'BRIDGE',
  'CHECKERS',
  'CHESS',
  'POKER',
  'FIGHTER COMBAT',
  'GUERRILLA ENGAGEMENT',
  'DESERT WARFARE',
  'AIR-TO-GROUND ACTIONS',
  'THEATREWIDE TACTICAL WARFARE',
  'THEATREWIDE BIOTOXIC AND CHEMICAL WARFARE',
];

export function Wopr({ durationMs }: { durationMs: number }) {
  const [typed, setTyped] = useState('');
  const [listed, setListed] = useState(0);
  const [final, setFinal] = useState(false);

  useEffect(() => {
    // The greeting types itself, because in 1983 that is what a computer
    // talking to you looked like and it is why the scene works.
    const perChar = (durationMs * 0.22) / GREETING.length;
    const typers = GREETING.split('').map((_, i) =>
      window.setTimeout(() => {
        setTyped(GREETING.slice(0, i + 1));
        if (i % 3 === 0) SoundEngine.keystroke();
      }, perChar * i),
    );
    const listStart = durationMs * 0.3;
    const perLine = (durationMs * 0.4) / GAMES.length;
    const listers = GAMES.map((_, i) =>
      window.setTimeout(() => setListed(i + 1), listStart + perLine * i),
    );
    const last = window.setTimeout(() => {
      setFinal(true);
      SoundEngine.traceWarning();
    }, durationMs * 0.76);
    return () => {
      [...typers, ...listers, last].forEach(clearTimeout);
    };
  }, [durationMs]);

  return (
    <div
      className="fixed inset-0 z-[26500] pointer-events-none font-mono"
      aria-hidden
      style={{ background: '#000', animation: 'fade-in 0.35s ease forwards' }}
    >
      {/* Type at a size a 1983 terminal actually rendered at, centred in the
          tube rather than tucked into a corner. The first pass set 12px in the
          top-left of a 1080p screen and left seventy per cent of the frame
          empty, which reads as an unstyled div rather than as a machine. */}
      <div
        className="absolute inset-0 flex flex-col justify-center px-[10vw] text-[clamp(13px,1.35vw,22px)] leading-[1.9]"
        style={{ color: '#b9f2cd', textShadow: '0 0 12px rgba(120,255,180,0.32)' }}
      >
        <div className="tracking-[0.24em]">
          {typed}
          {typed.length < GREETING.length && <span className="cursor-blink">█</span>}
        </div>

        {listed > 0 && (
          <>
            <div className="mt-[3vh] tracking-[0.24em] opacity-75">LIST GAMES</div>
            <div className="mt-[1.5vh] grid grid-cols-2 gap-x-[6vw] gap-y-[0.2vh] opacity-70">
              {GAMES.slice(0, listed).map((g) => (
                <div key={g} className="tracking-[0.18em]">
                  {g}
                </div>
              ))}
            </div>
          </>
        )}

        {final && (
          <div className="mt-[4vh] fade-in">
            <div
              className="tracking-[0.3em]"
              style={{ color: '#ff8080', textShadow: '0 0 14px rgba(255,90,90,0.4)' }}
            >
              GLOBAL THERMONUCLEAR WAR
            </div>
            <div className="mt-[4vh] tracking-[0.24em]">SHALL WE PLAY A GAME?</div>
            <div className="mt-1 tracking-[0.2em]">
              <span className="cursor-blink">█</span>
            </div>
          </div>
        )}
      </div>

      {/* The tube. One phosphor colour, a heavy raster, and a barrel vignette
          tight enough to be seen — the previous values were 0.35 alpha at 3px
          and 55% falloff, both of which measured present and looked absent.
          The glow here is light from a phosphor, not a decorative shadow
          (§8a.14) — this cue is a picture of a monitor from 1983. */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.55) 0px, rgba(0,0,0,0.55) 1px, transparent 1px, transparent 3px)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(115% 95% at 50% 50%, rgba(60,255,150,0.05) 0%, transparent 42%), radial-gradient(105% 90% at 50% 50%, transparent 40%, rgba(0,0,0,0.55) 78%, rgba(0,0,0,0.95) 100%)',
        }}
      />
    </div>
  );
}
