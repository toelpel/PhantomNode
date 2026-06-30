import { useUIStore } from '../../store/uiStore';

const KEYS: Array<[string, string]> = [
  ['Space', 'Pause / Resume world clock (also boosts ProxyBreaker layer)'],
  ['Enter', 'PasswordCracker — attempt early guess'],
  ['D', 'LogDeleter — mark current hop as priority (+30% scrub speed)'],
  ['Alt+Q', 'Cycle open windows (Shift+Q to reverse · release Alt to commit)'],
  ['Alt+1..7', 'Focus app directly (mail/contracts/netmap/store/gateway/market/console)'],
  ['Wheel', 'Scroll over taskbar window strip to cycle'],
  ['Esc', 'Close hint overlay / cancel window switcher'],
  ['?', 'Toggle this help'],
];

const TIPS = [
  'Click a server to add it to your bounce route. Click again to prune everything after it.',
  'More hops = slower trace. Banks and Gov nodes slow traces hardest when bounced through.',
  'Hacking a corporate target tanks its stock 8–22%. Short before, sell after.',
  'Force Disconnect leaves logs. The trace will hunt you backwards through every uncleaned hop.',
  'Save state with ⤓ in the taskbar. Auto-save runs every ~100s.',
];

export function HotkeysOverlay() {
  const show = useUIStore((s) => s.showHotkeys);
  const toggle = useUIStore((s) => s.toggleHotkeys);
  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-[18000] bg-background/80 backdrop-blur-md flex items-center justify-center font-mono"
      onClick={toggle}
    >
      <div
        className="w-[640px] max-w-[92vw] border border-primary/40 bg-surface p-6 glow-green"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="text-primary text-sm tracking-[0.4em] glow-text-green">
            HOTKEYS &amp; TIPS
          </div>
          <button
            onClick={toggle}
            type="button"
            className="text-muted hover:text-danger text-xs"
          >
            [ X ]
          </button>
        </div>

        <div className="grid grid-cols-[80px_1fr] gap-y-2 text-xs mb-6">
          {KEYS.map(([k, v]) => (
            <div key={k} className="contents">
              <span className="text-accent tracking-widest">[{k}]</span>
              <span className="text-muted">{v}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-border pt-4">
          <div className="text-[10px] text-muted tracking-widest mb-2">
            FIELD NOTES
          </div>
          {TIPS.map((t, i) => (
            <div key={i} className="text-[11px] text-muted leading-relaxed mb-1">
              <span className="text-primary">{`›`}</span> {t}
            </div>
          ))}
        </div>

        <div className="text-center text-[10px] text-muted mt-4">
          click anywhere or press ? to close
        </div>
      </div>
    </div>
  );
}
