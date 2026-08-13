import { useMemo, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { Persistence, type SlotMeta } from '../../engine/Persistence';
import { CloudSync, resolveSync, type RemoteMeta } from '../../engine/CloudSync';
import { ConfirmDialog } from './ConfirmDialog';

// ─────────────────────────────────────────────────────────────────────────────
// Node Transfer — account-free cloud save sync UI (PRD #87).
//
// One panel embedded in both the desktop Settings SESSIONS tab and the mobile
// system menu. Push the active slot to the cloud → get a transfer code; enter a
// code on another device to Pull it. Diverging states never overwrite silently:
// resolveSync compares timestamps and a ConfirmDialog gates any risky overwrite.
//
// Renders NOTHING when cloud sync is disabled (VITE_CLOUD_SYNC_URL unset), so
// local-only builds are unaffected.
// ─────────────────────────────────────────────────────────────────────────────

const LAST_CODE_KEY = 'phantomnode_last_code';

function loadLastCode(): string {
  try {
    return localStorage.getItem(LAST_CODE_KEY) ?? '';
  } catch {
    return '';
  }
}
function saveLastCode(code: string): void {
  try {
    localStorage.setItem(LAST_CODE_KEY, code);
  } catch {
    /* storage unavailable — code is still shown on screen this session */
  }
}

function activeSlotMeta(): SlotMeta | null {
  const id = Persistence.getActiveSlotId();
  if (!id) return null;
  return Persistence.listSlots().find((s) => s.id === id) ?? null;
}

type ConfirmState = {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
} | null;

export function NodeTransferPanel({
  variant = 'desktop',
  onPulled,
}: {
  variant?: 'desktop' | 'mobile';
  onPulled?: () => void;
}) {
  const pushToast = useUIStore((s) => s.pushToast);
  // Subscribed so the push label reflects the live session, and so handlePush
  // can tell a real game apart from the fresh idle menu state (data-loss guard).
  const appScreen = useGameStore((s) => s.appScreen);
  const liveCredits = useGameStore((s) => s.credits);

  const [code, setCode] = useState<string>(() => loadLastCode());
  const [entry, setEntry] = useState<string>(() => loadLastCode());
  const [status, setStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  const enabled = useMemo(() => CloudSync.isEnabled(), []);
  if (!enabled) return null;

  const playing = appScreen === 'playing';

  // What PUSH will actually upload — shown on the button so the player can see
  // it BEFORE clicking. In-game that's the live session; in the menu it's the
  // stored active slot (which we never overwrite from here).
  const pushPreview: { day: number; credits: number } | null = playing
    ? { day: dayFromTick(useGameStore.getState().clock.tick), credits: liveCredits }
    : (() => {
        const m = activeSlotMeta();
        return m ? { day: m.dayCount, credits: m.credits } : null;
      })();

  const flash = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus(''), 3000);
  };

  const compact = variant === 'mobile';

  // ── PUSH ────────────────────────────────────────────────────────────────────
  const doPush = async (targetCode: string, slotId: string) => {
    setBusy(true);
    const res = await CloudSync.push(slotId, targetCode);
    setBusy(false);
    if (res.status === 'ok') {
      setCode(targetCode);
      setEntry(targetCode);
      saveLastCode(targetCode);
      pushToast({ kind: 'success', title: 'PUSHED TO CLOUD', body: targetCode, ttl: 3500 });
      flash('state pushed — carry the code to your other device');
    } else if (res.reason === 'no-slot') {
      flash('no active session to push');
    } else {
      flash(`push failed — ${res.message ?? 'network error'}`);
    }
  };

  const handlePush = async () => {
    SoundEngine.uiClick();
    // Capture live progress into the active slot ONLY while a game is actually
    // running. From the menu the live stores are a FRESH idle session (Day 1),
    // so calling save() there would overwrite the last-active slot with that
    // fresh state — a data-loss footgun. In the menu we push the stored active
    // slot untouched instead.
    if (playing) Persistence.save();
    const slotId = Persistence.getActiveSlotId();
    if (!slotId) {
      flash('no save to push — load or start a session first');
      return;
    }
    const targetCode = code || CloudSync.generateCode();
    const local = activeSlotMeta();

    // Peek before overwriting: warn if the cloud copy is newer than local.
    setBusy(true);
    const peek = await CloudSync.peek(targetCode);
    setBusy(false);
    if (peek.status === 'error') {
      flash(`cloud unreachable — ${peek.message ?? 'network error'}`);
      return;
    }
    const remote: RemoteMeta | null = peek.status === 'ok' ? peek.meta : null;
    if (resolveSync(local, remote) === 'pull-newer' && remote) {
      setConfirm({
        title: 'CLOUD IS NEWER',
        body: (
          <>
            The cloud save under this code (
            <span className="text-primary">{fmtMeta(remote)}</span>) is newer than
            your local session (<span className="text-primary">{fmtMeta(local)}</span>).
            Pushing will overwrite it. Continue?
          </>
        ),
        confirmLabel: 'OVERWRITE CLOUD',
        onConfirm: () => {
          setConfirm(null);
          void doPush(targetCode, slotId);
        },
      });
      return;
    }
    void doPush(targetCode, slotId);
  };

  // ── PULL ────────────────────────────────────────────────────────────────────
  const doPull = async (targetCode: string) => {
    setBusy(true);
    const res = await CloudSync.pull(targetCode);
    setBusy(false);
    if (res.status === 'ok') {
      setCode(targetCode);
      saveLastCode(targetCode);
      pushToast({ kind: 'success', title: 'PULLED FROM CLOUD', body: res.meta.name, ttl: 3500 });
      // Drop into play on the freshly-loaded slot and let the parent close.
      useGameStore.getState().setAppScreen('playing');
      onPulled?.();
    } else if (res.status === 'not-found') {
      flash('unknown code — check it and try again');
    } else if (res.reason === 'import') {
      flash('pull failed — corrupt cloud data');
    } else {
      flash(`pull failed — ${res.message ?? 'network error'}`);
    }
  };

  const handlePull = async () => {
    SoundEngine.uiClick();
    const targetCode = entry.trim().toUpperCase();
    if (!targetCode) {
      flash('enter a transfer code first');
      return;
    }
    const local = activeSlotMeta();

    setBusy(true);
    const peek = await CloudSync.peek(targetCode);
    setBusy(false);
    if (peek.status === 'not-found') {
      flash('unknown code — check it and try again');
      return;
    }
    if (peek.status === 'error') {
      flash(`cloud unreachable — ${peek.message ?? 'network error'}`);
      return;
    }
    // Warn if the local session is newer than what we are about to load.
    if (resolveSync(local, peek.meta) === 'local-newer' && local) {
      setConfirm({
        title: 'LOCAL IS NEWER',
        body: (
          <>
            Your current session (<span className="text-primary">{fmtMeta(local)}</span>)
            is newer than the cloud save (
            <span className="text-primary">{fmtMeta(peek.meta)}</span>). Pulling loads
            the older cloud copy into a new slot. Continue?
          </>
        ),
        confirmLabel: 'PULL ANYWAY',
        onConfirm: () => {
          setConfirm(null);
          void doPull(targetCode);
        },
      });
      return;
    }
    void doPull(targetCode);
  };

  const handleCopy = async () => {
    if (!code) return;
    SoundEngine.uiClick();
    try {
      await navigator.clipboard?.writeText(code);
      flash('code copied');
    } catch {
      flash('copy blocked — select the code manually');
    }
  };

  return (
    <div className={compact ? 'border border-border' : 'p-4 border-t border-border bg-surface'}>
      <div className={compact ? 'p-3' : ''}>
        <div className="type-micro text-accent tracking-[0.3em] mb-2">
          // NODE TRANSFER · CROSS-DEVICE
        </div>

        {/* PUSH */}
        <button
          type="button"
          onClick={handlePush}
          disabled={busy}
          className="w-full py-2 border border-accent text-accent type-micro tracking-widest hover:bg-accent hover:text-background transition-colors disabled:opacity-40"
        >
          {busy
            ? 'WORKING…'
            : pushPreview
              ? `${code ? 'UPDATE' : 'PUSH'} · DAY ${pushPreview.day} · ¢${pushPreview.credits.toLocaleString()}`
              : code
                ? 'PUSH UPDATE TO CLOUD'
                : 'PUSH TO CLOUD'}
        </button>
        {!playing && pushPreview && (
          <div className="mt-1 type-micro text-muted tracking-widest">
            // pushing your last saved slot · load it to push live progress
          </div>
        )}

        {code && (
          <div className="mt-2 flex items-stretch gap-px border border-border bg-border">
            <div className="flex-1 bg-background px-3 py-2 type-data text-primary tracking-[0.2em] truncate">
              {code}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 bg-surface text-muted type-micro tracking-widest hover:text-primary hover:bg-primary-ghost transition-colors"
            >
              COPY
            </button>
          </div>
        )}

        {/* PULL */}
        <div className="mt-3 flex items-stretch gap-px border border-border bg-border">
          <input
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handlePull();
            }}
            placeholder="PHNT-XXXX-XXXX-XXXX"
            spellCheck={false}
            autoCapitalize="characters"
            className="flex-1 min-w-0 bg-background px-3 py-2 type-data text-primary tracking-[0.15em] placeholder:text-muted placeholder:tracking-normal outline-hidden uppercase"
            aria-label="Transfer code"
          />
          <button
            type="button"
            onClick={handlePull}
            disabled={busy || !entry.trim()}
            className="px-3 bg-surface text-accent type-micro tracking-widest hover:bg-accent hover:text-background transition-colors disabled:opacity-40"
          >
            PULL
          </button>
        </div>

        <div className="mt-2 type-micro tracking-widest min-h-[1.1rem]">
          {status ? (
            <span className="text-primary">// {status}</span>
          ) : (
            <span className="text-muted">
              // push here, pull the code on another device
            </span>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={confirm?.confirmLabel}
        danger
        onConfirm={() => confirm?.onConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function fmtMeta(m: { credits: number; rating: number } | RemoteMeta | SlotMeta | null): string {
  if (!m) return 'none';
  const day = 'dayCount' in m ? m.dayCount : dayFromTick((m as RemoteMeta).tick);
  return `DAY ${day} · ¢${m.credits.toLocaleString()} · RTG ${m.rating}`;
}

const MINUTES_PER_DAY = 60 * 24;
function dayFromTick(tick: number): number {
  return Math.max(1, Math.floor(tick / MINUTES_PER_DAY));
}
