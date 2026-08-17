import {
  AMBIENT_LINES,
  CHATTER_HANDLES,
  EXCHANGES,
  GHOST_CHANNEL_ID,
  GHOST_STANDING_LINES,
  GHOST_TAUNTS,
  INTENT_KEYWORDS,
  INTENT_REPLIES,
  PILE_ON_LINES,
  PRESENCE_JOIN,
  PRESENCE_PART,
  REACTIONS,
  REPLY_LINES,
  ROOM_STANDING_LINES,
  TRAINER_ACCEPT_BEAT,
  TRAINER_COMPLETE_BEATS,
  TRAINER_HANDLE,
  personaFor,
  personasIn,
} from '../data/irc';
import type {
  IrcCondition,
  IrcExchange,
  IrcIntent,
  IrcReaction,
} from '../data/irc';
import { SECTOR_META } from '../types/sector';
import type { Sector } from '../types/sector';
import { useIrcStore } from '../store/ircStore';
import { useNemesisStore } from '../store/nemesisStore';
import { BrokerMarket } from './BrokerMarket';
import { SoundEngine } from './SoundEngine';
import { CHEATS } from '../data/cheats';
import { getUndiscoveredHooks } from './CheatEngine';
import { EthicsEngine, ETHICS_RUNGS, type RungCrossing } from './EthicsEngine';

type Rand = () => number;

/** Pick a random element, or undefined for an empty list. Rand is injectable. */
function pick<T>(arr: readonly T[], rand: Rand = Math.random): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(rand() * arr.length)];
}

// ---------------------------------------------------------------------------
// No-repeat memory
// ---------------------------------------------------------------------------

/**
 * How many recent picks a pool remembers before it is allowed to repeat one.
 *
 * Random-with-replacement over a small pool is why the relay felt like a
 * broken record: with seventeen lines and a pick every few seconds, the
 * birthday problem hands you a repeat inside a minute. Remembering roughly
 * two-thirds of the pool means you walk most of it before anything comes back,
 * which is what "not repetitive" actually means to an ear.
 *
 * Deliberately not the whole pool: a strict cycle is its own kind of pattern.
 */
export function recentCapFor(poolSize: number): number {
  if (poolSize <= 1) return 0;
  return Math.max(1, Math.min(poolSize - 1, Math.floor(poolSize * 0.65)));
}

/**
 * Pure: pick an item that is not in `recent`. Falls back to the full pool when
 * everything has been used, so this can never fail to return from a non-empty
 * pool. Exported for tests.
 */
export function pickFresh<T>(
  pool: readonly T[],
  recent: readonly T[],
  rand: Rand = Math.random,
): T | undefined {
  if (pool.length === 0) return undefined;
  const fresh = pool.filter((x) => !recent.includes(x));
  return pick(fresh.length > 0 ? fresh : pool, rand);
}

/** Per-pool ring of recently-used keys. Module state; cleared on reset. */
const RECENT = new Map<string, string[]>();

function remember(poolKey: string, id: string, poolSize: number): void {
  const cap = recentCapFor(poolSize);
  const ring = RECENT.get(poolKey) ?? [];
  ring.push(id);
  while (ring.length > cap) ring.shift();
  RECENT.set(poolKey, ring);
}

/** Draw from a pool without repeating recent picks, and record the draw. */
function draw<T>(poolKey: string, pool: readonly T[], keyOf: (x: T) => string): T | undefined {
  const recent = RECENT.get(poolKey) ?? [];
  const fresh = pool.filter((x) => !recent.includes(keyOf(x)));
  const chosen = pick(fresh.length > 0 ? fresh : pool);
  if (chosen) remember(poolKey, keyOf(chosen), pool.length);
  return chosen;
}

const identity = (s: string) => s;

/** Pure: choose an ambient line for a channel. Exported for tests. */
export function pickAmbient(
  channel: string,
  rand: Rand = Math.random,
): string | undefined {
  return pick(AMBIENT_LINES[channel] ?? [], rand);
}

// ---------------------------------------------------------------------------
// Casting and pacing
// ---------------------------------------------------------------------------

export interface CastLine {
  from: string;
  text: string;
  /** True when this line answers the previous speaker. */
  at?: boolean;
}

