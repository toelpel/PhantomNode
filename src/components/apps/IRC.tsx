import { useEffect, useMemo, useRef, useState } from 'react';
import { useIrcStore, visibleChannels } from '../../store/ircStore';
import { useGameStore } from '../../store/gameStore';
import { IRC_CHANNELS } from '../../data/irc';
import { submitPlayerLine } from '../../engine/IrcEngine';

function stamp(tick: number): string {
  const total = tick * 60;
  const hh = Math.floor(total / 3600) % 24;
  const mm = Math.floor(total / 60) % 60;
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

export function IRC() {
  const messages = useIrcStore((s) => s.messages);
  const activeChannel = useIrcStore((s) => s.activeChannel);
  const unread = useIrcStore((s) => s.unread);
  const ghostUnlocked = useIrcStore((s) => s.ghostUnlocked);
  const setActiveChannel = useIrcStore((s) => s.setActiveChannel);
  const tick = useGameStore((s) => s.clock.tick);
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  const channels = useMemo(() => visibleChannels(ghostUnlocked), [ghostUnlocked]);
  const channelMeta =
    IRC_CHANNELS.find((c) => c.id === activeChannel) ?? IRC_CHANNELS[0]!;
  const shown = useMemo(
    () => messages.filter((m) => m.channel === activeChannel),
    [messages, activeChannel],
  );

  // Pin to the newest line whenever the visible log changes.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length, activeChannel]);

  const send = () => {
    if (!draft.trim()) return;
    submitPlayerLine(activeChannel, draft, tick);
    setDraft('');
  };

  return (
    <div className="font-mono text-xs h-full flex">
      {/* Channel rail */}
      <div className="w-[120px] shrink-0 border-r border-border flex flex-col">
        <div className="text-[10px] text-muted uppercase tracking-widest px-2 py-1 border-b border-border">
          Relays
        </div>
        <div className="flex-1 overflow-y-auto">
          {channels.map((c) => {
            const active = c.id === activeChannel;
            const count = unread[c.id] ?? 0;
            const ghost = c.id === 'ghost';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveChannel(c.id)}
                className={[
                  'w-full text-left px-2 py-1 flex items-center justify-between border-l-2',
                  active
                    ? 'border-primary text-primary bg-background'
                    : 'border-transparent text-muted hover:text-primary',
                  ghost ? 'text-danger/80 hover:text-danger' : '',
                ].join(' ')}
              >
                <span className="truncate">{c.name}</span>
                {count > 0 && !active && (
                  <span className="ml-1 text-[9px] text-accent tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="text-[9px] text-muted/60 px-2 py-1 border-t border-border">
          {channels.length} online
        </div>
      </div>

      {/* Message column */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-border px-3 py-1">
          <div className="flex items-center justify-between">
            <span className="text-primary tracking-[0.15em]">{channelMeta.name}</span>
            <span className="text-muted text-[10px]">RELAY // {stamp(tick)}</span>
          </div>
          <div className="text-muted text-[10px] truncate italic">
            {channelMeta.topic}
          </div>
        </div>

        <div ref={logRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
          {shown.length === 0 && (
            <div className="text-border-hot italic type-micro py-2">
              // no traffic on this relay yet — say something
            </div>
          )}
          {shown.map((m) => (
            <div key={m.id} className={m.system ? 'text-muted/60 italic' : ''}>
              <span className="text-muted/50 mr-1 tabular-nums">
                [{stamp(m.tick)}]
              </span>
              <span style={{ color: m.color }} className="mr-1">
                {m.self ? 'you' : `<${m.from}>`}
              </span>
              <span className={m.self ? 'text-primary' : 'text-text'}>
                {m.text}
              </span>
            </div>
          ))}
        </div>

        <div className="border-t border-border p-2 flex items-center gap-2">
          <span className="text-muted text-[10px] shrink-0 hidden sm:inline">
            {channelMeta.name} &gt;
          </span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                send();
              }
            }}
            autoComplete="off"
            autoCorrect="off"
            enterKeyHint="send"
            placeholder="type a message…"
            className="flex-1 min-w-0 bg-transparent border border-border px-2 py-1 text-primary text-xs outline-none focus:border-primary placeholder:text-muted/50"
            maxLength={240}
          />
          <button
            type="button"
            onClick={send}
            className="shrink-0 px-3 py-1 border border-primary-dim text-primary hover:bg-primary hover:text-background active:bg-primary active:text-background text-[10px] tracking-widest transition-colors"
          >
            SEND
          </button>
        </div>
      </div>
    </div>
  );
}
