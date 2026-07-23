import { useEffect, useState } from 'react';
import { SoundEngine } from '../../../engine/SoundEngine';

/**
 * `rm -rf /` — the gateway appears to eat itself.
 *
 * The reason this cue is worth building is the last two seconds: the picture
 * collapses to a band, the band to a point, and the point burns on a dead tube.
 * Nothing else in the game gets to do that, because nothing else is allowed to
 * take the whole screen away.
 *
 * The bluff has a hard rule attached: the player must never be genuinely unsure
 * that their save survived. So the recovery line is not a flourish, it is the
 * load-bearing part, and it arrives before the black has time to become
 * worrying.
 */

const PATHS = [
  '/boot/vmlinuz-6.6.6-stolen',
  '/boot/initrd.img-6.6.6-stolen',
  '/etc/phantom/hooks.d',
  '/etc/phantom/gateway.conf',
  '/etc/shadow',
  '/etc/ssh/ssh_host_ed25519_key',
  '/home/phantom/.bounce_history',
  '/home/phantom/.bash_history',
  '/home/phantom/contracts',
  '/home/phantom/vault',
  '/home/phantom/.identity',
  '/root/.phantom',
  '/usr/lib/phantom/trace-monitor',
  '/usr/lib/phantom/bounce-daemon',
  '/usr/share/phantom/software',
  '/var/log/auth.log',
  '/var/log/trace.log',
  '/var/spool/mail/phantom',
  '/var/lib/phantom/saves',
  '/dev/phantom',
];

const RECOVERY = [
  'rm: /dev/phantom: Device or resource busy',
  'rm: cannot descend further — 1 process holding 1 file',
  '',
  'filesystem intact.',
  '',
  'he wired that one to a joke too. the only thing on this box',
  'that would not delete is the thing that is not supposed to',
  'be running.',
];

type Stage = 'deleting' | 'collapse' | 'dark' | 'recovery';

export function Wipe({ durationMs }: { durationMs: number }) {
  const [stage, setStage] = useState<Stage>('deleting');
  const [removed, setRemoved] = useState<string[]>([]);

  useEffect(() => {
    // Deliberately unhurried. The first cut ran the whole thing in 4.2s and the
    // paths went past faster than they could be read, so the bluff never had a
    // moment to work: the reprieve arrived before anybody had time to wonder.
    //
    // The shape now is read (55%) → collapse → **silence** (a fifth of the cue
    // spent on a dead tube, which is the only part that actually frightens
    // anyone) → reprieve. The silence is the effect; everything else is setup.
    const perPath = (durationMs * 0.46) / PATHS.length;
    const timers: number[] = [];
    PATHS.forEach((p, i) => {
      timers.push(
        window.setTimeout(() => {
          setRemoved((r) => [...r, p]);
          SoundEngine.keystroke();
        }, perPath * i),
      );
    });
    timers.push(
      window.setTimeout(() => {
        setStage('collapse');
        SoundEngine.gatewaySeized();
      }, durationMs * 0.5),
    );
    timers.push(window.setTimeout(() => setStage('dark'), durationMs * 0.62));
    // dark silence ~0.62→0.78 (~1.5s of a dead tube), then the reprieve holds
    // for the final ~2.3s so it can actually be read as relief.
    timers.push(
      window.setTimeout(() => {
        setStage('recovery');
        SoundEngine.uiClick();
      }, durationMs * 0.78),
    );
    return () => timers.forEach(clearTimeout);
  }, [durationMs]);

  return (
    <div className="fixed inset-0 z-[27500] pointer-events-none font-mono" aria-hidden>
      {/* The collapsing picture. Everything the player was looking at is
          conceptually inside this box; the black sheet under it is what is
          left when the beam stops. */}
      <div className="absolute inset-0 bg-background" />

      {stage === 'deleting' && (
        <div
          className="absolute inset-0 p-6 text-[11px] leading-relaxed"
          style={{ animation: 'fx-wipe-flicker 0.9s steps(2, end) infinite' }}
        >
          <div className="text-danger tracking-widest mb-2">rm: descending into /</div>
          {removed.map((p) => (
            <div key={p} className="text-muted">
              removed <span className="text-danger">{p}</span>
            </div>
          ))}
          <div className="text-primary">
            <span className="cursor-blink">█</span>
          </div>
        </div>
      )}

      {(stage === 'collapse' || stage === 'dark') && (
        <div
          className="absolute inset-0 bg-primary"
          style={{
            animation: 'fx-crt-collapse 1.1s cubic-bezier(0.7, 0, 0.9, 0.3) forwards',
            transformOrigin: 'center center',
          }}
        />
      )}

      {stage === 'recovery' && (
        <div className="absolute inset-0 flex items-center justify-center fade-in">
          <div className="border-2 border-primary bg-background px-8 py-6 elev-pop text-[12px] leading-relaxed">
            {RECOVERY.map((l, i) => (
              <div
                key={i}
                className={i < 2 ? 'text-danger' : i === 3 ? 'text-primary' : 'text-muted'}
              >
                {l || ' '}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
