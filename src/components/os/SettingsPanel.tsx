import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import type { GameSpeed } from '../../store/settings';

/**
 * Global Settings panel. Rendered once in App.tsx, gated on uiStore.settingsOpen
 * so it overlays either the StartMenu or the live Desktop. GHOST TERMINAL styled,
 * 0px corners, no third-party UI kit. Every change writes straight through the
 * uiStore actions (which persist + apply to SoundEngine / reduced-motion).
 */
export function SettingsPanel() {
  const open = useUIStore((s) => s.settingsOpen);
  const close = useUIStore((s) => s.closeSettings);

  const crtEnabled = useUIStore((s) => s.crtEnabled);
  const reducedMotion = useUIStore((s) => s.reducedMotion);
  const masterVolume = useUIStore((s) => s.masterVolume);
  const muted = useUIStore((s) => s.muted);
  const defaultSpeed = useUIStore((s) => s.defaultSpeed);

  const toggleCrt = useUIStore((s) => s.toggleCrt);
  const setReducedMotion = useUIStore((s) => s.setReducedMotion);
  const setMasterVolume = useUIStore((s) => s.setMasterVolume);
  const setMuted = useUIStore((s) => s.setMuted);
  const setDefaultSpeed = useUIStore((s) => s.setDefaultSpeed);

  if (!open) return null;

  const handleClose = () => {
    SoundEngine.uiClick();
    close();
  };

  return (
    <div
      className="fixed inset-0 z-[23000] bg-background/85 backdrop-blur-sm flex items-center justify-center font-mono"
      onClick={handleClose}
    >
      <div className="absolute inset-0 pointer-events-none scanline" />
      <div
        className="relative border border-primary-dim bg-surface w-[520px] max-w-[92vw]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background">
          <div className="type-heading text-primary tracking-[0.3em]">SETTINGS</div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close settings"
            className="px-2 py-0.5 border border-border text-muted hover:border-danger hover:text-danger type-micro tracking-widest"
          >
            CLOSE ✕
          </button>
        </div>

        <div className="p-4 space-y-px bg-border">
          {/* CRT scanline */}
          <Row
            label="CRT SCANLINE"
            hint="scanline + flicker overlay"
          >
            <Toggle
              on={crtEnabled}
              onChange={() => {
                SoundEngine.uiClick();
                toggleCrt();
              }}
            />
          </Row>

          {/* Reduced motion */}
          <Row
            label="REDUCED MOTION"
            hint="skip glitch / draw / dissolve / jitter"
          >
            <Toggle
              on={reducedMotion}
              onChange={() => {
                SoundEngine.uiClick();
                setReducedMotion(!reducedMotion);
              }}
            />
          </Row>

          {/* Master volume + mute */}
          <div className="bg-surface px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="type-body text-primary tracking-[0.2em]">
                  MASTER VOLUME
                </div>
                <div className="type-micro text-muted tracking-widest">
                  {muted ? 'muted' : `${Math.round(masterVolume * 100)}%`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  if (!next) SoundEngine.uiClick();
                }}
                className={[
                  'px-3 py-1 border type-micro tracking-widest',
                  muted
                    ? 'border-danger text-danger'
                    : 'border-border text-muted hover:text-primary hover:border-primary-dim',
                ].join(' ')}
              >
                {muted ? 'MUTED' : 'MUTE'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(masterVolume * 100)}
              disabled={muted}
              onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
              onMouseUp={() => {
                if (!muted) SoundEngine.uiClick();
              }}
              className="w-full accent-primary disabled:opacity-40"
              aria-label="Master volume"
            />
          </div>

          {/* Default speed */}
          <div className="bg-surface px-4 py-3">
            <div className="mb-2">
              <div className="type-body text-primary tracking-[0.2em]">
                DEFAULT SPEED
              </div>
              <div className="type-micro text-muted tracking-widest">
                starting clock speed for new sessions
              </div>
            </div>
            <div className="flex gap-px border border-border bg-border">
              {([1, 2, 4] as GameSpeed[]).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    SoundEngine.uiClick();
                    setDefaultSpeed(sp);
                  }}
                  className={[
                    'flex-1 py-2 type-data tracking-widest transition-colors',
                    defaultSpeed === sp
                      ? 'bg-primary text-background'
                      : 'bg-surface text-muted hover:text-primary',
                  ].join(' ')}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-4 py-2 border-t border-border bg-background text-muted type-micro tracking-widest">
          // preferences persist across sessions · independent of save slots
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between bg-surface px-4 py-3">
      <div>
        <div className="type-body text-primary tracking-[0.2em]">{label}</div>
        {hint && (
          <div className="type-micro text-muted tracking-widest">{hint}</div>
        )}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onChange}
      className={[
        'w-16 py-1.5 border type-micro tracking-widest text-center transition-colors',
        on
          ? 'border-primary text-primary bg-primary-ghost'
          : 'border-border text-muted hover:border-primary-dim',
      ].join(' ')}
    >
      {on ? 'ON' : 'OFF'}
    </button>
  );
}
