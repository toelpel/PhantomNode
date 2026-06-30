import { useEffect, useState } from 'react';
import { useNetworkStore } from '../../store/networkStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { HackOverlay } from './HackOverlay';

const LINES = [
  '> resolving bounce-route ............ OK',
  '> negotiating TLS handshake ......... OK',
  '> spoofing source signature ......... OK',
  '> probing target services ........... OK',
  '> uploading proxy bypass payload .... OK',
];

export function Connecting() {
  const session = useNetworkStore((s) => s.session);
  const setPhase = useNetworkStore((s) => s.setPhase);
  const [n, setN] = useState(0);

  // Compose handshake sound once on mount.
  useEffect(() => {
    SoundEngine.modemHandshake();
  }, []);

  useEffect(() => {
    if (n >= LINES.length) {
      const t = setTimeout(() => setPhase('proxies'), 250);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setN((c) => c + 1), 140);
    return () => clearTimeout(t);
  }, [n, setPhase]);

  if (!session) return null;
  const target = getServerById(session.targetServerId);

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
    >
      <div className="border border-border bg-background p-3 min-h-[140px] text-[11px] font-mono">
        {LINES.slice(0, n).map((l, i) => (
          <div key={i} className="text-muted">
            {l}
          </div>
        ))}
        {n < LINES.length && (
          <div>
            <span className="text-muted">
              {LINES[n]?.replace(' OK', ' …')}
            </span>{' '}
            <span className="text-primary cursor-blink">▌</span>
          </div>
        )}
      </div>
    </HackOverlay>
  );
}
