import type { EthicsRung } from '../engine/EthicsEngine';
import { NPC_COLORS } from './npc';

/**
 * Static content for the IRC underground relay. The live scheduling logic that
 * decides *when* to post — and who says what to whom — lives in
 * `engine/IrcEngine.ts`; this file is only the cast, the word pools and the
 * channel metadata.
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
  SHARD: 'rgb(var(--color-accent))',
  ECHO_3: 'rgb(var(--color-primary))',
};

export function colorForHandle(handle: string): string {
  const fixed = HANDLE_COLORS[handle];
  if (fixed) return fixed;
  let h = 0;
  for (let i = 0; i < handle.length; i++) h = (h * 31 + handle.charCodeAt(i)) >>> 0;
  return NPC_COLORS[h % NPC_COLORS.length]!;
}

// ---------------------------------------------------------------------------
// The cast
// ---------------------------------------------------------------------------

/**
 * A regular on the relay.
 *
 * Handles used to be interchangeable — any of six names could say any of
 * seventeen lines, so nobody had a voice and the room read as one person
 * talking to itself. A persona pins a handle to a *role*: which channels they
 * hang out in, what they talk about, and how fast they type. The director casts
 * exchanges from this list, so the same character keeps saying the same kind of
 * thing across a whole playthrough.
 */
export interface IrcPersona {
  handle: string;
  /** Shown in the relay's member list. */
  blurb: string;
  /** Channels this handle idles in. */
  channels: string[];
  /**
   * Typing speed multiplier — 1 is average. A terse handle lands lines fast, a
   * rambler takes their time. Feeds the "is typing…" indicator delay.
   */
  pace: number;
}

export const PERSONAS: IrcPersona[] = [
  {
    handle: 'ECHO_3',
    blurb: 'trainer // patient, until you waste it',
    channels: ['uplink'],
    pace: 1,
  },
  {
    handle: 'NOVAKAIN',
    blurb: 'burned-out veteran // still here, unclear why',
    channels: ['uplink', 'underground'],
    pace: 1.15,
  },
  {
    handle: 'KALI_X',
    blurb: 'roasts rookies // occasionally correct',
    channels: ['uplink', 'market'],
    pace: 0.72,
  },
  {
    handle: 'RIPTIDE',
    blurb: 'route nerd // will graph your bounce for you',
    channels: ['uplink'],
    pace: 1.05,
  },
  {
    handle: 'VOLT_9',
    blurb: 'new blood // asks everything',
    channels: ['uplink'],
    pace: 0.85,
  },
  {
    handle: 'SABLE',
    blurb: 'ex-corp blue team // defected, knows the other side',
    channels: ['uplink', 'underground'],
    pace: 1.2,
  },
  {
    handle: 'OBLIVIA',
    blurb: 'moves volume // never asks what it is',
    channels: ['market', 'uplink'],
    pace: 0.9,
  },
  {
    handle: 'CORVID',
    blurb: 'data broker // your competition',
    channels: ['market'],
    pace: 0.95,
  },
  {
    handle: 'SHARD',
    blurb: 'the fence // demand rotates, patience does not',
    channels: ['market'],
    pace: 1,
  },
  {
    handle: 'TZAR',
    blurb: 'paranoid // has been right twice',
    channels: ['underground'],
    pace: 1.3,
  },
  {
    handle: 'MIRE',
    blurb: 'says very little',
    channels: ['underground', 'uplink'],
    pace: 0.5,
  },
  {
    handle: 'HEXBLOOM',
    blurb: 'demoscene // writes trackers, not exploits',
    channels: ['underground'],
    pace: 0.95,
  },
];

/** Handles that drift through the ambient channels. */
export const CHATTER_HANDLES = PERSONAS.map((p) => p.handle);

export function personaFor(handle: string): IrcPersona | undefined {
  return PERSONAS.find((p) => p.handle === handle);
}

/** Regulars idling in a channel, in cast order. */
export function personasIn(channel: string): IrcPersona[] {
  return PERSONAS.filter((p) => p.channels.includes(channel));
}

// ---------------------------------------------------------------------------
// Exchanges — the thing that makes it read as a room
// ---------------------------------------------------------------------------

/**
 * A condition gate on a piece of content. Every field is a floor, so an
 * exchange with no gate is always eligible and one with `minHacks: 5` only
 * surfaces once the player has actually been around.
 */
