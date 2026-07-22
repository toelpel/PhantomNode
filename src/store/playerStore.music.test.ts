import { describe, it, expect, beforeEach } from 'vitest';
import { usePlayerStore, HARDWARE_CAPS } from './playerStore';
import { SOUNDCARD_MAX } from '../engine/SoundcardEngine';

/**
 * The sound card axis and the record collection.
 *
 * The collection doubles as the idempotency record for the early-game mail
 * beats (see `MusicMail`), so "adds once" is not a nicety here — it is what
 * stops a story beat re-firing on every reload.
 */
describe('playerStore — record collection', () => {
  beforeEach(() => usePlayerStore.getState().resetAll());

  it('starts empty', () => {
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([]);
    expect(usePlayerStore.getState().hasTrack('boot-sector')).toBe(false);
  });

  it('adds a track once and reports the second attempt as a no-op', () => {
    expect(usePlayerStore.getState().unlockTrack('hex-bloom')).toBe(true);
    expect(usePlayerStore.getState().unlockTrack('hex-bloom')).toBe(false);
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual(['hex-bloom']);
    expect(usePlayerStore.getState().hasTrack('hex-bloom')).toBe(true);
  });

  it('keeps the order things were collected in', () => {
    usePlayerStore.getState().unlockTrack('a');
    usePlayerStore.getState().unlockTrack('b');
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual(['a', 'b']);
  });

  it('is cleared by a new identity', () => {
    // The card is Gateway hardware and goes down with the Gateway — the
    // collection with it, consistent with every other axis.
    usePlayerStore.getState().unlockTrack('phantom-carrier');
    usePlayerStore.setState({
      hardware: { ...usePlayerStore.getState().hardware, soundcard: 3 },
    });
    usePlayerStore.getState().resetAll();
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([]);
    expect(usePlayerStore.getState().hardware.soundcard).toBe(0);
  });
});

describe('playerStore — sound card axis', () => {
  beforeEach(() => usePlayerStore.getState().resetAll());

  it('starts with no audio hardware', () => {
    expect(usePlayerStore.getState().hardware.soundcard).toBe(0);
  });

  it('agrees with the engine on the cap', () => {
    expect(HARDWARE_CAPS.soundcard).toBe(SOUNDCARD_MAX);
  });

  it('upgrades one tier at a time up to the cap, then refuses', () => {
    for (let i = 0; i < HARDWARE_CAPS.soundcard; i++) {
      expect(usePlayerStore.getState().upgradeHardware('soundcard').ok).toBe(true);
    }
    expect(usePlayerStore.getState().hardware.soundcard).toBe(HARDWARE_CAPS.soundcard);
    expect(usePlayerStore.getState().upgradeHardware('soundcard').ok).toBe(false);
  });

  it('prices the first card at the base rate and doubles from there', () => {
    const costs: number[] = [];
    for (let i = 0; i < HARDWARE_CAPS.soundcard; i++) {
      costs.push(usePlayerStore.getState().hardwareUpgradeCost('soundcard'));
      usePlayerStore.getState().upgradeHardware('soundcard');
    }
    expect(costs).toEqual([1200, 2400, 4800, 9600]);
  });

  it('stays the cheapest axis in the game', () => {
    // A sound card buys atmosphere, not capability. The moment it competes
    // with a cracker for the same credits, the flavour purchase becomes a
    // trade-off nobody wants to make.
    const s = usePlayerStore.getState();
    const others = (
      ['cpuSlots', 'cpuLevel', 'ramGb', 'modemSpeed', 'encryption', 'scanner', 'sensor', 'gpu'] as const
    ).map((slot) => s.hardwareUpgradeCost(slot));
    const card = s.hardwareUpgradeCost('soundcard');
    expect(card).toBeLessThan(Math.min(...others));
  });
});
