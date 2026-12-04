import { useEffect, useMemo, useState } from 'react';
import { trackById } from '../../engine/MusicLibrary';
import { useGameStore } from '../../store/gameStore';
import { usePlayerStore } from '../../store/playerStore';
import { useUIStore } from '../../store/uiStore';
import { SoundEngine } from '../../engine/SoundEngine';
import { FactionEmblem } from '../ui/Sigil';
import type { Faction, MailItem } from '../../types/game';

const isEmblemFaction = (f: Faction): f is 'helix' | 'vance' =>
  f === 'helix' || f === 'vance';

const FACTION_COLOR: Record<Faction, string> = {
  helix: 'text-helix',
  vance: 'text-vance',
  independent: 'text-primary',
  neutral: 'text-muted',
};

type Folder = 'inbox' | 'sent' | 'archive';

const FOLDER_LABEL: Record<Folder, string> = {
  inbox: 'INBOX',
  sent: 'SENT',
  archive: 'ARCH',
};

export function MailClient() {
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
  const awaitingCount = inbox.filter(
    (m) => m.expectsDelivery && !m.delivered,
  ).length;

  const selected =
    visible.find((m) => m.id === selectedId) ?? visible[0] ?? null;

  // Only un-delivered, un-sold assets can be attached.
  const attachableAssets = useMemo(
    () => vault.filter((a) => !a.sold && !a.delivered),
    [vault],
  );

  // A contract card's [DELIVER] asked for this mission's reply. Adopted during
  // render (the documented pattern for state derived from an outside request)
  // rather than in an effect, so the composer is there on the first paint; the
  // effect below only clears the one-shot so reopening Mail later starts clean.
  const deliveryRequest = useUIStore((s) => s.deliveryRequest);
  const clearDeliveryRequest = useUIStore((s) => s.clearDeliveryRequest);
  const [handledNonce, setHandledNonce] = useState(0);
  if (deliveryRequest && deliveryRequest.nonce !== handledNonce) {
    setHandledNonce(deliveryRequest.nonce);
    const req = inbox.find(
      (m) =>
        m.missionId === deliveryRequest.missionId &&
        m.expectsDelivery &&
        !m.delivered,
    );
    if (req) {
      setFolder('inbox');
      setSelectedId(req.id);
      setComposing(true);
      setPickedAssetId(
        attachableAssets.find((a) => a.forMissionId === req.missionId)?.id ?? null,
      );
    }
  }
  useEffect(() => {
    if (!deliveryRequest) return;
    clearDeliveryRequest();
    const req = useGameStore
      .getState()
      .mail.find(
        (m) => m.missionId === deliveryRequest.missionId && m.expectsDelivery,
      );
    if (req && !req.read) markMailRead(req.id);
  }, [deliveryRequest, clearDeliveryRequest, markMailRead]);

  const handleSelect = (id: string) => {
    SoundEngine.uiClick();
    setSelectedId(id);
    setComposing(false);
    setPickedAssetId(null);
    if (folder !== 'sent') markMailRead(id);
  };

  const pickNextAfter = (id: string): string | null => {
    const idx = visible.findIndex((m) => m.id === id);
    if (idx < 0) return null;
    const next = visible[idx + 1] ?? visible[idx - 1];
    return next ? next.id : null;
  };

  const handleArchive = () => {
    if (!selected) return;
    SoundEngine.uiClick();
    const next = pickNextAfter(selected.id);
    archiveMail(selected.id);
    setSelectedId(next);
  };

  const handleUnarchive = () => {
    if (!selected) return;
    SoundEngine.uiClick();
    const next = pickNextAfter(selected.id);
    unarchiveMail(selected.id);
    setSelectedId(next);
  };

  const handleDelete = () => {
    if (!selected) return;
    // Employer's [AWAITING PAYLOAD] mail is the reply channel for the
    // contract — carries the target line and is the only mail sendReply
    // will accept. Deleting it strands the mission.
    if (selected.expectsDelivery && !selected.delivered) return;
    SoundEngine.keyThock();
    const next = pickNextAfter(selected.id);
    deleteMail(selected.id);
    setSelectedId(next);
  };

  const handleReply = () => {
    SoundEngine.uiClick();
    setComposing(true);
    // Pre-select the best-matching asset if exactly one obvious candidate.
    if (selected) {
      const match = attachableAssets.find(
        (a) => a.forMissionId === selected.missionId,
      );
      setPickedAssetId(match?.id ?? null);
    }
  };

  const handleCancelCompose = () => {
    SoundEngine.uiClick();
    setComposing(false);
    setPickedAssetId(null);
  };

  const handleSend = () => {
    if (!selected || !pickedAssetId) return;
    const result = sendReply(selected.id, pickedAssetId);
    setComposing(false);
    setPickedAssetId(null);
    if (result.ok) {
      SoundEngine.missionComplete();
      // Selected mail is now `delivered: true` — keep it focused so the
      // player sees the green DELIVERED state.
    } else if (result.reason === 'wrong_payload') {
      SoundEngine.traceWarning();
    }
  };

  const switchFolder = (f: Folder) => {
    if (f === folder) return;
    SoundEngine.uiClick();
    setFolder(f);
    setSelectedId(null);
    setComposing(false);
    setPickedAssetId(null);
  };

  return (
    <div className="font-mono text-xs h-full flex">
      <div className="w-[180px] border-r border-border pr-2 overflow-y-auto flex flex-col">
        <div className="flex border-b border-border mb-2">
          {(['inbox', 'sent', 'archive'] as Folder[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => switchFolder(f)}
              className={[
                'flex-1 px-1 py-1 text-[10px] tracking-[0.15em] border-b-2 transition-colors',
                folder === f
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted hover:text-primary',
              ].join(' ')}
            >
              {FOLDER_LABEL[f]}
              {f === 'inbox' && folder !== 'inbox' && unreadCount > 0 && (
                <span className="ml-1 text-accent">{unreadCount}</span>
              )}
              {f === 'sent' && folder !== 'sent' && sent.length > 0 && (
                <span className="ml-1 text-muted/70">{sent.length}</span>
              )}
              {f === 'archive' &&
                folder !== 'archive' &&
                archive.length > 0 && (
                  <span className="ml-1 text-muted/70">{archive.length}</span>
                )}
            </button>
          ))}
        </div>

        {folder === 'inbox' && awaitingCount > 0 && (
          <div className="px-1 mb-1 text-[10px] text-vance tracking-widest animate-pulse">
            ⌧ {awaitingCount} AWAITING REPLY
          </div>
        )}

        <div className="flex items-center justify-between px-1 mb-1">
          <span className="text-muted text-[10px]">
            {folder === 'inbox'
              ? `${unreadCount}/${inbox.length} unread`
              : folder === 'sent'
                ? `${sent.length} sent`
                : `${archive.length} archived`}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {visible.length === 0 ? (
            <div className="text-muted italic mt-2 px-1">
              {folder === 'inbox'
                ? 'Inbox empty.'
                : folder === 'sent'
                  ? 'No outgoing mail.'
                  : 'Archive empty.'}
            </div>
          ) : (
            visible.map((m) => {
              const needsReply = m.expectsDelivery && !m.delivered;
              const wasDelivered = m.delivered;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelect(m.id)}
                  className={[
                    'block w-full text-left px-1.5 py-1 mb-0.5 border-l-2 transition-colors',
                    m.id === selected?.id
                      ? 'border-primary bg-background text-primary'
                      : needsReply
                        ? 'border-vance text-vance hover:text-primary'
                        : m.read
                          ? 'border-transparent text-muted hover:text-primary'
                          : 'border-accent text-accent hover:text-primary',
                  ].join(' ')}
                >
                  <div className="text-[10px] truncate flex items-center justify-between gap-1">
                    <span className="truncate">
                      {m.outgoing ? `→ ${m.to ?? '?'}` : m.from}
                    </span>
                    {needsReply && (
                      <span className="text-[8px] tracking-[0.2em] text-vance">
                        REPLY
                      </span>
                    )}
                    {wasDelivered && (
                      <span className="text-[8px] tracking-[0.2em] text-primary">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] truncate font-semibold">
                    {m.subject}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="flex-1 pl-3 overflow-y-auto flex flex-col">
        {selected ? (
          <>
            <div className="border-b border-border pb-2 mb-2">
              <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                <span
                  className={`text-[11px] flex items-center gap-2 ${FACTION_COLOR[selected.faction]}`}
                >
                  {isEmblemFaction(selected.faction) && (
                    <FactionEmblem faction={selected.faction} size={20} />
                  )}
                  {selected.outgoing
                    ? `${handle} → ${selected.to ?? '?'}`
                    : selected.from}
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-muted text-[10px]">
                    tick {selected.timestamp}
                  </span>
                  {selected.expectsDelivery && !selected.delivered && !composing && (
                    <button
                      type="button"
                      onClick={handleReply}
                      title="Reply with payload"
                      className="text-[10px] tracking-[0.15em] px-1.5 py-0.5 border border-vance text-vance hover:bg-vance hover:text-background transition-colors"
                    >
                      REPLY ✉
                    </button>
                  )}
                  {selected.delivered && (
                    <span className="text-[10px] tracking-[0.15em] px-1.5 py-0.5 border border-primary text-primary">
                      DELIVERED ✓
                    </span>
                  )}
                  {folder === 'inbox' ? (
                    <button
                      type="button"
                      onClick={handleArchive}
                      title="Move to archive"
                      className="text-[10px] tracking-[0.15em] px-1.5 py-0.5 border border-border text-muted hover:text-primary hover:border-primary transition-colors"
                    >
                      ARCHIVE
                    </button>
                  ) : folder === 'archive' ? (
                    <button
                      type="button"
                      onClick={handleUnarchive}
                      title="Restore to inbox"
                      className="text-[10px] tracking-[0.15em] px-1.5 py-0.5 border border-border text-muted hover:text-primary hover:border-primary transition-colors"
                    >
                      RESTORE
                    </button>
                  ) : null}
                  {(() => {
                    const locked =
                      selected.expectsDelivery && !selected.delivered;
                    return (
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={locked}
                        title={
                          locked
                            ? 'Cannot delete — reply channel for an open contract. ARCHIVE instead.'
                            : 'Delete permanently'
                        }
                        className={[
                          'text-[10px] tracking-[0.15em] px-1.5 py-0.5 border transition-colors',
                          locked
                            ? 'border-border/40 text-muted/40 cursor-not-allowed'
                            : 'border-border text-muted hover:text-danger hover:border-danger',
                        ].join(' ')}
                      >
                        DELETE
                      </button>
                    );
                  })()}
                </div>
              </div>
              <div className="text-primary tracking-widest">
                {selected.subject}
              </div>
              {selected.attachmentFilename && (
                <div className="text-[10px] text-accent mt-1">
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
                <div className="text-[10px] text-vance mt-1">
                  ⌂ hardware attached: PHANTOM DEBUG BOARD
                  <span className="text-muted"> — installed itself</span>
                </div>
              )}
            </div>

            {/* The composer sits ABOVE the body. Below it, in the boot cockpit's
                short mail pane, pressing REPLY appeared to do nothing — the
                button vanished and the composer was a scroll away. */}
            {composing && (
              <ReplyCompose
                requestSubject={selected.subject}
                to={selected.from}
                attachables={attachableAssets}
                pickedAssetId={pickedAssetId}
                onPick={setPickedAssetId}
                onCancel={handleCancelCompose}
                onSend={handleSend}
              />
            )}

            <pre className="text-muted whitespace-pre-wrap font-mono text-[11px] leading-relaxed mb-3">
              {selected.body}
            </pre>
          </>
        ) : (
          <div className="text-muted italic">No message selected.</div>
        )}
      </div>
    </div>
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
    <div className="border border-vance bg-background p-2 mb-3 shrink-0">
      <div className="flex items-center justify-between border-b border-border pb-1 mb-2">
        <span className="text-[10px] tracking-[0.2em] text-vance">
          COMPOSE REPLY
        </span>
        <span className="text-[10px] text-muted truncate">to: {to}</span>
      </div>
      {/* Actions lead the composer rather than trail it: under the attachment
          list they fell below the fold of a short mail pane, so the payload was
          attached and there was no visible way to send it. */}
      <div className="flex items-center justify-end gap-2 mb-2">
        <button
          type="button"
          onClick={onCancel}
          className="text-[10px] tracking-[0.15em] px-2 py-0.5 border border-border text-muted hover:text-primary hover:border-primary"
        >
          CANCEL
        </button>
        <button
          type="button"
          onClick={onSend}
          disabled={!pickedAssetId}
          className="text-[10px] tracking-[0.15em] px-2 py-0.5 border border-vance text-vance hover:bg-vance hover:text-background disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-vance"
        >
          SEND ▶
        </button>
      </div>
      <div className="text-[11px] text-primary mb-2 tracking-wider">
        {replySubject}
      </div>

      <div className="text-[10px] tracking-widest text-muted mb-1">
        ⌘ ATTACH PAYLOAD
      </div>
      <div className="max-h-[140px] overflow-y-auto border border-border mb-2">
        {attachables.length === 0 ? (
          <div className="p-2 text-muted italic text-[10px]">
            Vault has nothing attachable. Hack the right target first.
          </div>
        ) : (
          attachables.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onPick(a.id === pickedAssetId ? null : a.id)}
              className={[
                'block w-full text-left px-1.5 py-1 border-l-2 transition-colors',
                a.id === pickedAssetId
                  ? 'border-vance bg-background text-vance'
                  : 'border-transparent text-muted hover:text-accent',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] truncate">{a.filename}</span>
                <span className="text-[9px] text-muted whitespace-nowrap">
                  ¢{a.saleValue}
                </span>
              </div>
              <div className="text-[9px] text-muted truncate">
                from {a.sourceServerName} · tick {a.acquiredTick}
              </div>
            </button>
          ))
        )}
      </div>

    </div>
  );
}