export interface IrcCondition {
  minRating?: number;
  minHeat?: number;
  minHacks?: number;
  /** Requires GHOST_7 to have made contact. */
  ghost?: boolean;
  /**
   * Underground standing floor and ceiling (#324) — the room talks differently
   * to somebody it respects than to somebody known for turning operators in.
   *
   * A CEILING is not a mirror of the floor and both are needed: a line about
   * how nobody will vouch for you stops being true the moment somebody does.
   * These gate CONTENT, never a channel — the relay is always readable, it just
   * says different things about you.
   */
  minRung?: EthicsRung;
  maxRung?: EthicsRung;
}

export interface IrcExchangeLine {
  /** Speaker slot — cast to a distinct handle at runtime. */
  who: number;
  text: string;
  /** Renders as a direct answer to the previous speaker. */
  at?: boolean;
}

export interface IrcExchange {
  id: string;
  channel: string;
  /**
   * Pin specific slots to specific handles. `null` means "cast anyone who
   * hangs out here". Used where a line only makes sense from one character —
   * the fence quoting prices, the rookie asking the rookie question.
   */
  cast?: (string | null)[];
  when?: IrcCondition;
  lines: IrcExchangeLine[];
}

/**
 * Multi-turn conversations. The director casts distinct handles into the
 * speaker slots and posts the lines staggered by typing time, so the channel
 * plays out an actual back-and-forth instead of firing unrelated one-liners
 * into the void.
 */
