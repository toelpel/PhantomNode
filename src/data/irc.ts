import { NPC_COLORS } from './npc';

/**
 * Static content for the IRC underground relay. The live scheduling logic that
 * decides *when* to post lives in `engine/IrcEngine.ts`; this file is only the
 * word pools and channel metadata.
 */

export interface IrcChannel {
  id: string;
  name: string;
  topic: string;
  /** Hidden until GHOST_7 makes contact (nemesis stage 3). */
  gated?: boolean;
}

export const GHOST_CHANNEL_ID = 'ghost';

export const IRC_CHANNELS: IrcChannel[] = [
  { id: 'uplink', name: '#uplink', topic: 'general relay // keep handles clean, keep IPs cleaner' },
  { id: 'market', name: '#market', topic: 'the fence never sleeps // demand rotates' },
  { id: 'underground', name: '#underground', topic: 'leaks, lore, and lies' },
  { id: GHOST_CHANNEL_ID, name: '~ghost', topic: 'private // you did not open this', gated: true },
];

/** Well-known handles get a stable colour; everyone else hashes into the pool. */
const HANDLE_COLORS: Record<string, string> = {
  GHOST_7: '#ff3355',
  SHARD: '#00c8ff',
  ECHO_3: '#00ff88',
};

export function colorForHandle(handle: string): string {
  const fixed = HANDLE_COLORS[handle];
  if (fixed) return fixed;
  let h = 0;
  for (let i = 0; i < handle.length; i++) h = (h * 31 + handle.charCodeAt(i)) >>> 0;
  return NPC_COLORS[h % NPC_COLORS.length]!;
}

/** Handles that drift through the ambient channels. */
export const CHATTER_HANDLES = [
  'NOVAKAIN',
  'KALI_X',
  'RIPTIDE',
  'TZAR',
  'OBLIVIA',
  'ECHO_3',
];

/** Ambient one-liners keyed by channel. Picked at random by the engine. */
export const AMBIENT_LINES: Record<string, string[]> = {
  uplink: [
    'anyone else seeing packet loss out of the baltic relays?',
    'rule one: if the contract sounds too clean, it is bait.',
    'lol another rookie got seized on a two-hop route',
    'never bounce through a bank you do not already own',
    'trace AI on the gov nodes got a patch last week, be careful',
    'if you can read this you are already logged somewhere',
    'scrub your hops closest-first. always.',
  ],
  market: [
    'fence is paying stupid money for research dumps rn',
    'sold a biotech patent for triple last night, timing is everything',
    'hold your loot when a sector is SATURATED, it recovers',
    'crypto exchange leaks are flooding the market, prices tanking',
  ],
  underground: [
    'heard someone got a whole gateway repossessed with a backdoor still live',
    'the previous owner of my box left files i cannot decrypt',
    'phantom node is not a myth. i have seen the signature.',
    'HELIX and VANCE are the same money wearing two masks',
    'do not trust [REDACTED]. that is all i can say.',
    'if a node goes dark for a week, someone crashed it on contract',
  ],
};

/** Trainer intro — seeded into the log so the relay is never empty on boot. */
export const SEED_LOG: Array<{ channel: string; from: string; text: string }> = [
  { channel: 'uplink', from: 'ECHO_3', text: 'new handle on the relay. welcome to the deep end.' },
  { channel: 'uplink', from: 'ECHO_3', text: 'take a contract, build a bounce route, break in, scrub logs, cash out. in that order.' },
  { channel: 'uplink', from: 'NOVAKAIN', text: 'or just watch and learn. plenty do.' },
  { channel: 'market', from: 'SHARD', text: 'fence online. bring me something worth laundering.' },
];

/** GHOST_7 taunts, surfaced in ~ghost as hostility climbs. */
export const GHOST_TAUNTS = [
  'you always pivot through the same hops, you know that?',
  'i can see the shape of you in the route logs. sloppy.',
  'every job you take, i learn one more of your habits.',
  'that gateway was mine first. it remembers me.',
  'keep bouncing through your favourites. makes my work easy.',
  'you are not a ghost. you are a pattern.',
];

/**
 * Diegetic onboarding — ECHO_3 walks a new agent through the first three jobs
 * in-character, in #uplink. No tutorial popups. Beats fire on real milestones
 * (first contract accepted, then each of the first three completions); the
 * scheduling lives in `engine/IrcEngine.ts`.
 */
export const TRAINER_HANDLE = 'ECHO_3';

/** Fires the first time the player accepts any contract. */
export const TRAINER_ACCEPT_BEAT = [
  "good. contract's yours. open netmap and build a bounce route — drag hops between you and the target.",
  'more hops = slower trace. never connect direct. rookies who connect direct get seized.',
];

/** One group per completed job. After the third, the trainer goes quiet. */
export const TRAINER_COMPLETE_BEATS: string[][] = [
  [
    'first blood. payment landed. see how the news ticker reacted? the world remembers you now.',
    'spend it. darknet store for tools, gateway.exe for hardware. a cracker two versions up pays for itself.',
  ],
  [
    'two for two. watch the trace bar next time — the second you are in, it climbs. get out before it fills.',
    'and scrub the logs on your hops, closest to you first. a clean exit is worth more than a fast one.',
  ],
  [
    "three jobs. you're not new anymore. i'm going quiet — the relay is yours to read now.",
    'one last thing: the previous owner of your gateway left something behind. you will find out. stay sharp, phantom.',
  ],
];

/** Canned NPC reactions when the player types into an ambient channel. */
export const REPLY_LINES = [
  'lol sure',
  'proof or it did not happen',
  'careful what you type here, handles get logged',
  'new blood always talks the most',
  'noted.',
  'we will see if you last a week',
  'that is one way to get traced',
];
