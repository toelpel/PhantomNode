import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { useCheatStore } from './cheatStore';
import { VendorEngine } from '../engine/VendorEngine';
import { ETHICS_MIN, ETHICS_MAX } from '../engine/EthicsEngine';
import { SOFTWARE_CATALOG } from '../data/software';
import { ShellEngine } from '../engine/ShellEngine';
import { CHEATS } from '../data/cheats';

/**
 * The gate is enforced at the single mutation site (#323), so no purchase
 * surface — shop, terminal, mobile, or one written next year — can disagree
 * about who may buy what. Same reasoning that put the ethics clamp there.
 */

const gatedTool = () =>
  SOFTWARE_CATALOG.find((s) => !VendorEngine.offerFor(s, ETHICS_MIN).sellable)!;

/** A tool the fence sells at any standing and the starter kit does not include. */
const openTool = () => {
  const owned = new Set(usePlayerStore.getState().software.map((s) => s.id));
  return SOFTWARE_CATALOG.find(
    (s) => !owned.has(s.id) && VendorEngine.offerFor(s, ETHICS_MIN).sellable,
  )!;
};

describe('playerStore — the fence is the same fence everywhere', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
  });

  it('refuses a gated tool through the store action, with the reason', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    const tool = gatedTool();
    const r = usePlayerStore.getState().buySoftware(tool.id);
    expect(r.ok).toBe(false);
    expect(r.refusal).toBeTruthy();
    expect(usePlayerStore.getState().software.some((s) => s.id === tool.id)).toBe(false);
  });

  it('sells the same tool once the standing is there', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MAX);
    const tool = gatedTool();
    expect(usePlayerStore.getState().buySoftware(tool.id).ok).toBe(true);
  });

  it('quotes the vendor price, not the list price', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    const cheap = openTool();
    const r = usePlayerStore.getState().buySoftware(cheap.id);
    expect(r.cost).toBe(VendorEngine.offerFor(cheap, ETHICS_MIN).price);
    expect(r.cost).toBeGreaterThan(cheap.price); // a poor standing pays a premium
  });

  it('never takes away a tool already owned when the standing falls', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MAX);
    const tool = gatedTool();
    usePlayerStore.getState().buySoftware(tool.id);
    usePlayerStore.getState().shiftEthics(ETHICS_MIN - ETHICS_MAX);
    expect(usePlayerStore.getState().software.some((s) => s.id === tool.id)).toBe(true);
  });

  it('refuses through the terminal too, in the same voice', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    const tool = gatedTool();
    const res = ShellEngine.run(`buy ${tool.id}`, { mode: 'gateway' });
    const text = res.lines.map((l) => l.text).join('\n');
    expect(text).toContain(VendorEngine.offerFor(tool, ETHICS_MIN).refusal);
    // …and nothing was bought.
    expect(res.action).toBeUndefined();
  });

  it('quotes the vendor price in the terminal', () => {
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    useGameStore.getState().addCredits(500_000);
    const cheap = openTool();
    const text = ShellEngine.run(`buy ${cheap.id}`, { mode: 'gateway' })
      .lines.map((l) => l.text)
      .join('\n');
    const offer = VendorEngine.offerFor(cheap, ETHICS_MIN);
    expect(text).toContain(offer.price.toLocaleString());
  });

  it('lets the previous owner’s debug hook through the fence', () => {
    // A hook is a door left in the machine, not the market's goodwill — a
    // compromised run must still get the arsenal the hook promises.
    usePlayerStore.getState().shiftEthics(ETHICS_MIN);
    useCheatStore.getState().applyCheat(CHEATS.find((c) => c.id === 'idkfa')!);
    const owned = usePlayerStore.getState().software.map((s) => s.id);
    expect(owned).toContain(gatedTool().id);
  });
});