export const EXCHANGES: IrcExchange[] = [
  // --- #uplink: craft talk -------------------------------------------------
  {
    id: 'u-direct-connect',
    channel: 'uplink',
    cast: ['VOLT_9', 'NOVAKAIN', null],
    lines: [
      { who: 0, text: 'dumb question. can you just connect straight to a target if it is only sec 1?' },
      { who: 1, text: 'you can. once.', at: true },
      { who: 2, text: 'the "once" is doing a lot of work in that sentence' },
    ],
  },
  {
    id: 'u-hop-count',
    channel: 'uplink',
    cast: ['RIPTIDE', null],
    lines: [
      { who: 0, text: 'people keep asking how many hops. there is no number. it is hops vs how long the job takes.' },
      { who: 1, text: 'so, more', at: true },
      { who: 0, text: 'more until the trace is slower than you are. then one extra because you will be slow today.' },
    ],
  },
  {
    id: 'u-same-route',
    channel: 'uplink',
    cast: ['SABLE', null],
    lines: [
      { who: 0, text: 'i used to read route logs for a living. you know what stands out? nothing clever. repetition.' },
      { who: 1, text: 'meaning?', at: true },
      { who: 0, text: 'meaning the same four hops every job is a signature. they do not need your name if they have your habits.' },
    ],
  },
  {
    id: 'u-scrub-order',
    channel: 'uplink',
    lines: [
      { who: 0, text: 'scrub closest-first. always closest-first.' },
      { who: 1, text: 'why does the order matter if you get them all', at: true },
      { who: 0, text: 'because you will not get them all. you will get two and then the bar will fill.' },
    ],
  },
  {
    id: 'u-cover-traffic',
    channel: 'uplink',
    cast: ['RIPTIDE', 'VOLT_9'],
    when: { minHacks: 2 },
    lines: [
      { who: 0, text: 'saw a neutral parked on a relay today and routed straight through them. free cover.' },
      { who: 1, text: 'that works?', at: true },
      { who: 0, text: 'the logs get their session, not yours. costs nothing. lasts about as long as they stand still.' },
    ],
  },
  {
    id: 'u-rookie-seized',
    channel: 'uplink',
    lines: [
      { who: 0, text: 'another handle went dark this morning. two-hop route into a government box.' },
      { who: 1, text: 'brave', at: true },
      { who: 2, text: 'not brave. new. there is a difference and it is about forty seconds long.' },
    ],
  },
  {
    id: 'u-bail',
    channel: 'uplink',
    cast: ['NOVAKAIN', null],
    lines: [
      { who: 0, text: 'nobody talks about bailing. everyone should talk about bailing.' },
      { who: 1, text: 'you lose the payout though', at: true },
      { who: 0, text: 'you lose a payout. the alternative is losing the box you make payouts with.' },
    ],
  },
  {
    id: 'u-tool-versions',
    channel: 'uplink',
    cast: ['KALI_X', 'VOLT_9'],
    lines: [
      { who: 0, text: 'if your cracker is two versions under the target you are not hacking, you are auditioning' },
      { who: 1, text: 'they are expensive though', at: true },
      { who: 0, text: 'so is a new gateway. ask me how i know.' },
    ],
  },
  {
    id: 'u-quiet',
    channel: 'uplink',
    cast: [null, 'MIRE'],
    lines: [
      { who: 0, text: 'quiet on here tonight' },
      { who: 1, text: 'good.', at: true },
    ],
  },
  {
    id: 'u-heat-talk',
    channel: 'uplink',
    when: { minHeat: 35 },
    lines: [
      { who: 0, text: 'somebody on this relay is running hot. i can tell from how the gov nodes are behaving.' },
      { who: 1, text: 'not me', at: true },
      { who: 2, text: 'that is exactly what someone running hot says' },
    ],
  },
  {
    id: 'u-foothold',
    channel: 'uplink',
    cast: ['SABLE', null],
    when: { minHacks: 3 },
    lines: [
      { who: 0, text: 'reminder that the door you left open on tuesday is the door they close on friday' },
      { who: 1, text: 'implants do not last?', at: true },
      { who: 0, text: 'they last exactly until somebody reads a log. keep the logs clean and it is yours for a while.' },
    ],
  },
  {
    id: 'u-old-days',
    channel: 'uplink',
    cast: ['NOVAKAIN', 'KALI_X'],
    lines: [
      { who: 0, text: 'used to be you could sit inside a corporate box for an hour and read everything' },
      { who: 1, text: 'and now?', at: true },
      { who: 0, text: 'now you get ninety seconds and a headache. progress.' },
    ],
  },
  {
    id: 'u-what-to-read',
    channel: 'uplink',
    cast: ['VOLT_9', 'ECHO_3'],
    lines: [
      { who: 0, text: 'i copied the file with the right name and the client rejected it' },
      { who: 1, text: 'names lie. open it before you take it — the contract names a subject, not a filename.', at: true },
      { who: 0, text: 'that is going to cost me a lot of time' },
      { who: 1, text: 'less than a rejected payload does.', at: true },
    ],
  },
  {
    id: 'u-sentinel',
    channel: 'uplink',
    cast: ['SABLE', null],
    when: { minRating: 20 },
    lines: [
      { who: 0, text: 'the high-sec boxes watch how you break in now, not just that you did' },
      { who: 1, text: 'so what, you go slower?', at: true },
      { who: 0, text: 'you go *differently*. it is scoring your habits. same trick twice is what feeds it.' },
    ],
  },

  // --- #market: money ------------------------------------------------------
  {
    id: 'm-hold-or-dump',
    channel: 'market',
    cast: ['CORVID', 'OBLIVIA'],
    lines: [
      { who: 0, text: 'sitting on three research dumps waiting for the sector to turn. am i an idiot' },
      { who: 1, text: 'depends how long you can not eat', at: true },
      { who: 0, text: 'about a week' },
      { who: 1, text: 'then you are an idiot for six days and a genius on the seventh', at: true },
    ],
  },
  {
    id: 'm-fence-terms',
    channel: 'market',
    cast: ['SHARD', null],
    lines: [
      { who: 0, text: 'reminder: i pay on contract. what you dump on me freelance goes at a discount and always will.' },
      { who: 1, text: 'the discount is brutal', at: true },
      { who: 0, text: 'the discount is the price of not having a buyer lined up. get a buyer lined up.' },
    ],
  },
  {
    id: 'm-flooded',
    channel: 'market',
    cast: ['OBLIVIA', 'CORVID'],
    lines: [
      { who: 0, text: 'somebody pulled the same exchange twice this week and tried to sell both copies' },
      { who: 1, text: 'and?', at: true },
      { who: 0, text: 'and the second one is worth exactly what a second copy of anything is worth' },
    ],
  },
  {
    id: 'm-short-it',
    channel: 'market',
    cast: ['KALI_X', null],
    when: { minHacks: 3 },
    lines: [
      { who: 0, text: 'if you are going to crash a company you may as well be short it first' },
      { who: 1, text: 'that is insider trading', at: true },
      { who: 0, text: 'it is only insider trading if they can prove you were inside. which, granted, you were.' },
    ],
  },
  {
    id: 'm-timing',
    channel: 'market',
    cast: ['SHARD', 'OBLIVIA'],
    lines: [
      { who: 0, text: 'demand rotates on a clock. everyone knows this and nobody plans around it.' },
      { who: 1, text: 'because the clock does not care when the contract is due', at: true },
      { who: 0, text: 'true. bring me the dump anyway. i will make it a problem for later.' },
    ],
  },
  {
    id: 'm-provenance',
    channel: 'market',
    cast: ['CORVID', null],
    lines: [
      { who: 0, text: 'nobody asks where it came from until the buyer gets raided' },
      { who: 1, text: 'has that happened to you', at: true },
      { who: 0, text: 'i said nobody asks.' },
    ],
  },

  // --- #underground: lore --------------------------------------------------
  {
    id: 'g-phantom',
    channel: 'underground',
    cast: ['TZAR', null],
    lines: [
      { who: 0, text: 'phantom node is not a myth. i have seen the signature on three boxes i did not put it on.' },
      { who: 1, text: 'signature meaning what', at: true },
      { who: 0, text: 'meaning a process that is not in the process list. meaning something that was already there.' },
    ],
  },
  {
    id: 'g-previous-owner',
    channel: 'underground',
    lines: [
      { who: 0, text: 'my gateway came with somebody else\'s files still on it' },
      { who: 1, text: 'wipe it', at: true },
      { who: 2, text: 'do not wipe it. read it. those people always left doors.' },
    ],
  },
  {
    id: 'g-factions',
    channel: 'underground',
    cast: ['TZAR', 'SABLE'],
    lines: [
      { who: 0, text: 'HELIX and VANCE are the same money wearing two masks' },
      { who: 1, text: 'i worked for one of them. you are not wrong, but it is worse than that.', at: true },
      { who: 0, text: 'go on' },
      { who: 1, text: 'they subcontract to the same people. we are the subcontractors.', at: true },
    ],
  },
  {
    id: 'g-tracker',
    channel: 'underground',
    cast: ['HEXBLOOM', null],
    lines: [
      { who: 0, text: 'found a .mod in a university box last night. four channels, somebody hand-tracked it in the nineties.' },
      { who: 1, text: 'worth anything?', at: true },
      { who: 0, text: 'not to the fence. worth the whole night to me.' },
    ],
  },
  {
    id: 'g-redacted',
    channel: 'underground',
    cast: ['TZAR', 'MIRE'],
    lines: [
      { who: 0, text: 'do not trust [REDACTED]. that is all i can say.' },
      { who: 1, text: 'you say that every week.', at: true },
      { who: 0, text: 'and every week it stays true' },
    ],
  },
  {
    id: 'g-dark-node',
    channel: 'underground',
    lines: [
      { who: 0, text: 'academic node in the baltic has been dark six days' },
      { who: 1, text: 'crashed on contract?', at: true },
      { who: 2, text: 'or somebody is living in it and does not want the lights on' },
    ],
  },
  {
    id: 'g-ghost-rumour',
    channel: 'underground',
    cast: ['TZAR', null],
    when: { ghost: true },
    lines: [
      { who: 0, text: 'the one that hunts by route pattern is active again' },
      { who: 1, text: 'she is not real', at: true },
      { who: 0, text: 'she mailed me a map of my own last eleven jobs. drawn correctly. tell me what is not real about that.' },
    ],
  },
  {
    id: 'g-demoscene',
    channel: 'underground',
    cast: ['HEXBLOOM', 'MIRE'],
    lines: [
      { who: 0, text: 'everything in this scene is either a weapon or a payslip and i am so tired' },
      { who: 1, text: 'make something then.', at: true },
      { who: 0, text: 'that is the plan. sixty-four kilobytes and nothing anyone can sell.' },
    ],
  },

  // --- the room reads your standing (#324) ---------------------------------
  // Gated on the RUNG, never on a number, and never gating a channel: the relay
  // is always readable, it just talks about you differently. The ceiling gates
  // matter as much as the floors — a line about nobody vouching for you stops
  // being true the moment somebody does.
  {
    id: 's-low-vouch',
    channel: 'uplink',
    cast: ['NOVAKAIN', 'KALI_X'],
    when: { maxRung: 'Untrustworthy' },
    lines: [
      { who: 0, text: 'somebody asked me to vouch for a handle on this relay today. i said i would think about it.' },
      { who: 1, text: 'that is a no', at: true },
      { who: 0, text: 'that is a no.' },
    ],
  },
  {
    id: 's-low-paymaster',
    channel: 'underground',
    cast: ['SABLE', 'TZAR'],
    when: { maxRung: 'Watched' },
    lines: [
      { who: 0, text: 'you can tell when somebody has started taking corporate work. the jobs get tidier.' },
      { who: 1, text: 'tidier how', at: true },
      { who: 0, text: 'nothing gets broken. only people.' },
    ],
  },
  {
    id: 's-low-market',
    channel: 'market',
    cast: ['SHARD', 'CORVID'],
    when: { maxRung: 'Bought and paid for' },
    lines: [
      { who: 0, text: 'i had to ask upstream about a handle before i would move their material this week.' },
      { who: 1, text: 'and?', at: true },
      { who: 0, text: 'they knew the name. that is never the good outcome.' },
    ],
  },
  {
    id: 's-high-name',
    channel: 'uplink',
    cast: ['RIPTIDE', 'VOLT_9'],
    when: { minRung: 'Respected' },
    lines: [
      { who: 0, text: 'there is a handle on this relay right now that half the board would work under.' },
      { who: 1, text: 'who', at: true },
      { who: 0, text: 'if you have to ask you are not on that half of the board yet.' },
    ],
  },
  {
    id: 's-high-independent',
    channel: 'underground',
    cast: ['TZAR', 'MIRE'],
    when: { minRung: 'Independent' },
    lines: [
      { who: 0, text: 'somebody turned down a VANCE retainer this month. an actual retainer. numbers i will not repeat.' },
      { who: 1, text: 'good.', at: true },
      { who: 0, text: 'i keep waiting to hear they took it anyway. i keep not hearing it.' },
    ],
  },
  {
    id: 's-high-market',
    channel: 'market',
    cast: ['SHARD', 'OBLIVIA'],
    when: { minRung: 'Respected' },
    lines: [
      { who: 0, text: 'i moved a dump this week without asking a single question about who pulled it.' },
      { who: 1, text: 'you always ask', at: true },
      { who: 0, text: 'i always ask. this time i already knew, and that was enough.' },
    ],
  },
];

