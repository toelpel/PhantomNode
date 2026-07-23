import {
  AMBIENT_LINES,
  CHATTER_HANDLES,
  GHOST_CHANNEL_ID,
  GHOST_TAUNTS,
  REPLY_LINES,
  TRAINER_ACCEPT_BEAT,
  TRAINER_COMPLETE_BEATS,
  TRAINER_HANDLE,
} from '../data/irc';
import { SECTOR_META } from '../types/sector';
import type { Sector } from '../types/sector';
import { useIrcStore } from '../store/ircStore';
import { useNemesisStore } from '../store/nemesisStore';
import { BrokerMarket } from './BrokerMarket';
import { SoundEngine } from './SoundEngine';
import { CHEATS } from '../data/cheats';
import { getUndiscoveredHooks } from './CheatEngine';

type Rand = () => number;

/** Pick a random element, or undefined for an empty list. Rand is injectable. */
function pick<T>(arr: readonly T[], rand: Rand = Math.random): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(rand() * arr.length)];
}

/** Pure: choose an ambient line for a channel. Exported for tests. */
export function pickAmbient(
  channel: string,
  rand: Rand = Math.random,
): string | undefined {
  return pick(AMBIENT_LINES[channel] ?? [], rand);
}

/** Pure: the SHARD headline announcing a sector's demand. Exported for tests. */
export function brokerHeadline(sector: Sector, multiplier: number): string {
  const label = SECTOR_META[sector].label;
  const pct = Math.round((multiplier - 1) * 100);
  if (multiplier >= 1.6) return `${label} is HOT — paying +${pct}% over baseline. bring me dumps.`;
  if (multiplier >= 1.25) return `${label} running warm, +${pct}% premium while it lasts.`;
  return `${label} demand cooling off. hold what you have.`;
}

/** Pure: a canned reply to a player line. Exported for tests. */
export function pickReply(rand: Rand = Math.random): string {
  return pick(REPLY_LINES, rand) ?? 'noted.';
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

/** Post a multi-line "beat" — first line now, the rest staggered so it reads
 * like typing rather than a paste. */
function emitBeat(channel: string, from: string, lines: string[], tick: number): void {
  lines.forEach((text, i) => {
    if (i === 0) {
      useIrcStore.getState().emit({ channel, from, text, tick });
    } else {
      setTimeout(() => {
        useIrcStore.getState().emit({ channel, from, text, tick });
      }, i * 1400);
    }
  });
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
    setTimeout(() => {
      emitBeat('uplink', TRAINER_HANDLE, TRAINER_COMPLETE_BEATS[step]!, tick);
    }, i * 3000);
  });
  irc.setTrainerCompleteStep(toFire[toFire.length - 1]! + 1);
}

const AMBIENT_CHANNELS = ['uplink', 'market', 'underground'] as const;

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

/**
 * Called from gameStore.tick. Decides whether the relay should say anything
 * this tick — ambient banter, a broker demand shift, or GHOST_7 surfacing.
 *
 * `prevTick` is the clock value before this step. It defaults to `tick - 1` so
 * a caller that doesn't have it still behaves exactly as the old modulo did at
 * 1× speed.
 */
export function tickIrc(tick: number, prevTick: number = tick - 1): void {
  const irc = useIrcStore.getState();
  const nemesis = useNemesisStore.getState();

  // GHOST_7 makes contact → unlock the private channel once.
  if (nemesis.contacted && !irc.ghostUnlocked) {
    irc.unlockGhost();
    irc.emit({
      channel: GHOST_CHANNEL_ID,
      from: 'GHOST_7',
      text: 'i opened a private line. do not bother closing it.',
      tick,
    });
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
    }
    return;
  }

  // GHOST_7 taunts once she is active and hostile.
  if (irc.ghostUnlocked && nemesis.hostility > 40 && crossed(prevTick, tick, 120)) {
    if (Math.random() < 0.6) {
      const taunt = pick(GHOST_TAUNTS) ?? 'you are a pattern.';
      irc.emit({ channel: GHOST_CHANNEL_ID, from: 'GHOST_7', text: taunt, tick });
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
      irc.emit({
        channel: 'underground',
        from: pick(CHATTER_HANDLES) ?? 'NOVAKAIN',
        text: hint,
        tick,
      });
      return;
    }
  }

  // Ambient banter — sparse, so the channels feel alive without spamming.
  if (crossed(prevTick, tick, 6) && Math.random() < 0.45) {
    const channel = pick(AMBIENT_CHANNELS) ?? 'uplink';
    const line = pickAmbient(channel);
    const from = pick(CHATTER_HANDLES) ?? 'NOVAKAIN';
    if (line) irc.emit({ channel, from, text: line, tick });
  }
}

/**
 * The player typed a line into a channel. Post it, then maybe draw a reply a
 * beat later so the room feels responsive. Called from the IRC component.
 */
export function submitPlayerLine(channel: string, text: string, tick: number): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  const irc = useIrcStore.getState();
  SoundEngine.uiClick();
  irc.emit({ channel, from: 'you', text: trimmed, tick, self: true });

  // GHOST_7 always bites in her channel; ambient channels reply sometimes.
  if (channel === GHOST_CHANNEL_ID) {
    const taunt = pick(GHOST_TAUNTS) ?? 'you are a pattern.';
    setTimeout(() => {
      useIrcStore.getState().emit({
        channel,
        from: 'GHOST_7',
        text: taunt,
        tick,
      });
    }, 900);
    return;
  }

  if (Math.random() < 0.6) {
    const from = pick(CHATTER_HANDLES) ?? 'NOVAKAIN';
    const reply = pickReply();
    setTimeout(() => {
      useIrcStore.getState().emit({ channel, from, text: reply, tick });
    }, 700 + Math.random() * 700);
  }
}
