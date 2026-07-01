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

  // A live foothold skips the front-door bypass: the last handshake line reads
  // as a re-auth against our own implant, and we drop straight to access.
  const skipBypass = session?.skipBypass ?? false;
  const lines = skipBypass
    ? [...LINES.slice(0, 4), '> re-authenticating via foothold ... OK']
    : LINES;

  // Schedule the whole handshake once on mount, locked to the audio timeline.
  useEffect(() => {
    SoundEngine.modemHandshake();
    const timers: number[] = [];
    lines.forEach((_, i) => {
      timers.push(window.setTimeout(() => setN(i + 1), lineTime(i)));
    });
    timers.push(
      window.setTimeout(() => setLocked(true), MODEM_TIMELINE.carrierAtMs),
    );
    timers.push(
      window.setTimeout(
        () => setPhase(skipBypass ? 'access' : 'proxies'),
        MODEM_TIMELINE.totalMs,
      ),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPhase, skipBypass]);

  if (!session) return null;
  const target = getServerById(session.targetServerId);
  const allShown = n >= lines.length;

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
        {lines.slice(0, n).map((l, i) => (
          <div key={i} className="text-muted">
            {l}
          </div>
        ))}
        {!allShown && (
          <div>
            <span className="text-muted">
              {lines[n]?.replace(' OK', ' …')}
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
