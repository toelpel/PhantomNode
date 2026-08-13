import { useEffect, useMemo, useRef, useState } from 'react';
import { useIrcStore, visibleChannels } from '../../store/ircStore';
import type { IrcMessage } from '../../store/ircStore';
import { useGameStore } from '../../store/gameStore';
import { colorForHandle, IRC_CHANNELS, personaFor, personasIn } from '../../data/irc';
import { submitPlayerLine } from '../../engine/IrcEngine';

function stamp(tick: number): string {
  const total = tick * 60;
  const hh = Math.floor(total / 3600) % 24;
  const mm = Math.floor(total / 60) % 60;
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

/**
 * Consecutive lines from one handle collapse under a single nick.
 *
 * A real client does this and it matters more than it sounds: repeating
 * `<NOVAKAIN>` on every line of a three-line thought turns a paragraph into a
 * list, which is a large part of why the log read as unrelated statements
 * rather than as people talking.
 */
interface Group {
  key: string;
  from: string;
  color: string;
  self?: boolean;
  system?: boolean;
  replyTo?: string;
  tick: number;
  lines: IrcMessage[];
}

function groupMessages(messages: IrcMessage[]): Group[] {
  const out: Group[] = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    const sameSpeaker =
      last &&
      last.from === m.from &&
      !!last.system === !!m.system &&
      !m.replyTo &&
      !last.system;
    if (sameSpeaker) {
      last.lines.push(m);
    } else {
      out.push({
        key: m.id,
        from: m.from,
        color: m.color,
        self: m.self,
        system: m.system,
        replyTo: m.replyTo,
        tick: m.tick,
        lines: [m],
      });
    }
  }
  return out;
}

export function IRC() {
  const messages = useIrcStore((s) => s.messages);
  const activeChannel = useIrcStore((s) => s.activeChannel);
  const unread = useIrcStore((s) => s.unread);
  const ghostUnlocked = useIrcStore((s) => s.ghostUnlocked);
  const typingIn = useIrcStore((s) => s.typing[s.activeChannel] ?? null);
  const online = useIrcStore((s) => s.online);
  const setActiveChannel = useIrcStore((s) => s.setActiveChannel);
  const tick = useGameStore((s) => s.clock.tick);
  const [draft, setDraft] = useState('');
  const [showWho, setShowWho] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const channels = useMemo(() => visibleChannels(ghostUnlocked), [ghostUnlocked]);
  const channelMeta =
    IRC_CHANNELS.find((c) => c.id === activeChannel) ?? IRC_CHANNELS[0]!;
  const groups = useMemo(
    () => groupMessages(messages.filter((m) => m.channel === activeChannel)),
    [messages, activeChannel],
  );
  const roster = useMemo(() => {
    if (activeChannel === 'ghost') return ['GHOST_7'];
    return online[activeChannel] ?? personasIn(activeChannel).map((p) => p.handle);
  }, [online, activeChannel]);

  // Pin to the newest line whenever the visible log changes — including when
  // the typing indicator appears, or it sits just below the fold unread.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [groups.length, activeChannel, typingIn]);

  const send = () => {
    if (!draft.trim()) return;
    submitPlayerLine(activeChannel, draft, tick);
    setDraft('');
  };

  return (
    <div className="font-mono text-xs h-full flex">
      {/* Channel rail */}
      <div className="w-[124px] shrink-0 border-r border-border flex flex-col">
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
        <button
          type="button"
          onClick={() => setShowWho((v) => !v)}
          className="text-[9px] text-muted/60 hover:text-primary px-2 py-1 border-t border-border text-left"
        >
          {showWho ? '▾' : '▸'} {roster.length} online
        </button>
        {showWho && (
          <div className="border-t border-border max-h-[45%] overflow-y-auto">
            {roster.map((h) => (
              <div key={h} className="px-2 py-0.5 leading-tight">
                <span style={{ color: colorForHandle(h) }} className="text-[10px]">
                  {h}
                </span>
                <div className="text-[9px] text-muted/60 truncate">
                  {personaFor(h)?.blurb ?? 'unknown'}
                </div>
              </div>
            ))}
          </div>
        )}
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

        <div ref={logRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          {groups.length === 0 && (
            <div className="text-border-hot italic type-micro py-2">
              // no traffic on this relay yet — say something
            </div>
          )}
          {groups.map((g) => {
            if (g.system) {
              return (
                <div key={g.key} className="text-muted/50 italic leading-tight">
                  <span className="mr-1 tabular-nums">[{stamp(g.tick)}]</span>
                  <span>» {g.lines.map((l) => l.text).join(' ')}</span>
                </div>
              );
            }
            const body = g.self ? 'text-primary' : 'text-text';
            return (
              <div key={g.key} className="leading-tight">
                {g.lines.map((l, i) => (
                  <div key={l.id}>
                    {i === 0 ? (
                      <>
                        <span className="text-muted/50 mr-1 tabular-nums">
                          [{stamp(g.tick)}]
                        </span>
                        {g.replyTo && (
                          <span
                            className="mr-1"
                            title={`replying to ${g.replyTo}`}
                            style={{
                              color:
                                g.replyTo === 'you'
                                  ? undefined
                                  : colorForHandle(g.replyTo),
                            }}
                          >
                            <span className="text-muted/40">↳</span>
                            <span className={g.replyTo === 'you' ? 'text-primary/70' : ''}>
                              {g.replyTo}
                            </span>
                          </span>
                        )}
                        <span style={{ color: g.color }} className="mr-1">
                          {g.self ? 'you' : `<${g.from}>`}
                        </span>
                      </>
                    ) : (
                      // Continuation of the same turn — the nick is not
                      // repeated, so a three-line thought reads as one.
                      <span className="text-muted/25 mr-1 select-none">│&nbsp;</span>
                    )}
                    <span className={body}>{l.text}</span>
                  </div>
                ))}
              </div>
            );
          })}

          {/* Somebody is composing. The single cheapest thing in this file and
              the one that most makes the room feel inhabited between lines. */}
          <div className="h-4">
            {typingIn && (
              <span className="text-muted/60 italic">
                <span style={{ color: colorForHandle(typingIn) }}>{typingIn}</span> is
                typing
                <span className="animate-pulse">…</span>
              </span>
            )}
          </div>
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
            className="flex-1 min-w-0 bg-transparent border border-border px-2 py-1 text-primary text-xs outline-hidden focus:border-primary placeholder:text-muted/50"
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
