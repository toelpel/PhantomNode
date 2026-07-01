import { describe, it, expect } from 'vitest';
import { BackdoorEngine } from './BackdoorEngine';

describe('BackdoorEngine.plant', () => {
  it('expires PERSIST_TICKS after it is planted', () => {
    const bd = BackdoorEngine.plant(100);
    expect(bd.plantedTick).toBe(100);
    expect(bd.expiresTick).toBe(100 + BackdoorEngine.PERSIST_TICKS);
  });
});

describe('BackdoorEngine.isLive', () => {
  it('is dead when there is no foothold', () => {
    expect(BackdoorEngine.isLive(undefined, 0)).toBe(false);
  });

  it('is live right after planting and just before it expires', () => {
    const bd = BackdoorEngine.plant(100);
    expect(BackdoorEngine.isLive(bd, 100)).toBe(true);
    expect(BackdoorEngine.isLive(bd, bd.expiresTick - 1)).toBe(true);
  });

  it('goes cold exactly at the expiry tick', () => {
    const bd = BackdoorEngine.plant(100);
    expect(BackdoorEngine.isLive(bd, bd.expiresTick)).toBe(false);
    expect(BackdoorEngine.isLive(bd, bd.expiresTick + 50)).toBe(false);
  });
});

describe('BackdoorEngine.remainingTicks', () => {
  it('counts down and floors at zero', () => {
    const bd = BackdoorEngine.plant(100);
    expect(BackdoorEngine.remainingTicks(bd, 100)).toBe(BackdoorEngine.PERSIST_TICKS);
    expect(BackdoorEngine.remainingTicks(bd, 100 + 200)).toBe(
      BackdoorEngine.PERSIST_TICKS - 200,
    );
    expect(BackdoorEngine.remainingTicks(bd, bd.expiresTick + 999)).toBe(0);
  });

  it('is zero for an absent foothold', () => {
    expect(BackdoorEngine.remainingTicks(undefined, 100)).toBe(0);
  });
});