/**
 * GHOST_7 on what her gateway's new owner has become (#324).
 *
 * She has the strongest claim to an opinion of anyone in the fiction: the box
 * was hers, you are the previous owner's successor, and she has been watching
 * you use it. These are her ONLY reaction to standing and they are speech and
 * nothing else — they never touch `observedHacks`, so her story ladder stays on
 * its own clock, the precedent set when the debug hooks provoked her.
 *
 * `{rung}` is what the scene calls you now; `{was}` what it called you before.
 */
export const GHOST_STANDING_LINES: Record<'up' | 'down', string[]> = {
  up: [
    'they are calling you {rung} now. i had a word like that once. it is heavier than it looks.',
    '{was} to {rung}. you are becoming somebody. that is the dangerous part — a name is a thing they can hunt.',
    'i watched you turn down the easy version of a job today. that is not the machine. that is you.',
    'careful. the wire liked me too, right up until it did not.',
  ],
  down: [
    'they used to call you {was}. i have heard what they call you now, and i am not going to repeat it in my own channel.',
    '{rung}. on my box. i built doors into half this network and none of them were for that.',
    'you are doing somebody else’s work now, and you have not noticed that it is somebody else’s.',
    'i am not disappointed. i did not expect anything. i am telling you what you sound like from out here.',
  ],
};

