import { create } from 'zustand';

/**
 * Mobile Shell view state (PRD #21). Kept in its own tiny store so the status
 * bar (which owns the menu button) and the shell (which owns the view router)
 * can share tab + system-menu state without prop drilling. Desktop never
 * touches this.
 */
export type MobileTab = 'net' | 'contracts' | 'mail' | 'market' | 'more';

interface MobileState {
  tab: MobileTab;
  setTab: (t: MobileTab) => void;
  /** The pause / system menu opened from the status bar (Esc has no touch
   *  equivalent, so this is the way in on mobile). */
  systemMenuOpen: boolean;
  openSystemMenu: () => void;
  closeSystemMenu: () => void;
}

export const useMobileStore = create<MobileState>((set) => ({
  tab: 'net',
  setTab: (t) => set({ tab: t, systemMenuOpen: false }),
  systemMenuOpen: false,
  openSystemMenu: () => set({ systemMenuOpen: true }),
  closeSystemMenu: () => set({ systemMenuOpen: false }),
}));
