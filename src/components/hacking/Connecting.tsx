import { useEffect, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { getServerById } from '../../data/servers';
import { SoundEngine, MODEM_TIMELINE } from '../../engine/SoundEngine';
import { HackOverlay } from './HackOverlay';

// Line 0 lands on the crackle; lines 1..4 land on the four arpeggio tones. The
// carrier lock resolves the connection. Kept to 1 + toneCount lines so every
// step has a matching sound (see MODEM_TIMELINE).
const LINES = [
  '> resolving bounce-route ............ OK',
  '> negotiating TLS handshake ......... OK',
  '> spoofing source signature ......... OK',
  '> probing target services ........... OK',
  '> uploading proxy bypass payload .... OK',
];

/** When each line resolves, aligned to the handshake audio. */
function lineTime(i: number): number {
  if (i === 0) return 0; // crackle
  return MODEM_TIMELINE.arpeggioStartMs + (i - 1) * MODEM_TIMELINE.arpeggioStepMs;
}

export function Connecting() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const [n, setN] = useState(0);
  const [locked, setLocked] = useState(false);

  // Schedule the whole handshake once on mount, locked to the audio timeline.
  useEffect(() => {
    SoundEngine.modemHandshake();
    const timers: number[] = [];
    LINES.forEach((_, i) => {
      timers.push(window.setTimeout(() => setN(i + 1), lineTime(i)));
    });
    timers.push(
      window.setTimeout(() => setLocked(true), MODEM_TIMELINE.carrierAtMs),
    );
    timers.push(
      window.setTimeout(() => setPhase('proxies'), MODEM_TIMELINE.totalMs),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [setPhase]);

  if (!session) return null;
  const target = getServerById(session.targetServerId);
  const allShown = n >= LINES.length;

  return (
    <HackOverlay
      title="ESTABLISHING CONNECTION"
      subtitle={
        target ? (
          <>
            routing to <span className="text-primary">{target.name}</span> via{' '}
            <span className="text-accent">{session.bounceRoute.length - 1}</span>{' '}
            hops
          </>
        ) : null
      }
      footer={
        <div className="mt-2 text-[10px] tracking-widest text-muted">
          no logs touched yet · disconnecting now is clean
        </div>
      }
    >
      <div className="border border-border bg-background p-3 min-h-[140px] text-[11px] font-mono">
        {LINES.slice(0, n).map((l, i) => (
          <div key={i} className="text-muted">
            {l}
          </div>
        ))}
        {!allShown && (
          <div>
            <span className="text-muted">
              {LINES[n]?.replace(' OK', ' …')}
            </span>{' '}
            <span className="text-primary cursor-blink">▌</span>
          </div>
        )}
        {allShown && !locked && (
          <div className="text-muted">
            {'> '}awaiting carrier …{' '}
            <span className="text-primary cursor-blink">▌</span>
          </div>
        )}
        {locked && (
          <div className="text-primary glow-text-green">
            {'> '}▓▓▓ CARRIER LOCKED — CONNECTED
          </div>
        )}
      </div>
    </HackOverlay>
  );
}
