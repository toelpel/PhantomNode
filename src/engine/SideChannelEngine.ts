import type { WorldServer } from '../types/network';

/**
 * Cooldown math for the sector SIDE CHANNELS — the freelance smash-and-grabs in
 * the AccessTerminal (SWEEP DORMANT, SKIM HOT WALLET, …). Pure + engine-side so
 * it's unit-testable and free of store/React coupling.
 *
 * The problem it fixes: a channel paid out every time you reached `access`, so
 * reconnecting to the same box (foothold re-entry is cheap) turned it into an
 * infinite-money button. Now each channel goes on a per-server cooldown once
 * pulled — you drained that dormant account, it'll be a while before there's
 * anything left to skim. The cooldown persists on the server (survives saves,
 * survives disconnect/reconnect), keyed per channel so pulling one doesn't lock
 * the others on the same host.
 */
export const SideChannelEngine = {
  /**
   * In-game ticks a channel stays spent on a given host. 1 tick = 1 in-game
   * minute, so this is 4 days of in-game time (~48 min real playtime) — long
   * enough that you can't stand on one box and farm it, short enough that the
   * world eventually refills. Tunable in one place.
   */
  COOLDOWN_TICKS: 4 * 24 * 60, // 5760

  /** Tick this channel becomes usable again on this server (0 = never used). */
  cooldownUntil(server: WorldServer, channelId: string): number {
    return server.sideChannelCooldowns?.[channelId] ?? 0;
  },

  /** Is this channel currently spent (on cooldown) on this server? */
  isOnCooldown(server: WorldServer, channelId: string, nowTick: number): boolean {
    return nowTick < this.cooldownUntil(server, channelId);
  },

  /** Ticks left before the channel refills (0 once ready / never used). */
  remainingTicks(server: WorldServer, channelId: string, nowTick: number): number {
    return Math.max(0, this.cooldownUntil(server, channelId) - nowTick);
  },

  /** Human-readable "refills in …" for the button label (in-game time). */
  formatRemaining(ticks: number): string {
    if (ticks <= 0) return 'ready';
    const days = Math.floor(ticks / (24 * 60));
    const hours = Math.floor((ticks % (24 * 60)) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h`;
    return `${ticks}m`;
  },
};
