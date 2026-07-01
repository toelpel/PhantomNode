import { useEffect, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { usePlayerStore } from '../../store/playerStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { PhishingEngine } from '../../engine/PhishingEngine';
import type { PhishPretext } from '../../types/phishing';

/** Stable seed so a given server always faces the same mark. */
const PHISH_SEED = 'phish-v1';

const PRETEXTS: Array<{ id: PhishPretext; label: string; blurb: string }> = [
  { id: 'it_support', label: 'IT Support reset', blurb: '"your account needs re-verification"' },
  { id: 'vendor_invoice', label: 'Vendor invoice', blurb: '"overdue payment, PO attached"' },
  { id: 'exec_request', label: 'Exec request', blurb: '"the CEO needs this now, quietly"' },
  { id: 'recruiter', label: 'Recruiter outreach', blurb: '"a role that fits your profile"' },
];

/**
 * Social-engineering minigame (S1). Reachable from a target in the NetMap
 * before any hack — it is NOT trace-timed, so there is no trace bar. Read the
 * mark's role, pick the pretext that fits, and send. A convincing lure yields
 * a credential that pre-solves that server's auth phase; a poor one raises heat.
 */
export function Phishing() {
  const targetId = useUIStore((s) => s.phishingTargetId);
  const close = useUIStore((s) => s.closePhishing);
  const [pretext, setPretext] = useState<PhishPretext | null>(null);
  const [resolved, setResolved] = useState<null | {
    ok: boolean;
    line: string;
  }>(null);

  // Esc closes the overlay (Desktop yields Esc to us while we're open).
  useEffect(() => {
    if (!targetId) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [targetId, close]);

  if (!targetId) return null;
  const server = getServerById(targetId);
  if (!server) return null;

  const profile = PhishingEngine.profileFor(server, PHISH_SEED);
  const alreadyHeld = !!usePlayerStore.getState().credentialFor(server.id);

  const send = () => {
    if (!pretext || resolved) return;
    const score = PhishingEngine.evaluateLure(profile, { pretext });
    const outcome = PhishingEngine.outcomeFor(score);
    if (outcome.tier !== 'fail') {
      usePlayerStore.getState().addCredential({
        serverId: server.id,
        quality: outcome.quality,
      });
      SoundEngine.phishLand();
      useUIStore.getState().pushToast({
        kind: 'success',
        title: 'LURE LANDED',
        body: `${profile.mark} bit. Credentials for ${server.name} are yours — auth will fall.`,
        ttl: 5000,
      });
      setResolved({ ok: true, line: `${profile.mark} handed over their credentials.` });
    } else {
      const heat = 6 + Math.round(profile.wariness * 8);
      usePlayerStore.getState().addHeat(heat);
      SoundEngine.phishBounce();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'LURE BOUNCED',
        body: `${profile.mark} reported the attempt. Heat +${heat}.`,
        ttl: 5000,
      });
      setResolved({ ok: false, line: `${profile.mark} didn't bite — and flagged it.` });
    }
  };

  return (
    <div className="fixed inset-0 z-[14000] flex items-center justify-center font-mono">
      <div
        className="absolute inset-0 bg-background/85 backdrop-blur-md"
        onClick={close}
      />
      <div className="relative z-10 w-[620px] max-w-[92vw] border border-accent/50 bg-surface/95 p-6">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <div className="text-accent text-xs tracking-[0.4em]">
              SOCIAL ENGINEERING
            </div>
            <div className="text-muted text-[11px] tracking-widest mt-1">
              mark at <span className="text-primary">{server.name}</span> ·{' '}
              <span className="text-accent">{server.ip}</span> · no trace — you're
              working a person
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            className="text-muted hover:text-danger text-xs tracking-widest border border-border px-2 py-0.5"
          >
            ✕ ESC
          </button>
        </div>

        {/* The mark's dossier — the role is the clue to the right pretext. */}
        <div className="border border-border bg-background p-3 mb-4 text-[11px]">
          <div>
            <span className="text-muted">mark:</span>{' '}
            <span className="text-primary">{profile.mark}</span>
          </div>
          <div>
            <span className="text-muted">role:</span>{' '}
            <span className="text-accent">{profile.role}</span>
          </div>
          <div className="text-muted text-[10px] mt-1 italic">
            wariness {Math.round(profile.wariness * 100)}% — match the pretext to
            their role.
          </div>
        </div>

        {resolved ? (
          <div className="text-center py-4">
            <div
              className={
                resolved.ok
                  ? 'text-primary text-sm tracking-[0.3em] glow-text-green'
                  : 'text-danger text-sm tracking-[0.3em] glow-text-red'
              }
            >
              {resolved.ok ? 'LURE LANDED' : 'LURE BOUNCED'}
            </div>
            <div className="text-muted text-[11px] mt-2">{resolved.line}</div>
            <button
              type="button"
              onClick={close}
              className="mt-5 px-6 py-2 border border-primary text-primary hover:bg-primary hover:text-background text-[11px] tracking-[0.3em]"
            >
              [ DONE ]
            </button>
          </div>
        ) : (
          <>
            <div className="text-[10px] tracking-[0.3em] text-muted mb-2">
              CHOOSE YOUR PRETEXT
            </div>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {PRETEXTS.map((p) => {
                const sel = pretext === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      SoundEngine.uiClick();
                      setPretext(p.id);
                    }}
                    className={[
                      'text-left px-3 py-2 border text-[11px]',
                      sel
                        ? 'border-accent text-accent bg-background'
                        : 'border-border text-muted hover:border-accent hover:text-accent',
                    ].join(' ')}
                  >
                    <div className="tracking-widest">{p.label}</div>
                    <div className="text-[9px] text-muted italic">{p.blurb}</div>
                  </button>
                );
              })}
            </div>

            {alreadyHeld && (
              <div className="text-[10px] text-primary/70 italic mb-2">
                you already hold credentials for this server — a fresh lure will
                overwrite them.
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-[9px] text-muted italic tracking-widest">
                a poor lure raises heat · a good one bypasses auth
              </span>
              <button
                type="button"
                onClick={send}
                disabled={!pretext}
                className={[
                  'px-6 py-2 border text-[11px] tracking-[0.3em]',
                  pretext
                    ? 'border-primary text-primary hover:bg-primary hover:text-background'
                    : 'border-border text-muted',
                ].join(' ')}
              >
                [ SEND LURE ]
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
