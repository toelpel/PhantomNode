import { useMemo, useState } from 'react';
import { trackById } from '../../../engine/MusicLibrary';
import { useGameStore } from '../../../store/gameStore';
import { usePlayerStore } from '../../../store/playerStore';
import { SoundEngine } from '../../../engine/SoundEngine';
import { FactionEmblem } from '../../ui/Sigil';
import type { Faction, MailItem } from '../../../types/game';
import { MobileView } from '../MobileView';

const isEmblemFaction = (f: Faction): f is 'helix' | 'vance' =>
  f === 'helix' || f === 'vance';

const FACTION_COLOR: Record<Faction, string> = {
  helix: 'text-helix',
  vance: 'text-vance',
  independent: 'text-primary',
  neutral: 'text-muted',
};

type Folder = 'inbox' | 'sent' | 'archive';
const FOLDERS: Folder[] = ['inbox', 'sent', 'archive'];
const FOLDER_LABEL: Record<Folder, string> = {
  inbox: 'INBOX',
  sent: 'SENT',
  archive: 'ARCH',
};

/**
 * Full-screen mobile mail. A list→detail flow (tap a message to open it, back
 * to return) instead of the desktop split-pane, driving the same store actions:
 * markMailRead / archive / delete / sendReply. Payload delivery (reply with a
 * vault asset attached) completes steal_file/trace/plant contracts — the M1
 * loop — end to end from the phone.
 */
