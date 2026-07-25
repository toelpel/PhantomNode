import { useEffect, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { usePlayerStore } from '../../store/playerStore';
import { useGameStore } from '../../store/gameStore';
import { getServerById } from '../../data/servers';
import { SoundEngine } from '../../engine/SoundEngine';
import { PhishingEngine, CREDENTIAL_ROTATE_TICKS } from '../../engine/PhishingEngine';
import { ownerIdentityFor } from '../../engine/IdentityEngine';
import type {
  PhishChannel,
  PhishImpersonate,
  PhishPretext,
  PhishUrgency,
} from '../../types/phishing';

/** Stable seed so a given server always faces the same mark. */
const PHISH_SEED = 'phish-v1';
/** How long a burned pretext stays flagged on a target's org. */
const BURN_TICKS = 300;

const PRETEXTS: Array<{ id: PhishPretext; label: string; blurb: string }> = [
  { id: 'it_support', label: 'IT Support reset', blurb: 'account re-verification' },
  { id: 'vendor_invoice', label: 'Vendor invoice', blurb: 'overdue payment, PO attached' },
  { id: 'exec_request', label: 'Exec request', blurb: 'the CEO needs this, quietly' },
  { id: 'recruiter', label: 'Recruiter outreach', blurb: 'a role that fits you' },
];
const CHANNELS: Array<{ id: PhishChannel; label: string }> = [
  { id: 'email', label: 'Email' },
  { id: 'voip', label: 'Phone (VoIP)' },
  { id: 'sms', label: 'SMS' },
];
const URGENCIES: Array<{ id: PhishUrgency; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'med', label: 'Medium' },
  { id: 'high', label: 'High' },
];
const IMPERSONATES: Array<{ id: PhishImpersonate; label: string }> = [
  { id: 'internal_it', label: 'Internal IT' },
  { id: 'finance', label: 'Finance dept' },
  { id: 'ceo_office', label: 'CEO office' },
  { id: 'recruiter_ext', label: 'External recruiter' },
  { id: 'vendor', label: 'Known vendor' },
];

/**
 * Social-engineering minigame (S2). Reachable from a target in the NetMap
 * before any hack — NOT trace-timed, so no trace bar. Read the mark's role +
 * tells, then compose a lure from four dimensions (pretext / channel / urgency /
 * impersonated sender). A coherent, well-matched lure yields a credential that
 * pre-solves that server's auth phase; a poor one raises heat.
 */
