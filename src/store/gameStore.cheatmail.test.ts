import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useCheatStore } from './cheatStore';
import { useUIStore } from './uiStore';
import { CHEAT_BOARD_MAIL } from '../engine/CheatBoardMail';
import { CHEATS } from '../data/cheats';

/**
 * The board arrives by mail on the first hook a player ever lands, and opening
 * the mail installs it. Mirrors the music-mail suite, which is the direct
 * analogue — same attachment-on-open contract, same reload-proof idempotency.
 */

const anyHook = CHEATS[0]!;

const boardMail = () => useGameStore.getState().mail.filter((m) => m.attachmentBoard);

describe('the PHANTOM DEBUG BOARD arrives by mail', () => {
  beforeEach(() => {
    useGameStore.setState({ mail: [] });
    useCheatStore.getState().reset();
    useUIStore.setState({ toasts: [] });
  });

  it('stays quiet until a hook is landed', () => {
    expect(boardMail()).toHaveLength(0);
  });

  it('the first landed hook delivers it', () => {
    useCheatStore.getState().applyCheat(anyHook);

    const mails = boardMail();
    expect(mails).toHaveLength(1);
    expect(mails[0]!.from).toBe(CHEAT_BOARD_MAIL.from);
    expect(mails[0]!.read).toBe(false);
  });

  it('never delivers twice, however many hooks are landed', () => {
    for (const c of CHEATS) useCheatStore.getState().applyCheat(c);
    expect(boardMail()).toHaveLength(1);
  });

  it('opening it installs the board', () => {
    useCheatStore.getState().applyCheat(anyHook);
    expect(useCheatStore.getState().boardInstalled).toBe(false);

    useGameStore.getState().markMailRead(boardMail()[0]!.id);

    expect(useCheatStore.getState().boardInstalled).toBe(true);
  });

  it('re-opening it does not re-toast or re-install', () => {
    useCheatStore.getState().applyCheat(anyHook);
    const id = boardMail()[0]!.id;
    useGameStore.getState().markMailRead(id);
    useUIStore.setState({ toasts: [] });

    useGameStore.getState().markMailRead(id);

    expect(useCheatStore.getState().boardInstalled).toBe(true);
    expect(useUIStore.getState().toasts).toHaveLength(0);
  });

  it('does not re-fire once the board is installed — a reload cannot re-deliver it', () => {
    // Simulate a loaded save: board in, inbox empty (mail was archived away).
    useCheatStore.setState({ boardInstalled: true });
    useGameStore.setState({ mail: [] });

    useCheatStore.getState().applyCheat(anyHook);

    expect(boardMail()).toHaveLength(0);
  });

  it('the hook itself still fires for a player who never opens the mail', () => {
    // The board gates the collection UI, never the hooks.
    useGameStore.setState({ credits: 0 });
    const money = CHEATS.find((c) => c.effect.kind === 'credits')!;

    useCheatStore.getState().applyCheat(money);

    expect(useCheatStore.getState().boardInstalled).toBe(false);
    expect(useGameStore.getState().credits).toBeGreaterThan(0);
    expect(useCheatStore.getState().usedCodeIds).toContain(money.id);
  });

  it('the board is not in the purchasable hardware axes', async () => {
    // It is unobtainable by every other means, at any price. If it ever becomes
    // a hardware slot, this fails and the fiction needs rewriting.
    const { usePlayerStore } = await import('./playerStore');
    const hw = usePlayerStore.getState().hardware as unknown as Record<string, unknown>;
    expect(Object.keys(hw)).not.toContain('debugBoard');
    expect(Object.keys(hw)).not.toContain('board');
  });
});