export function MailView() {
  const mail = useGameStore((s) => s.mail);
  const markMailRead = useGameStore((s) => s.markMailRead);
  const archiveMail = useGameStore((s) => s.archiveMail);
  const unarchiveMail = useGameStore((s) => s.unarchiveMail);
  const deleteMail = useGameStore((s) => s.deleteMail);
  const sendReply = useGameStore((s) => s.sendReply);
  const handle = useGameStore((s) => s.identity.handle);
  const vault = usePlayerStore((s) => s.vault);

  const [folder, setFolder] = useState<Folder>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [pickedAssetId, setPickedAssetId] = useState<string | null>(null);

  const inbox = useMemo(
    () => mail.filter((m) => !m.outgoing && !m.archived),
    [mail],
  );
  const sent = useMemo(() => mail.filter((m) => m.outgoing), [mail]);
  const archive = useMemo(
    () => mail.filter((m) => !m.outgoing && m.archived),
    [mail],
  );
  const visible: MailItem[] =
    folder === 'inbox' ? inbox : folder === 'sent' ? sent : archive;
  const unreadCount = inbox.filter((m) => !m.read).length;

  const selected = selectedId
    ? visible.find((m) => m.id === selectedId) ?? null
    : null;

  const attachableAssets = useMemo(
    () => vault.filter((a) => !a.sold && !a.delivered),
    [vault],
  );

  const openMail = (id: string) => {
    SoundEngine.uiClick();
    setSelectedId(id);
    setComposing(false);
    setPickedAssetId(null);
    if (folder !== 'sent') markMailRead(id);
  };

  const back = () => {
    SoundEngine.uiClick();
    setSelectedId(null);
    setComposing(false);
    setPickedAssetId(null);
  };

  const switchFolder = (f: Folder) => {
    if (f === folder) return;
    SoundEngine.uiClick();
    setFolder(f);
    setSelectedId(null);
    setComposing(false);
    setPickedAssetId(null);
  };

  const startReply = () => {
    SoundEngine.uiClick();
    setComposing(true);
    if (selected) {
      const match = attachableAssets.find(
        (a) => a.forMissionId === selected.missionId,
      );
      setPickedAssetId(match?.id ?? null);
    }
  };

  const send = () => {
    if (!selected || !pickedAssetId) return;
    const result = sendReply(selected.id, pickedAssetId);
    setComposing(false);
    setPickedAssetId(null);
    if (result.ok) SoundEngine.missionComplete();
    else if (result.reason === 'wrong_payload') SoundEngine.traceWarning();
  };

  // ── Detail view ───────────────────────────────────────────────────────────
  if (selected) {
    return (
      <MobileView
        title={folder === 'sent' ? 'MESSAGE · SENT' : 'MESSAGE'}
        right={
          <button
            type="button"
            onClick={back}
            className="tap h-7 px-2 -mr-1 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
          >
            ‹ BACK
          </button>
        }
      >
        <div className="border-b border-border pb-3 mb-3">
          <div className="flex items-center gap-2 mb-1">
            {isEmblemFaction(selected.faction) && (
              <FactionEmblem faction={selected.faction} size={18} />
            )}
            <span className={`type-data ${FACTION_COLOR[selected.faction]}`}>
              {selected.outgoing
                ? `${handle} → ${selected.to ?? '?'}`
                : selected.from}
            </span>
            <span className="type-micro text-muted ml-auto">
              t{selected.timestamp}
            </span>
          </div>
          <div className="text-primary type-body tracking-wider">
            {selected.subject}
          </div>
          {selected.attachmentFilename && (
            <div className="type-micro text-accent mt-1">
              ⌘ attached: {selected.attachmentFilename}
            </div>
          )}
          {selected.attachmentTrackId && (
            <div className="text-[10px] text-primary mt-1">
              ♫ release attached: {trackById(selected.attachmentTrackId)?.title ?? selected.attachmentTrackId}
              <span className="text-muted"> — saved to tracker.exe</span>
            </div>
          )}
          {selected.attachmentBoard && (
            <div className="text-[10px] text-[#e0a020] mt-1">
              ⌂ hardware attached: PHANTOM DEBUG BOARD
              <span className="text-muted"> — installed itself</span>
            </div>
          )}
        </div>

        <pre className="text-text whitespace-pre-wrap font-mono type-body leading-relaxed mb-4">
          {selected.body}
        </pre>

        {selected.delivered && (
          <div className="border border-primary text-primary type-micro tracking-widest px-3 h-10 flex items-center mb-3">
            DELIVERED ✓
          </div>
        )}

        {composing ? (
          <ReplyCompose
            requestSubject={selected.subject}
            to={selected.from}
            attachables={attachableAssets}
            pickedAssetId={pickedAssetId}
            onPick={setPickedAssetId}
            onCancel={() => {
              SoundEngine.uiClick();
              setComposing(false);
              setPickedAssetId(null);
            }}
            onSend={send}
          />
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            {selected.expectsDelivery && !selected.delivered && (
              <button
                type="button"
                onClick={startReply}
                className="tap h-11 px-5 border border-vance text-vance type-micro tracking-widest active:bg-vance active:text-background"
              >
                REPLY ✉
              </button>
            )}
            {folder === 'inbox' && (
              <button
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  archiveMail(selected.id);
                  back();
                }}
                className="tap h-11 px-4 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
              >
                ARCHIVE
              </button>
            )}
            {folder === 'archive' && (
              <button
                type="button"
                onClick={() => {
                  SoundEngine.uiClick();
                  unarchiveMail(selected.id);
                  back();
                }}
                className="tap h-11 px-4 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
              >
                RESTORE
              </button>
            )}
            {(() => {
              // Employer's [AWAITING PAYLOAD] mail is the reply channel for
              // the contract — carries the target line and is the only mail
              // sendReply will accept. Deleting it strands the mission.
              const locked =
                selected.expectsDelivery && !selected.delivered;
              return (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    if (locked) return;
                    SoundEngine.keyThock();
                    deleteMail(selected.id);
                    back();
                  }}
                  title={
                    locked
                      ? 'Reply channel for an open contract — ARCHIVE instead.'
                      : undefined
                  }
                  className={[
                    'tap h-11 px-4 border type-micro tracking-widest',
                    locked
                      ? 'border-border/40 text-muted/40'
                      : 'border-border text-muted active:text-danger active:border-danger',
                  ].join(' ')}
                >
                  DELETE
                </button>
              );
            })()}
          </div>
        )}
      </MobileView>
    );
  }

  // ── List view ─────────────────────────────────────────────────────────────
  return (
    <MobileView
      title="MAIL"
      padded={false}
      right={
        unreadCount > 0 ? (
          <span className="type-micro text-accent tracking-wider">
            {unreadCount} UNREAD
          </span>
        ) : undefined
      }
    >
      <div className="flex border-b border-border sticky top-0 bg-background z-10">
        {FOLDERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => switchFolder(f)}
            className={[
              'tap flex-1 h-10 type-micro tracking-[0.2em] border-b-2 transition-colors',
              folder === f
                ? 'border-primary text-primary'
                : 'border-transparent text-muted active:text-primary',
            ].join(' ')}
          >
            {FOLDER_LABEL[f]}
            {f === 'inbox' && unreadCount > 0 && (
              <span className="ml-1 text-accent">{unreadCount}</span>
            )}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="text-muted italic type-body p-6 text-center">
          {folder === 'inbox'
            ? 'Inbox empty.'
            : folder === 'sent'
              ? 'No outgoing mail.'
              : 'Archive empty.'}
        </div>
      ) : (
        <div>
          {visible.map((m) => {
            const needsReply = m.expectsDelivery && !m.delivered;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => openMail(m.id)}
                className={[
                  'tap block w-full text-left px-3 py-3 border-b border-border border-l-2 active:bg-surface',
                  needsReply
                    ? 'border-l-vance'
                    : m.read || m.outgoing
                      ? 'border-l-transparent'
                      : 'border-l-accent',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span
                    className={[
                      'type-micro truncate',
                      m.read || m.outgoing ? 'text-muted' : 'text-accent',
                    ].join(' ')}
                  >
                    {m.outgoing ? `→ ${m.to ?? '?'}` : m.from}
                  </span>
                  {needsReply && (
                    <span className="type-micro tracking-[0.2em] text-vance shrink-0">
                      REPLY
                    </span>
                  )}
                  {m.delivered && (
                    <span className="type-micro text-primary shrink-0">✓</span>
                  )}
                </div>
                <div className="type-body text-text truncate font-semibold">
                  {m.subject}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </MobileView>
  );
}

function ReplyCompose({
  requestSubject,
  to,
  attachables,
  pickedAssetId,
  onPick,
  onCancel,
  onSend,
}: {
  requestSubject: string;
  to: string;
  attachables: ReturnType<typeof usePlayerStore.getState>['vault'];
  pickedAssetId: string | null;
  onPick: (id: string | null) => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const replySubject = `RE: ${requestSubject.replace(/^\[AWAITING PAYLOAD\] /, '')}`;
  return (
    <div className="border border-vance bg-background p-3">
      <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
        <span className="type-micro tracking-[0.2em] text-vance">
          COMPOSE REPLY
        </span>
        <span className="type-micro text-muted">to: {to}</span>
      </div>
      <div className="type-body text-primary mb-3 tracking-wider">
        {replySubject}
      </div>

      <div className="type-micro tracking-widest text-muted mb-1">
        ⌘ ATTACH PAYLOAD
      </div>
      <div className="border border-border mb-3">
        {attachables.length === 0 ? (
          <div className="p-3 text-muted italic type-micro">
            Vault has nothing attachable. Hack the right target first.
          </div>
        ) : (
          attachables.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onPick(a.id === pickedAssetId ? null : a.id)}
              className={[
                'tap block w-full text-left px-3 py-2.5 border-l-2 border-b border-border last:border-b-0 active:bg-surface',
                a.id === pickedAssetId
                  ? 'border-l-vance bg-surface text-vance'
                  : 'border-l-transparent text-muted',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="type-micro truncate">{a.filename}</span>
                <span className="type-micro text-muted whitespace-nowrap">
                  ¢{a.saleValue}
                </span>
              </div>
              <div className="type-micro text-muted truncate">
                from {a.sourceServerName} · t{a.acquiredTick}
              </div>
            </button>
          ))
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="tap flex-1 h-11 border border-border text-muted type-micro tracking-widest active:text-primary active:border-primary"
        >
          CANCEL
        </button>
        <button
          type="button"
          onClick={onSend}
          disabled={!pickedAssetId}
          className="tap flex-1 h-11 border border-vance text-vance type-micro tracking-widest active:bg-vance active:text-background disabled:opacity-30"
        >
          SEND ▶
        </button>
      </div>
    </div>
  );
}