export function Phishing() {
  const targetId = useUIStore((s) => s.phishingTargetId);
  const close = useUIStore((s) => s.closePhishing);
  const socialMastery = usePlayerStore((s) => s.mastery.social_engineering);
  const pretextFlags = usePlayerStore((s) => s.pretextFlags);
  const [openedTick] = useState(() => useGameStore.getState().clock.tick);
  const [pretext, setPretext] = useState<PhishPretext | null>(null);
  const [channel, setChannel] = useState<PhishChannel | null>(null);
  const [urgency, setUrgency] = useState<PhishUrgency | null>(null);
  const [impersonate, setImpersonate] = useState<PhishImpersonate | null>(null);
  const [resolved, setResolved] = useState<null | { ok: boolean; line: string }>(
    null,
  );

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
  // Carrier intel: a pulled Telecom location trail on this server's maintainer
  // sharpens the lure. Keyed by the maintainer's identityId, so it only helps
  // for the person you actually pulled.
  const maintainer = ownerIdentityFor(server.id);
  const carrierIntel =
    !!maintainer &&
    usePlayerStore
      .getState()
      .capturedIntel.some((r) => r.kind === 'telecom' && r.identityId === maintainer.id);
  const isFlagged = (pt: PhishPretext) =>
    pretextFlags.some(
      (f) => f.serverId === server.id && f.pretext === pt && f.untilTick > openedTick,
    );
  const ready = !!(pretext && channel && urgency && impersonate);

  const send = () => {
    if (!ready || resolved) return;
    const score = PhishingEngine.evaluateLure(
      profile,
      {
        pretext: pretext!,
        channel: channel!,
        urgency: urgency!,
        impersonate: impersonate!,
      },
      isFlagged(pretext!),
      carrierIntel,
    );
    // Social-engineering mastery widens the success band (never guarantees it).
    const outcome = PhishingEngine.outcomeFor(score, socialMastery);
    if (outcome.tier !== 'fail') {
      const full = outcome.tier === 'full';
      // The credential is warm now but the maintainer rotates it if you sit on
      // it — phished intel is the sharpest read, and the most perishable.
      usePlayerStore.getState().addCredential({
        serverId: server.id,
        quality: outcome.quality,
        rotatesAtTick: useGameStore.getState().clock.tick + CREDENTIAL_ROTATE_TICKS,
      });
      // Hand-played success builds mastery (perfect = a full-tier landing).
      usePlayerStore
        .getState()
        .gainMastery('social_engineering', server.securityLevel, full);
      SoundEngine.phishLand();
      useUIStore.getState().pushToast({
        kind: 'success',
        title: full ? 'LURE LANDED · FULL' : 'LURE LANDED · PARTIAL',
        body: full
          ? `${profile.mark} bit hard. Full credentials for ${server.name} — auth will fall.`
          : `${profile.mark} half-bit. Partial credentials for ${server.name} — auth will be easier, not free.`,
        ttl: 5000,
      });
      useGameStore.getState().resolvePhish(server.id, outcome.tier);
      setResolved({
        ok: true,
        line: full
          ? `${profile.mark} handed over full credentials.`
          : `${profile.mark} let slip a partial foothold.`,
      });
    } else {
      const heat = 6 + Math.round(profile.wariness * 8);
      usePlayerStore.getState().addHeat(heat);
      // Approach-burn: this pretext is now on the org's guard list for a while.
      usePlayerStore
        .getState()
        .flagPretext(
          server.id,
          pretext!,
          useGameStore.getState().clock.tick + BURN_TICKS,
        );
      SoundEngine.phishBounce();
      useUIStore.getState().pushToast({
        kind: 'warning',
        title: 'LURE BOUNCED',
        body: `${profile.mark} reported the attempt. Heat +${heat}.`,
        ttl: 5000,
      });
      useGameStore.getState().resolvePhish(server.id, 'fail');
      setResolved({ ok: false, line: `${profile.mark} didn't bite — and flagged it.` });
    }
  };

  return (
    <div className="fixed inset-0 z-[14000] flex items-center justify-center font-mono">
      <div className="absolute inset-0 bg-background/85 backdrop-blur-md" onClick={close} />
      <div className="relative z-10 w-[660px] max-w-[94vw] border border-accent/50 bg-surface/95 p-6">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <div className="text-accent text-xs tracking-[0.4em]">SOCIAL ENGINEERING</div>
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

        {/* Dossier — role hints the pretext; tells hint channel + urgency. */}
        <div className="border border-border bg-background p-3 mb-4 text-[11px]">
          <div>
            <span className="text-muted">mark:</span>{' '}
            <span className="text-primary">{profile.mark}</span>
            <span className="text-muted ml-3">role:</span>{' '}
            <span className="text-accent">{profile.role}</span>
            <span className="text-muted ml-3">wariness:</span>{' '}
            <span className={profile.wariness > 0.6 ? 'text-danger' : 'text-muted'}>
              {Math.round(profile.wariness * 100)}%
            </span>
          </div>
          <ul className="mt-1 text-[10px] text-muted italic">
            {profile.tells.map((t) => (
              <li key={t}>· {t}</li>
            ))}
          </ul>
          {socialMastery > 0 && (
            <div className="mt-1 text-[10px] text-primary">
              social read: sharp — mastery {Math.round(socialMastery)}/100 widens
              your margin
            </div>
          )}
          {carrierIntel && (
            <div className="mt-1 text-[10px]" style={{ color: '#4ad9c0' }}>
              ☎ carrier intel held — you have their number and movements; the lure
              lands harder
            </div>
          )}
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
            <Group label="PRETEXT">
              {PRETEXTS.map((p) => (
                <Choice
                  key={p.id}
                  selected={pretext === p.id}
                  onClick={() => {
                    SoundEngine.keyThock();
                    setPretext(p.id);
                  }}
                  title={
                    isFlagged(p.id)
                      ? 'burned — this org flagged this pretext recently'
                      : p.blurb
                  }
                >
                  {p.label}
                  {isFlagged(p.id) && (
                    <span className="text-danger"> ⚠ burned</span>
                  )}
                </Choice>
              ))}
            </Group>
            <Group label="IMPERSONATE (who it's from)">
              {IMPERSONATES.map((p) => (
                <Choice
                  key={p.id}
                  selected={impersonate === p.id}
                  onClick={() => {
                    SoundEngine.keyThock();
                    setImpersonate(p.id);
                  }}
                >
                  {p.label}
                </Choice>
              ))}
            </Group>
            <Group label="CHANNEL">
              {CHANNELS.map((p) => (
                <Choice
                  key={p.id}
                  selected={channel === p.id}
                  onClick={() => {
                    SoundEngine.keyThock();
                    setChannel(p.id);
                  }}
                >
                  {p.label}
                </Choice>
              ))}
            </Group>
            <Group label="URGENCY">
              {URGENCIES.map((p) => (
                <Choice
                  key={p.id}
                  selected={urgency === p.id}
                  onClick={() => {
                    SoundEngine.keyThock();
                    setUrgency(p.id);
                  }}
                >
                  {p.label}
                </Choice>
              ))}
            </Group>

            {alreadyHeld && (
              <div className="text-[10px] text-primary/70 italic mt-2">
                you already hold credentials for this server — a fresh lure will
                overwrite them.
              </div>
            )}

            <div className="flex items-center justify-between mt-3">
              <span className="text-[9px] text-muted italic tracking-widest">
                match the tells · keep the sender coherent · poor lure = heat
              </span>
              <button
                type="button"
                onClick={send}
                disabled={!ready}
                className={[
                  'px-6 py-2 border text-[11px] tracking-[0.3em]',
                  ready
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

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2">
      <div className="text-[9px] tracking-[0.3em] text-muted mb-1">{label}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Choice({
  selected,
  onClick,
  title,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={[
        'px-2.5 py-1 border text-[10px] tracking-widest',
        selected
          ? 'border-accent text-accent bg-background'
          : 'border-border text-muted hover:border-accent hover:text-accent',
      ].join(' ')}
    >
      {children}
    </button>
  );
}
