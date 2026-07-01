import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { Wordmark } from '../ui/Wordmark';

const BOOT_LINES = [
  'INITIALIZING PHANTOM_NODE.OS v2.0.26',
  '> mounting /dev/gw-0001',
  '> verifying encryption silicon....... OK',
  '> negotiating ISP handshake.......... OK',
  '> loading wallet (¢5,000) ........... OK',
  '> seeding network topology .......... OK',
  '> contracts inbound (12 available) .. OK',
  '',
  'WARNING — gateway carries previous owner signature',
  'WARNING — trace AI active on FSB stack',
  '',
  'connection established.',
];

export function BootSequence({ onBooted }: { onBooted?: () => void }) {
  const [lineCount, setLineCount] = useState(0);
  const [done, setDone] = useState(false);
  const setAppScreen = useGameStore((s) => s.setAppScreen);

  useEffect(() => {
    if (lineCount >= BOOT_LINES.length) {
      const settle = window.setTimeout(() => setDone(true), 500);
      // Let the opacity transition (500ms) play before we hand off. Cold boot
      // lands on the gateway power-on menu, NOT straight to the desktop.
      const finalise = window.setTimeout(() => {
        setAppScreen('menu');
        onBooted?.();
      }, 1020);
      return () => {
        window.clearTimeout(settle);
        window.clearTimeout(finalise);
      };
    }
    const t = window.setTimeout(() => setLineCount((c) => c + 1), 110);
    return () => window.clearTimeout(t);
  }, [lineCount, onBooted, setAppScreen]);

  return (
    <div
      className={`fixed inset-0 z-[20000] bg-background flex items-center justify-center font-mono text-xs transition-opacity duration-500 ${done ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      <div className="w-[640px] max-w-[90vw] p-6">
        <div className="mb-2">
          <Wordmark height={64} />
        </div>
        <div className="text-muted text-[10px] tracking-widest mb-6">
          BLACK MARKET SYSTEMS · GATEWAY OS · v2.0.26
        </div>

        <div className="border border-border bg-surface p-4 min-h-[260px]">
          {BOOT_LINES.slice(0, lineCount).map((line, i) => (
            <div
              key={i}
              className={
                line.startsWith('WARNING')
                  ? 'text-danger'
                  : line.startsWith('>') || line === ''
                    ? 'text-muted'
                    : 'text-primary'
              }
            >
              {line || ' '}
            </div>
          ))}
          {lineCount < BOOT_LINES.length && (
            <span className="text-primary cursor-blink">▌</span>
          )}
        </div>

        <div className="mt-3 h-1 bg-surface border border-border overflow-hidden">
          <div
            className="h-full bg-primary"
            style={{
              width: `${Math.min(100, (lineCount / BOOT_LINES.length) * 100)}%`,
              transition: 'width 0.1s linear',
            }}
          />
        </div>
      </div>
    </div>
  );
}
