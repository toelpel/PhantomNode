import { create } from 'zustand';
import {
  colorForHandle,
  GHOST_CHANNEL_ID,
  IRC_CHANNELS,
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
  /** System notices (joins, topic changes) render dimmed. */
  system?: boolean;
}

interface IrcEmit {
  channel: string;
  from: string;
  text: string;
  tick: number;
  color?: string;
  self?: boolean;
  system?: boolean;
}

interface IrcState {
  messages: IrcMessage[];
  activeChannel: string;
  unread: Record<string, number>;
  ghostUnlocked: boolean;
  /** Trainer onboarding progress (see engine/IrcEngine trainer beats). */
  trainerAcceptFired: boolean;
  trainerCompleteStep: number;

  emit: (msg: IrcEmit) => void;
  setActiveChannel: (id: string) => void;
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

export const useIrcStore = create<IrcState>((set, get) => ({
  messages: seedMessages(),
  activeChannel: 'uplink',
  unread: {},
  ghostUnlocked: false,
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
      trainerAcceptFired: false,
      trainerCompleteStep: 0,
    });
  },
}));

/** Channels visible right now (hides the gated ghost DM until unlocked). */
export function visibleChannels(ghostUnlocked: boolean) {
  return IRC_CHANNELS.filter((c) => !c.gated || ghostUnlocked);
}