/**
 * Pure: assign distinct handles to an exchange's speaker slots.
 *
 * Slots pinned in `ex.cast` always get their authored handle — some lines only
 * make sense from one character (the fence quoting terms, the rookie asking the
 * rookie question). Unpinned slots draw distinct handles from the channel's
 * regulars. Returns null when the channel cannot field enough distinct people,
 * so the caller can fall back rather than have one handle answer itself.
 *
 * Exported for tests.
 */
export function castExchange(
  ex: IrcExchange,
  pool: readonly string[],
  rand: Rand = Math.random,
): CastLine[] | null {
  const slots = Math.max(...ex.lines.map((l) => l.who)) + 1;
  const assigned: (string | undefined)[] = [];
  const taken = new Set<string>();

  // Pinned slots first, so they cannot be stolen by a random draw.
  for (let i = 0; i < slots; i++) {
    const pinned = ex.cast?.[i] ?? null;
    if (pinned) {
      assigned[i] = pinned;
      taken.add(pinned);
    }
  }
  for (let i = 0; i < slots; i++) {
    if (assigned[i]) continue;
    const free = pool.filter((h) => !taken.has(h));
    const chosen = pick(free, rand);
    if (!chosen) return null;
    assigned[i] = chosen;
    taken.add(chosen);
  }

  return ex.lines.map((l) => ({
    from: assigned[l.who]!,
    text: l.text,
    at: l.at,
  }));
}

/**
 * Pure: how long a handle spends composing a line, in milliseconds.
 *
 * Scales with length so a one-word answer snaps back and a paragraph takes a
 * beat, and with the persona's `pace` so terse handles feel terse. Clamped at
 * both ends — instant replies read as a script, and nobody waits eight seconds
 * for "mm.". Exported for tests.
 */
export function typingMsFor(text: string, pace = 1): number {
  const raw = 480 + text.length * 24;
  return Math.round(Math.min(3400, Math.max(650, raw)) * pace);
}

// ---------------------------------------------------------------------------
// World conditions
// ---------------------------------------------------------------------------

/**
 * What the relay knows about the player's run. Passed in from `gameStore.tick`
 * rather than imported: `playerStore` reaches `networkStore` reaches
 * `gameStore`, and reading it from here would close that ring. Same reason the
 * file system takes its world seed as a snapshot.
 */
export interface IrcWorldContext {
  rating: number;
  heat: number;
  hacks: number;
  ghostContacted: boolean;
  /**
   * The underground standing, as a value (#324). The engine turns it into a
   * rung immediately and every gate compares rungs — the number never reaches a
   * line, and two standings on the same rung must be indistinguishable in here.
   */
  ethics: number;
}

const NEUTRAL_CONTEXT: IrcWorldContext = {
  rating: 0,
  heat: 0,
  hacks: 0,
  ghostContacted: false,
  ethics: 0,
};

/** Pure: does the world currently satisfy a content gate? Exported for tests. */
export function conditionMet(
  when: IrcCondition | undefined,
  ctx: IrcWorldContext,
): boolean {
  if (!when) return true;
  if (when.minRating !== undefined && ctx.rating < when.minRating) return false;
  if (when.minHeat !== undefined && ctx.heat < when.minHeat) return false;
  if (when.minHacks !== undefined && ctx.hacks < when.minHacks) return false;
  if (when.ghost && !ctx.ghostContacted) return false;
  // Standing gates CONTENT, never a channel: the relay stays readable at every
  // rung, it just says different things about you.
  if (when.minRung && !EthicsEngine.atLeastRung(ctx.ethics, when.minRung)) return false;
  if (
    when.maxRung &&
    EthicsEngine.rungIndexFor(ctx.ethics) > ETHICS_RUNGS.indexOf(when.maxRung)
  ) {
    return false;
  }
  return true;
}

/** Pure: the exchanges a channel may currently run. Exported for tests. */
export function eligibleExchanges(
  channel: string,
  ctx: IrcWorldContext,
): IrcExchange[] {
  return EXCHANGES.filter(
    (e) => e.channel === channel && conditionMet(e.when, ctx),
  );
}

// ---------------------------------------------------------------------------
// Reading the player
// ---------------------------------------------------------------------------

/**
 * Pure: what the player's line is about.
 *
 * Keyword sets are checked in authored order, so specific topics beat the
 * catch-alls. A trailing question mark with no topic match still gets a
 * question-shaped answer rather than a shrug. Exported for tests.
 */