/** What the room says out loud when your standing moves. One per crossing. */
export const ROOM_STANDING_LINES: Record<'up' | 'down', string[][]> = {
  up: [
    ['the wire moved somebody up a peg tonight. it does not do that often.', 'it takes it back faster than it gives it'],
    ['heard a handle described as {rung} today and had to check it was the same one.'],
  ],
  down: [
    ['somebody on this relay is being described as {rung} now.', 'i know. i stopped answering them last week.'],
    ['there is a name going round and none of the sentences it is in are good ones.'],
  ],
};

/**
 * Single-line ambient noise. Still used — a channel where somebody just mutters
 * something and nobody answers is part of what a relay sounds like — but it is
 * now the minority case, and the pool is deep enough that the no-repeat memory
 * has room to work.
 */
export const AMBIENT_LINES: Record<string, string[]> = {
  uplink: [
    'anyone else seeing packet loss out of the baltic relays?',
    'rule one: if the contract sounds too clean, it is bait.',
    'never bounce through a bank you do not already own',
    'trace AI on the gov nodes got a patch last week, be careful',
    'if you can read this you are already logged somewhere',
    'scrub your hops closest-first. always.',
    'three contracts on the board and all three are the same job with different letterheads',
    'my modem has been making a noise since tuesday and i am choosing to ignore it',
    'you do not need a faster cracker, you need to stop panicking at 60%',
    'somebody left a foothold open on an ISP relay and it is glorious',
    'reminder that the trace does not pause because you are reading',
    'half of you are going to get seized this month and none of you think it is you',
    'the boring route is the route that works',
    'i have never once regretted disconnecting early',
    'nobody has ever been caught because their gateway was too slow',
    'the sec rating is a suggestion. the proxy count is the actual problem.',
    'took a contract from an employer with no history. that was educational.',
  ],
  market: [
    'fence is paying stupid money for research dumps rn',
    'sold a biotech patent for triple last night, timing is everything',
    'hold your loot when a sector is cold, it recovers',
    'crypto exchange leaks are flooding the market, prices tanking',
    'the second copy of anything is worth nothing, please stop',
    'contract work pays. freelance dumping pays rent.',
    'watched a sector go hot four minutes after i sold. beautiful.',
    'if you are not reading the demand window you are just donating',
    'somebody is undercutting me on medical and i will find them',
    'the fence has never once been in a hurry and it is infuriating',
  ],
  underground: [
    'heard someone got a whole gateway repossessed with a backdoor still live',
    'the previous owner of my box left files i cannot decrypt',
    'HELIX and VANCE are the same money wearing two masks',
    'if a node goes dark for a week, someone crashed it on contract',
    'every corporate box has one file that explains the whole company. find that one.',
    'the interesting stuff is never in the file called interesting',
    'somebody is writing notes in the margins of hosts they break into. i keep finding them.',
    'the oldest boxes have the best doors because nobody has looked at them since',
    'read the mail spool. always read the mail spool.',
    'a machine that has not been patched in nine years is not a target, it is an archive',
    'i miss when this was a hobby',
  ],
};

