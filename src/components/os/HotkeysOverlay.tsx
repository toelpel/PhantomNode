import { useEffect } from 'react';
import { useUIStore } from '../../store/uiStore';

/**
 * Keys are grouped by *when* the player needs them. The flat list mixed
 * shell navigation with mid-hack reflexes, so the two keys that matter while a
 * trace is climbing sat between "cycle windows" and "toggle this help".
 */
const GROUPS: Array<{ title: string; keys: Array<[string, string]> }> = [
  {
    title: 'IN A HACK',
    keys: [
      ['Space', 'ProxyBreaker — boost the current layer'],
      ['Enter', 'PasswordCracker — attempt an early guess'],
      ['D', 'LogDeleter — prioritise this hop (+30% scrub speed)'],
      ['Esc', 'Bail out — disconnect from any phase, no penalty'],
    ],
  },
  {
    title: 'THE GATEWAY',
    keys: [
      ['Space', 'Pause / resume the world clock (outside a hack)'],
      ['Alt+Q', 'Cycle open windows (+Shift to reverse · release Alt to commit)'],
      ['Alt+1…7', 'mail · contracts · netmap · store · gateway · market · console'],
      ['Wheel', 'Over the taskbar window strip — cycle windows'],
      ['Esc', 'Pause menu (outside a hack)'],
      ['?', 'Toggle this help'],
    ],
  },
];

/**
 * Mouse gestures the UI cannot label in place. Worth stating explicitly
 * because none of them are discoverable from a static screenshot.
 */
const GESTURES: Array<[string, string]> = [
  ['Drag a title bar to a screen edge', 'snap to half, quarter or full screen'],
  ['Double-click a title bar', 'maximise / restore'],
  ['Drag a NetMap node', 'rearrange the map — [RESET LAYOUT] undoes it'],
  ['Ctrl + scroll on the NetMap', 'zoom · drag empty space to pan'],
];

const TIPS = [
  'Click a server to add it to your bounce route. Click it again to drop that hop — the chain closes up around it.',
  'More hops = slower trace. Banks and Gov nodes slow traces hardest when bounced through.',
  'Reusing the same hops speeds the trace up. Watch for ◉ WATCHED on the map and vary your route.',
  'A neutral operator parked on a hop is cover: that hop takes no fingerprint wear while you route through it.',
  'Hacking a corporate target tanks its stock 8–22%. Short before, cover after.',
  'Bailing out is free, but it leaves an access log. Scrub it in logscrub.exe before the host notices, or it preloads trace on every future breach.',
  'Reaching a target’s access phase plants a foothold — re-entry skips the front door for a while. Scrub your logs and the door stays warm.',
  'Save state with ⤓ in the taskbar. Auto-save runs every ~100s.',
];

export function HotkeysOverlay() {
  const show = useUIStore((s) => s.showHotkeys);
  const toggle = useUIStore((s) => s.toggleHotkeys);
  const openManual = useUIStore((s) => s.openManual);
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, toggle]);
  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-[18000] bg-background/85 backdrop-blur-md flex items-center justify-center font-mono p-6"
      onClick={toggle}
    >
      {/* `elev-raised`, not the old `glow-green`: a soft 20px halo was the last
          decorative blur in the shell and read as cheap next to the hard-edged
          window silhouettes (CLAUDE.md §7 / §8a.14). */}
      <div
        className="w-[720px] max-w-[94vw] max-h-full overflow-y-auto border border-border-hot bg-surface elev-raised"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-5 h-9 border-b border-border-hot shrink-0"
          style={{
            background: 'linear-gradient(180deg, rgb(var(--color-surface-raised)) 0%, rgb(var(--color-surface)) 100%)',
          }}
        >
          <span className="font-display text-primary text-[13px] font-semibold tracking-[0.3em] glow-text-green">
            HOTKEYS &amp; FIELD NOTES
          </span>
          <button
            onClick={toggle}
            type="button"
            aria-label="Close help"
            className="w-5 h-5 flex items-center justify-center type-micro text-muted hover:text-danger hover:bg-danger/15 leading-none"
          >
            ×
          </button>
        </div>

        <div className="p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <div className="type-micro text-primary-dim tracking-[0.24em] mb-2 pb-1 border-b border-border">
                  {g.title}
                </div>
                {g.keys.map(([k, v]) => (
                  <div
                    key={`${g.title}-${k}-${v}`}
                    className="flex items-baseline gap-3 mb-1.5"
                  >
                    {/* min-w + shrink-0 instead of a fixed 80px grid column:
                        the longest key filled that column exactly, so its
                        description touched it with a 0px gutter. */}
                    <kbd className="type-micro text-accent tracking-widest border border-accent/30 bg-accent/5 px-1.5 py-0.5 min-w-[74px] text-center shrink-0">
                      {k}
                    </kbd>
                    <span className="text-[11px] text-muted leading-snug">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="mt-5">
            <div className="type-micro text-primary-dim tracking-[0.24em] mb-2 pb-1 border-b border-border">
              MOUSE
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
              {GESTURES.map(([g, v]) => (
                <div key={g} className="text-[11px] leading-snug">
                  <span className="text-text">{g}</span>
                  <span className="text-border-hot"> — </span>
                  <span className="text-muted">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <div className="type-micro text-primary-dim tracking-[0.24em] mb-2 pb-1 border-b border-border">
              FIELD NOTES
            </div>
            {TIPS.map((t, i) => (
              <div
                key={i}
                className="text-[11px] text-muted leading-relaxed mb-1 flex gap-2"
              >
                <span className="text-primary-dim shrink-0">›</span>
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between px-5 type-micro text-border-hot py-2 border-t border-border">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggle();
              openManual('intro');
            }}
            className="type-micro tracking-widest text-primary-dim hover:text-primary transition-colors"
          >
            → OPEN THE FIELD MANUAL
          </button>
          <span>click anywhere or press ? to close</span>
        </div>
      </div>
    </div>
  );
}
