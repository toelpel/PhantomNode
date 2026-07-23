import { create } from 'zustand';
import {
  colorForHandle,
  GHOST_CHANNEL_ID,
  IRC_CHANNELS,
  personasIn,
  SEED_LOG,
} from '../data/irc';

export interface IrcMessage {
  id: string;
  channel: string;
  from: string;
  text: string;
  color: string;
  tick: number;
  /** True for lines the player typed. */
  self?: boolean;
  /** System notices (joins, parts, topic changes) render dimmed. */
  system?: boolean;
  /**
   * The handle this line answers, when it does. Rendered as a reply marker —
   * the cheapest way to make a log read as a conversation rather than as a
   * stack of unrelated statements.
   */
  replyTo?: string;
}

interface IrcEmit {
  channel: string;
  from: string;
  text: string;
  tick: number;
  color?: string;
  self?: boolean;
  system?: boolean;
  replyTo?: string;
}

interface IrcState {
  messages: IrcMessage[];
  activeChannel: string;
  unread: Record<string, number>;
  ghostUnlocked: boolean;
  /**
   * Who is currently composing in each channel, or null. Purely presentational,
   * but it is what makes the room feel inhabited between lines.
   */
  typing: Record<string, string | null>;
  /** Handles currently idling in each channel — drives the member list. */
  online: Record<string, string[]>;
  /** Trainer onboarding progress (see engine/IrcEngine trainer beats). */
  trainerAcceptFired: boolean;
  trainerCompleteStep: number;

  emit: (msg: IrcEmit) => void;
  setActiveChannel: (id: string) => void;
  setTyping: (channel: string, handle: string | null) => void;
  setPresence: (channel: string, handle: string, joined: boolean) => void;
  unlockGhost: () => void;
  setTrainerAcceptFired: () => void;
  setTrainerCompleteStep: (step: number) => void;
  reset: () => void;
}

let MSG_SEQ = 0;
const nextMsgId = () => `irc-${++MSG_SEQ}`;

const MAX_MESSAGES = 200;

function seedMessages(): IrcMessage[] {
  return SEED_LOG.map((l) => ({
    id: nextMsgId(),
    channel: l.channel,
    from: l.from,
    text: l.text,
    color: colorForHandle(l.from),
    tick: 0,
  }));
}

/** Everyone starts in the room; presence drifts from there. */
function seedOnline(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of IRC_CHANNELS) {
    if (c.gated) continue;
    out[c.id] = personasIn(c.id).map((p) => p.handle);
  }
  return out;
}

export const useIrcStore = create<IrcState>((set, get) => ({
  messages: seedMessages(),
  activeChannel: 'uplink',
  unread: {},
  ghostUnlocked: false,
  typing: {},
  online: seedOnline(),
  trainerAcceptFired: false,
  trainerCompleteStep: 0,

  emit: (msg) => {
    // Never post into the gated ghost channel before it is unlocked.
    if (msg.channel === GHOST_CHANNEL_ID && !get().ghostUnlocked) return;
    const entry: IrcMessage = {
      id: nextMsgId(),
      channel: msg.channel,
      from: msg.from,
      text: msg.text,
      color: msg.color ?? colorForHandle(msg.from),
      tick: msg.tick,
      self: msg.self,
      system: msg.system,
      replyTo: msg.replyTo,
    };
    set((s) => {
      const messages = [...s.messages, entry].slice(-MAX_MESSAGES);
      const bumpUnread =
        !msg.self && msg.channel !== s.activeChannel && !msg.system;
      return {
        messages,
        unread: bumpUnread
          ? { ...s.unread, [msg.channel]: (s.unread[msg.channel] ?? 0) + 1 }
          : s.unread,
      };
    });
  },

  setActiveChannel: (id) =>
    set((s) => ({
      activeChannel: id,
      unread: { ...s.unread, [id]: 0 },
    })),

  setTyping: (channel, handle) =>
    set((s) =>
      s.typing[channel] === handle
        ? s
        : { typing: { ...s.typing, [channel]: handle } },
    ),

  setPresence: (channel, handle, joined) =>
    set((s) => {
      const roster = s.online[channel] ?? [];
      const next = joined
        ? roster.includes(handle)
          ? roster
          : [...roster, handle]
        : roster.filter((h) => h !== handle);
      return { online: { ...s.online, [channel]: next } };
    }),

  unlockGhost: () => {
    if (get().ghostUnlocked) return;
    set({ ghostUnlocked: true });
  },

  setTrainerAcceptFired: () => set({ trainerAcceptFired: true }),
  setTrainerCompleteStep: (step) => set({ trainerCompleteStep: step }),

  reset: () => {
    MSG_SEQ = 0;
    set({
      messages: seedMessages(),
      activeChannel: 'uplink',
      unread: {},
      ghostUnlocked: false,
      typing: {},
      online: seedOnline(),
      trainerAcceptFired: false,
      trainerCompleteStep: 0,
    });
  },
}));

/** Channels visible right now (hides the gated ghost DM until unlocked). */
export function visibleChannels(ghostUnlocked: boolean) {
  return IRC_CHANNELS.filter((c) => !c.gated || ghostUnlocked);
}