/** Trainer intro — seeded into the log so the relay is never empty on boot. */
export const SEED_LOG: Array<{ channel: string; from: string; text: string }> = [
  { channel: 'uplink', from: 'ECHO_3', text: 'new handle on the relay. welcome to the deep end.' },
  { channel: 'uplink', from: 'ECHO_3', text: 'take a contract, build a bounce route, break in, scrub logs, cash out. in that order.' },
  { channel: 'uplink', from: 'NOVAKAIN', text: 'or just watch and learn. plenty do.' },
  { channel: 'uplink', from: 'KALI_X', text: 'plenty do nothing else' },
  { channel: 'market', from: 'SHARD', text: 'fence online. bring me something worth laundering.' },
  { channel: 'underground', from: 'TZAR', text: 'somebody was scanning this relay an hour ago. not one of ours.' },
];

/** GHOST_7 taunts, surfaced in ~ghost as hostility climbs. */
export const GHOST_TAUNTS = [
  'you always pivot through the same hops, you know that?',
  'i can see the shape of you in the route logs. sloppy.',
  'every job you take, i learn one more of your habits.',
  'that gateway was mine first. it remembers me.',
  'keep bouncing through your favourites. makes my work easy.',
  'you are not a ghost. you are a pattern.',
  'i watched you hesitate at 70%. i know what you do when you are scared now.',
  'the machine you are sitting at has my fingerprints under yours.',
  'you scrubbed the logs. you did not scrub the second hop. you never do.',
  'i am not hunting you. i am waiting for you to become predictable enough to be boring.',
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

// ---------------------------------------------------------------------------
// Talking to the player
// ---------------------------------------------------------------------------

/**
 * What the player's line was *about*. Replies are drawn per intent, so asking
 * about routes gets an answer about routes instead of a canned brush-off.
 */
export type IrcIntent =
  | 'greeting'
  | 'farewell'
  | 'thanks'
  | 'help'
  | 'route'
  | 'trace'
  | 'logs'
  | 'money'
  | 'tools'
  | 'ghost'
  | 'brag'
  | 'insult'
  | 'question'
  | 'idle';

/**
 * Keyword sets per intent, checked in this order — the first match wins, so
 * the specific topics sit above the catch-alls.
 */
export const INTENT_KEYWORDS: Array<{ intent: IrcIntent; words: string[] }> = [
  { intent: 'ghost', words: ['ghost', 'ghost_7', 'nemesis', 'phantom', 'haunt'] },
  { intent: 'route', words: ['route', 'bounce', 'hop', 'hops', 'relay', 'netmap', 'cover'] },
  { intent: 'trace', words: ['trace', 'traced', 'caught', 'seized', 'heat', 'busted', 'burned'] },
  { intent: 'logs', words: ['log', 'logs', 'scrub', 'clean', 'wipe', 'footprint'] },
  { intent: 'money', words: ['credit', 'credits', 'money', 'pay', 'paid', 'sell', 'fence', 'broker', 'rich', 'price'] },
  { intent: 'tools', words: ['cracker', 'software', 'tool', 'tools', 'gateway', 'cpu', 'ram', 'hardware', 'upgrade', 'buy'] },
  { intent: 'help', words: ['help', 'how do', 'how to', 'stuck', 'noob', 'newbie', 'advice', 'tip'] },
  { intent: 'thanks', words: ['thanks', 'thank you', 'thx', 'ty ', 'cheers', 'appreciate'] },
  { intent: 'greeting', words: ['hello', 'hi ', 'hey', 'yo ', 'sup', 'morning', 'evening', 'anyone', 'anybody'] },
  { intent: 'farewell', words: ['bye', 'later', 'cya', 'goodnight', 'gn ', 'afk', 'logging off'] },
  { intent: 'insult', words: ['idiot', 'stupid', 'shut up', 'suck', 'trash', 'useless', 'noobs'] },
  { intent: 'brag', words: ['i did', 'i just', 'i got', 'i cracked', 'i took', 'easy', 'destroyed', 'owned', 'nailed'] },
];

/** Replies keyed by intent. The director picks one, sometimes two. */
export const INTENT_REPLIES: Record<IrcIntent, string[]> = {
  greeting: [
    'evening.',
    'another one. the relay is filling up with optimists.',
    'hey. keep your handle clean in here.',
    'you are on. that is about all we can confirm.',
    'hello. do not paste anything with an IP in it.',
  ],
  farewell: [
    'go on then.',
    'stay disconnected.',
    'if you do not come back we will assume the worst and be right',
    'later. scrub before you sleep.',
  ],
  thanks: [
    'do not thank me, thank the trace bar for being slow today',
    'noted. pay it forward when a rookie asks.',
    'sure.',
    'thank me by not getting seized, it reflects badly on the channel',
  ],
  help: [
    'read the contract twice. the target is the easy part.',
    'ask a real question and you will get a real answer',
    'the honest answer: take a small job, bail early, learn where the bar sits.',
    'everything you need is on the netmap. everything you want is not.',
    'nobody here learned it from being told. but go on, ask.',
  ],
  route: [
    'more hops than you think, and never the same four twice',
    'route around anything you have used this week. the wear is the tell.',
    'a neutral operator sitting on a hop is free cover. use it before they move.',
    'banks and gov nodes as hops trace hardest. they are also the shortest path. choose.',
    'if the route feels convenient it is convenient for them too',
  ],
  trace: [
    'the trace does not care that you are nearly done',
    'bail at 75. i have never regretted bailing at 75.',
    'if it is already climbing fast, something in your route is already known',
    'heat follows you between jobs. lie low and it fades. keep going and it does not.',
    'getting caught is a routing problem ninety percent of the time',
  ],
  logs: [
    'closest hop first. every time.',
    'an unnoticed log is free to clean. a noticed one already cost you.',
    'the box does not read its own logs immediately. that gap is the whole game.',
    'leave prints and the door you left open gets closed for you',
  ],
  money: [
    'contract work pays. dumping on the fence pays rent.',
    'watch the demand window before you sell anything',
    'the second copy of a file is worth nothing. stop pulling it twice.',
    'money is easy. keeping the box you make it with is the hard part.',
    'if a job pays double the board rate, read who is offering it again',
  ],
  tools: [
    'two versions under the target and you are just donating trace',
    'upgrade the thing that is actually stopping you, not the thing that is cheapest',
    'a bigger gateway will not fix a bad route',
    'buy the cracker. the hardware can wait a job or two.',
  ],
  ghost: [
    'do not type that handle in a public channel',
    'she is not a rumour. she is a filing system with a grudge.',
    'if she has contacted you, vary your routes. that is the only advice that works.',
    'we do not talk about that here.',
  ],
  brag: [
    'sure you did',
    'proof or it did not happen',
    'congratulations, that is one. come back at fifty.',
    'and the logs? did you get the logs?',
    'everyone is a legend until the passive trace lands',
  ],
  insult: [
    'strong words from someone with a two-hop route',
    'noted, logged, ignored',
    'the channel remembers this kind of thing',
    'i have been called worse by better',
  ],
  question: [
    'depends. on everything, usually.',
    'nobody here is going to answer that properly, ask it in a job',
    'try it and find out. that is how the rest of us know.',
    'the answer is in the netmap, it usually is',
    'yes. no. it depends on the sec rating.',
  ],
  idle: [
    'lol sure',
    'careful what you type here, handles get logged',
    'new blood always talks the most',
    'noted.',
    'we will see if you last a week',
    'that is one way to get traced',
    'mm.',
    'the relay has heard this one before',
  ],
};

/**
 * Kept as the flat pool the original canned-reply path used, so nothing that
 * reaches for it breaks. The intent map above is what the director actually
 * uses.
 */
export const REPLY_LINES = INTENT_REPLIES.idle;

/** A second handle piling onto the first reply. Kept short — it is a chime-in. */
export const PILE_ON_LINES = [
  'this',
  '^ that',
  'listen to them, they are right for once',
  'or ignore it and find out yourself, that works too',
  'seconded',
  'harsh. correct, but harsh.',
  'do not listen to them, they got seized last month',
];

// ---------------------------------------------------------------------------
// Reacting to the world
// ---------------------------------------------------------------------------

/**
 * Things the relay notices. Fired from real game events, so the room comments
 * on what the player actually just did instead of talking into the void.
 */
export type IrcReaction =
  | 'first_job'
  | 'job_done'
  | 'big_score'
  | 'heat_high'
  | 'caught'
  | 'bailed'
  | 'sector_hot'
  | 'rival_spotted'
  | 'rating_up';

export interface ReactionBeat {
  channel: string;
  /** `{n}` is substituted with the event's number (payout, heat, sector…). */
  lines: string[];
}

export const REACTIONS: Record<IrcReaction, ReactionBeat[]> = {
  first_job: [
    {
      channel: 'uplink',
      lines: [
        'new handle just closed their first contract. the ticker picked it up.',
        'they always look so pleased at this point',
      ],
    },
  ],
  job_done: [
    { channel: 'uplink', lines: ['another one off the board. somebody is working tonight.'] },
    { channel: 'uplink', lines: ['ticker just moved. that was one of ours.', 'clean, apparently. we will see in an hour.'] },
    { channel: 'market', lines: ['fresh material hitting the fence. i can smell it.'] },
    { channel: 'underground', lines: ['a box went quiet on the wire just now. somebody was efficient.'] },
  ],
  big_score: [
    {
      channel: 'market',
      lines: ['somebody just cleared ¢{n} on a single contract', 'and will spend it on hardware they do not need. they always do.'],
    },
    { channel: 'uplink', lines: ['¢{n} on one job. either brilliant or about to be very traceable.'] },
  ],
  heat_high: [
    {
      channel: 'uplink',
      lines: ['whoever is running at {n} heat needs to sit down for an hour', 'the gov nodes can feel you coming'],
    },
    { channel: 'underground', lines: ['there is a hot handle on this relay and i would like them to leave'] },
  ],
  caught: [
    {
      channel: 'uplink',
      lines: ['somebody just took a full trace and lived', 'that is a story. it is also a warning.'],
    },
    { channel: 'underground', lines: ['heard a bar filled all the way tonight. gateway survived. barely.'] },
  ],
  bailed: [
    { channel: 'uplink', lines: ['clean bail on the wire just now. good. that is the skill nobody trains.'] },
  ],
  sector_hot: [
    { channel: 'market', lines: ['{n} is moving. i said it would move.', 'you said that about four sectors'] },
  ],
  rival_spotted: [
    {
      channel: 'uplink',
      lines: ['there is a hunter on the board tonight, racing contracts', 'do not brush past them. they log everything they pass.'],
    },
  ],
  rating_up: [
    { channel: 'uplink', lines: ['somebody just crossed into the tier where the jobs start biting back'] },
    { channel: 'market', lines: ['new name showing up on the good contracts. about time.'] },
  ],
};

/** Presence flavour — handles drifting in and out keeps the room breathing. */
export const PRESENCE_JOIN = [
  'has joined',
  'has joined [via tor-exit]',
  'has joined [reconnecting]',
];

export const PRESENCE_PART = [
  'has quit [connection reset]',
  'has quit [ping timeout]',
  'has quit [going dark]',
  'has quit [Leaving]',
  'has quit [gateway seized]',
];