export function classifyIntent(text: string): IrcIntent {
  const norm = ` ${text.toLowerCase().replace(/[^a-z0-9?\s]/g, ' ')} `.replace(
    /\s+/g,
    ' ',
  );
  for (const { intent, words } of INTENT_KEYWORDS) {
    if (words.some((w) => norm.includes(w))) return intent;
  }
  if (text.trim().endsWith('?')) return 'question';
  return 'idle';
}

/** Pure: a canned reply to a player line. Exported for tests. */
export function pickReply(rand: Rand = Math.random): string {
  return pick(REPLY_LINES, rand) ?? 'noted.';
}

/** Pure: a reply drawn from the pool for an intent. Exported for tests. */
export function replyForIntent(
  intent: IrcIntent,
  rand: Rand = Math.random,
): string {
  const pool = INTENT_REPLIES[intent] ?? INTENT_REPLIES.idle;
  return pick(pool, rand) ?? 'noted.';
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

/**
 * Pending posts, so a reset (new identity, loaded save) does not have the
 * previous run's conversation land in the new one's channels.
 */
const PENDING = new Set<ReturnType<typeof setTimeout>>();

function later(fn: () => void, ms: number): void {
  const id = setTimeout(() => {
    PENDING.delete(id);
    fn();
  }, ms);
  PENDING.add(id);
}

/**
 * Drop every scheduled line and forget the pool history.
 *
 * Called next to `ircStore.reset` (from `gameStore`, which already imports both
 * — the store must not reach back into the engine). Without it the outgoing
 * run's half-finished conversation lands in the new identity's channels.
 */
export function cancelPending(): void {
  PENDING.forEach((id) => clearTimeout(id));
  PENDING.clear();
  RECENT.clear();
  BUSY_UNTIL.clear();
}

/**
 * Wall-clock time until each channel is free again.
 *
 * Without this two conversations interleave in one channel and the result is
 * word salad — which is worse than the repetition it replaced. One thread per
 * channel at a time; other channels are unaffected, so the relay as a whole is
 * still busy.
 */
const BUSY_UNTIL = new Map<string, number>();

function channelBusy(channel: string): boolean {
  return (BUSY_UNTIL.get(channel) ?? 0) > Date.now();
}

/**
 * Post a cast conversation: each speaker "types" for a moment, then the line
 * lands. The typing indicator is the cheap part that sells it — a room where
 * you can see somebody composing an answer reads as inhabited even before the
 * answer arrives.
 *
 * `openerReplyTo` is who the *first* line answers, when it answers somebody
 * outside this conversation — the player, in `submitPlayerLine`. Without it the
 * reply that opens a fresh thread loses its `↳` marker, because there is no
 * previous speaker inside the thread yet.
 */
function runConversation(
  channel: string,
  lines: CastLine[],
  tick: number,
  openerReplyTo?: string,
): void {
  if (lines.length === 0) return;
  const irc = useIrcStore.getState();
  let at = 0;
  let prev: string | null = openerReplyTo ?? null;

  lines.forEach((line, i) => {
    const pace = personaFor(line.from)?.pace ?? 1;
    const compose = typingMsFor(line.text, pace);
    // A pause between turns — people read before they answer.
    const gap = i === 0 ? 0 : 260 + Math.random() * 520;
    const showTypingAt = at + gap;
    const landAt = showTypingAt + compose;

    later(() => useIrcStore.getState().setTyping(channel, line.from), showTypingAt);
    const replyTo = line.at ? (prev ?? undefined) : undefined;
    later(() => {
      const s = useIrcStore.getState();
      s.emit({ channel, from: line.from, text: line.text, tick, replyTo });
      // Only clear if nobody else has started typing since.
      if (s.typing[channel] === line.from) s.setTyping(channel, null);
    }, landAt);

    prev = line.from;
    at = landAt;
  });

  // Only ever extend: a short player reply must not shorten the window a long
  // ambient conversation reserved, or the two interleave into word salad.
  BUSY_UNTIL.set(
    channel,
    Math.max(BUSY_UNTIL.get(channel) ?? 0, Date.now() + at + 600),
  );
  // Seed the indicator immediately for the first speaker so the channel does
  // not sit silent for a beat before anything visibly happens.
  irc.setTyping(channel, lines[0]!.from);
}

/**
 * Try to run a multi-turn exchange in a channel. Returns false when the channel
 * is busy, has nothing eligible, or cannot field enough distinct speakers — the
 * caller then falls back to a single ambient line.
 */
function tryExchange(channel: string, tick: number, ctx: IrcWorldContext): boolean {
  if (channelBusy(channel)) return false;
  const pool = eligibleExchanges(channel, ctx);
  if (pool.length === 0) return false;
  const ex = draw(`ex:${channel}`, pool, (e) => e.id);
  if (!ex) return false;
  const handles = personasIn(channel).map((p) => p.handle);
  const cast = castExchange(ex, handles);
  if (!cast) return false;
  runConversation(channel, cast, tick);
  return true;
}

/** A single muttered line from one handle. The minority case now. */
function soloLine(channel: string, tick: number): void {
  if (channelBusy(channel)) return;
  const line = draw(`amb:${channel}`, AMBIENT_LINES[channel] ?? [], identity);
  if (!line) return;
  const handles = personasIn(channel).map((p) => p.handle);
  const from = draw(`who:${channel}`, handles.length > 0 ? handles : CHATTER_HANDLES, identity);
  if (!from) return;
  runConversation(channel, [{ from, text: line }], tick);
}

// ---------------------------------------------------------------------------
// Trainer beats (unchanged behaviour, now routed through the pacing)
// ---------------------------------------------------------------------------

/** Pure: the SHARD headline announcing a sector's demand. Exported for tests. */
export function brokerHeadline(sector: Sector, multiplier: number): string {
  const label = SECTOR_META[sector].label;
  const pct = Math.round((multiplier - 1) * 100);
  if (multiplier >= 1.6) return `${label} is HOT — paying +${pct}% over baseline. bring me dumps.`;
  if (multiplier >= 1.25) return `${label} running warm, +${pct}% premium while it lasts.`;
  return `${label} demand cooling off. hold what you have.`;
}

/**
 * Pure: which completion-beat indices should fire, given how many have already
 * fired and how many jobs are now done. Exported for tests. Returns a catch-up
 * range so no beat is skipped if the count jumps by more than one.
 */
export function trainerBeatsToFire(
  firedStep: number,
  completedCount: number,
): number[] {
  const out: number[] = [];
  for (
    let step = firedStep;
    step < TRAINER_COMPLETE_BEATS.length && completedCount > step;
    step++
  ) {
    out.push(step);
  }
  return out;
}

/** Post a multi-line "beat" — typed out rather than pasted. */
function emitBeat(channel: string, from: string, lines: string[], tick: number): void {
  runConversation(
    channel,
    lines.map((text) => ({ from, text })),
    tick,
  );
}

/** Player accepted their first contract — the trainer explains bounce routes. */
export function trainerOnAccept(tick: number): void {
  const irc = useIrcStore.getState();
  if (irc.trainerAcceptFired) return;
  irc.setTrainerAcceptFired();
  emitBeat('uplink', TRAINER_HANDLE, TRAINER_ACCEPT_BEAT, tick);
}

/** A job just completed — fire the matching trainer beat(s), then graduate. */
export function trainerOnComplete(completedCount: number, tick: number): void {
  const irc = useIrcStore.getState();
  const toFire = trainerBeatsToFire(irc.trainerCompleteStep, completedCount);
  if (toFire.length === 0) return;
  toFire.forEach((step, i) => {
    // Stagger multiple beats (rare catch-up case) so they don't collide.
    later(() => {
      emitBeat('uplink', TRAINER_HANDLE, TRAINER_COMPLETE_BEATS[step]!, tick);
    }, i * 9000);
  });
  irc.setTrainerCompleteStep(toFire[toFire.length - 1]! + 1);
}

// ---------------------------------------------------------------------------
// Reacting to the world
// ---------------------------------------------------------------------------

/**
 * The relay notices something the player did.
 *
 * Called from real game events, which is the whole point: a room that comments
 * on your actual last job is a room you are in, and no amount of ambient
 * one-liners buys that. `n` is substituted into `{n}` — a payout, a heat
 * reading, a sector name.
 */
export function ircReact(
  kind: IrcReaction,
  tick: number,
  n?: string | number,
): void {
  const beats = REACTIONS[kind] ?? [];
  const beat = draw(`react:${kind}`, beats, (b) => b.lines.join('|'));
  if (!beat) return;
  if (channelBusy(beat.channel)) return;
  const handles = personasIn(beat.channel).map((p) => p.handle);
  // Reactions are two people noticing the same thing, so they want two voices.
  const speakers: string[] = [];
  for (let i = 0; i < beat.lines.length; i++) {
    const free = handles.filter((h) => !speakers.includes(h));
    const chosen = pick(free.length > 0 ? free : handles);
    if (!chosen) return;
    speakers.push(chosen);
  }
  const sub = (s: string) => s.replace('{n}', String(n ?? ''));
  runConversation(
    beat.channel,
    beat.lines.map((text, i) => ({
      from: speakers[i]!,
      text: sub(text),
      at: i > 0,
    })),
    tick,
  );
}

/**
 * Your standing crossed a rung — the room says so, and GHOST_7 has an opinion
 * (#324). Fired from the same crossing the telegraph mail uses (#327), so it is
 * ONE SHOT PER TRANSITION by construction rather than by a rate limiter: there
 * is no per-tick path into this at all.
 *
 * Deliberately atmosphere. It gates nothing, unlocks nothing, and — the rule
 * that matters most — it never touches GHOST_7's `observedHacks`, so no beat of
 * her story ladder is skipped or brought forward by what the scene thinks of
 * you. The precedent is the debug hooks, which provoke her without counting as
 * a hack.
 */
export function standingReact(crossing: RungCrossing, tick: number): void {
  const sub = (s: string) =>
    s.replaceAll('{rung}', crossing.to).replaceAll('{was}', crossing.from);

  // The room, out loud. Rate-limited only by the crossing itself.
  const beat = draw(
    `standing:${crossing.direction}`,
    ROOM_STANDING_LINES[crossing.direction],
    (lines) => lines.join('|'),
  );
  if (beat && !channelBusy('underground')) {
    const handles = personasIn('underground').map((p) => p.handle);
    const speakers: string[] = [];
    for (let i = 0; i < beat.length; i++) {
      const free = handles.filter((h) => !speakers.includes(h));
      const who = pick(free.length > 0 ? free : handles);
      if (!who) break;
      speakers.push(who);
    }
    if (speakers.length === beat.length) {
      runConversation(
        'underground',
        beat.map((text, i) => ({ from: speakers[i]!, text: sub(text), at: i > 0 })),
        tick,
      );
    }
  }

  // …and the previous owner, in her own channel, if she has opened it.
  ghostOnStanding(crossing, tick);
}

/**
 * GHOST_7 on where you now stand. She was here first; what you made of her box
 * is the most earned reaction in the fiction, and it is SPEECH AND NOTHING
 * ELSE — no hostility, no ladder, no unlock.
 *
 * Silent while her line is closed, which is why the unlock itself calls this:
 * she opens the channel BECAUSE the wire has started saying something about
 * you, so the first thing through it should be her saying what.
 */
export function ghostOnStanding(crossing: RungCrossing, tick: number, delayMs = 4200): void {
  if (!useIrcStore.getState().ghostUnlocked) return;
  const line = draw(
    `ghost:standing:${crossing.direction}`,
    GHOST_STANDING_LINES[crossing.direction],
    identity,
  );
  if (!line) return;
  const text = line.replaceAll('{rung}', crossing.to).replaceAll('{was}', crossing.from);
  later(
    () => runConversation(GHOST_CHANNEL_ID, [{ from: 'GHOST_7', text }], tick),
    delayMs,
  );
}

// ---------------------------------------------------------------------------
// Presence
// ---------------------------------------------------------------------------

/** Somebody drifts in or out. Cheap texture — the member list should breathe. */
function tickPresence(tick: number): void {
  const irc = useIrcStore.getState();
  const channel = pick(['uplink', 'market', 'underground'])!;
  const roster = personasIn(channel).map((p) => p.handle);
  const online = irc.online[channel] ?? roster;
  const away = roster.filter((h) => !online.includes(h));

  // Keep at least two regulars per channel so an exchange can always be cast.
  if (away.length > 0 && (online.length <= 2 || Math.random() < 0.5)) {
    const who = pick(away)!;
    irc.setPresence(channel, who, true);
    irc.emit({
      channel,
      from: who,
      text: `${who} ${pick(PRESENCE_JOIN)}`,
      tick,
      system: true,
    });
  } else if (online.length > 2) {
    const who = pick(online)!;
    irc.setPresence(channel, who, false);
    irc.emit({
      channel,
      from: who,
      text: `${who} ${pick(PRESENCE_PART)}`,
      tick,
      system: true,
    });
  }
}

// ---------------------------------------------------------------------------
// Hook hints
// ---------------------------------------------------------------------------

/**
 * One nudge toward a hook the player has not found, or null.
 *
 * Reads the undiscovered set from the shared snapshot rather than the store,
 * for the same reason the file system does — see `CheatEngine`.
 */
function pickUndiscoveredHint(): string | null {
  const withHints = CHEATS.filter((c) => c.hints.length > 0);
  if (withHints.length === 0) return null;
  const undiscovered = new Set(getUndiscoveredHooks(withHints.map((c) => c.id)));
  const pool = withHints.filter((c) => undiscovered.has(c.id));
  const source = pick(pool.length > 0 ? pool : withHints);
  return source ? (pick(source.hints) ?? null) : null;
}

/**
 * Did the clock pass a multiple of `period` between `prevTick` and `tick`?
 *
 * The game clock advances by `speed`, not by 1, so the obvious `tick % N === 0`
 * silently DROPS every schedule whose period isn't divisible by the current
 * speed: at 4× the tick goes 4, 8, 12 — and a 6-tick schedule fires on 12 and
 * 24 only, i.e. at half rate. Crossing detection is speed-independent, so a
 * schedule means the same thing at 1× and at 4×.
 *
 * Exported for the unit tests; `gameStore.tick` has its own local twin.
 */
export function crossed(prevTick: number, tick: number, period: number): boolean {
  return Math.floor(tick / period) > Math.floor(prevTick / period);
}

const AMBIENT_CHANNELS = ['uplink', 'market', 'underground'] as const;

/**
 * Called from gameStore.tick. Decides whether the relay should say anything
 * this tick — a conversation, ambient banter, a broker demand shift, presence,
 * or GHOST_7 surfacing.
 *
 * `prevTick` is the clock value before this step. It defaults to `tick - 1` so
 * a caller that doesn't have it still behaves exactly as the old modulo did at
 * 1× speed. `ctx` gates content on the player's run; omitted, everything
 * ungated still fires.
 */
export function tickIrc(
  tick: number,
  prevTick: number = tick - 1,
  ctx: IrcWorldContext = NEUTRAL_CONTEXT,
): void {
  const irc = useIrcStore.getState();
  const nemesis = useNemesisStore.getState();

  // GHOST_7 makes contact → unlock the private channel once.
  //
  // Two conditions, and the second is new (#324): she has to have made contact
  // (the plot condition, unchanged and NOT dropped), and the scene has to have
  // an opinion of you worth her time. She does not open a line to somebody
  // nobody has a word for — the wire decides who gets to talk to her, not the
  // calendar. Either direction qualifies: what she is interested in is what
  // her box is being used for, and "notorious" is as interesting as "trusted".
  const remarkable = EthicsEngine.rungIndexFor(ctx.ethics) !== EthicsEngine.NEUTRAL_RUNG_INDEX;
  if (nemesis.contacted && remarkable && !irc.ghostUnlocked) {
    irc.unlockGhost();
    irc.emit({
      channel: GHOST_CHANNEL_ID,
      from: 'GHOST_7',
      text: 'i opened a private line. do not bother closing it.',
      tick,
    });
    // …and then says why. The line opens the moment the wire stops calling you
    // an unknown quantity, so the move she is reacting to is exactly that one.
    const idx = EthicsEngine.rungIndexFor(ctx.ethics);
    ghostOnStanding(
      {
        direction: idx > EthicsEngine.NEUTRAL_RUNG_INDEX ? 'up' : 'down',
        from: ETHICS_RUNGS[EthicsEngine.NEUTRAL_RUNG_INDEX]!,
        to: EthicsEngine.rungFor(ctx.ethics),
        toIndex: idx,
      },
      tick,
      2600,
    );
    return;
  }

  // Broker demand rotates on the BrokerMarket window boundary.
  if (tick > 0 && crossed(prevTick, tick, 240)) {
    const offers = BrokerMarket.currentOffers(tick);
    const hottest = [...offers].sort((a, b) => b.multiplier - a.multiplier)[0];
    if (hottest) {
      irc.emit({
        channel: 'market',
        from: 'SHARD',
        text: brokerHeadline(hottest.sector, hottest.multiplier),
        tick,
      });
      // …and the room argues about it, which is how a price becomes a scene.
      later(() => ircReact('sector_hot', tick, SECTOR_META[hottest.sector].label), 2600);
    }
    return;
  }

  // GHOST_7 taunts once she is active and hostile.
  if (irc.ghostUnlocked && nemesis.hostility > 40 && crossed(prevTick, tick, 120)) {
    if (Math.random() < 0.6) {
      const taunt = draw('ghost', GHOST_TAUNTS, identity) ?? 'you are a pattern.';
      runConversation(GHOST_CHANNEL_ID, [{ from: 'GHOST_7', text: taunt }], tick);
      return;
    }
  }

  // Somebody in #underground reminisces about an old code. Deliberately the
  // rarest thing on the wire — a 900-tick window, and then only sometimes — so
  // a hint reads as a find rather than as a tooltip in a trenchcoat. And it
  // only ever gestures at a door the player has not opened yet.
  if (tick > 0 && crossed(prevTick, tick, 900) && Math.random() < 0.5) {
    const hint = pickUndiscoveredHint();
    if (hint) {
      const from = draw('who:underground', personasIn('underground').map((p) => p.handle), identity);
      irc.emit({
        channel: 'underground',
        from: from ?? 'NOVAKAIN',
        text: hint,
        tick,
      });
      return;
    }
  }

  // A hot identity gets talked about. Rate-limited hard: the point is that the
  // room noticed, and the room noticing every ninety seconds is nagging.
  if (tick > 0 && ctx.heat >= 55 && crossed(prevTick, tick, 300)) {
    ircReact('heat_high', tick, Math.round(ctx.heat));
    return;
  }

  // Handles drift in and out — rarely, so the member list moves without the
  // log turning into a join/part scroller.
  if (tick > 0 && crossed(prevTick, tick, 140) && Math.random() < 0.6) {
    tickPresence(tick);
    return;
  }

  // The relay talks. Mostly in conversations; sometimes somebody just mutters.
  if (crossed(prevTick, tick, 7) && Math.random() < 0.5) {
    const channel = pick(AMBIENT_CHANNELS) ?? 'uplink';
    if (Math.random() < 0.72) {
      if (tryExchange(channel, tick, ctx)) return;
    }
    soloLine(channel, tick);
  }
}

/**
 * The player typed a line into a channel. Post it, then answer it.
 *
 * The reply is chosen from what the line was *about*, and is addressed back at
 * the player, so typing into the relay is a exchange rather than a coin flip
 * against seven brush-offs. Sometimes a second handle piles on — that is what
 * makes a channel feel like more than one person with two accounts.
 */
export function submitPlayerLine(channel: string, text: string, tick: number): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  const irc = useIrcStore.getState();
  SoundEngine.uiClick();
  irc.emit({ channel, from: 'you', text: trimmed, tick, self: true });

  // GHOST_7 always bites in her channel.
  if (channel === GHOST_CHANNEL_ID) {
    const taunt = draw('ghost', GHOST_TAUNTS, identity) ?? 'you are a pattern.';
    runConversation(channel, [{ from: 'GHOST_7', text: taunt, at: true }], tick, 'you');
    return;
  }

  const intent = classifyIntent(trimmed);
  const handles = personasIn(channel).map((p) => p.handle);
  // Anyone but whoever answered last, so one handle does not become the
  // channel's only voice.
  const responder = draw(`resp:${channel}`, handles, identity);
  if (!responder) return;

  const reply = draw(`intent:${intent}`, INTENT_REPLIES[intent] ?? INTENT_REPLIES.idle, identity);
  if (!reply) return;

  const lines: CastLine[] = [{ from: responder, text: reply, at: true }];

  // A second voice chimes in on the opinionated intents.
  const chatty = intent !== 'farewell' && intent !== 'thanks';
  if (chatty && handles.length > 1 && Math.random() < 0.4) {
    const second = pick(handles.filter((h) => h !== responder));
    const pileOn = draw('pileon', PILE_ON_LINES, identity);
    if (second && pileOn) lines.push({ from: second, text: pileOn });
  }

  // The first line answers the player; the pile-on answers that line.
  runConversation(channel, lines, tick, 'you');
}
