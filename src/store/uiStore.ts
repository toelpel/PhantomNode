import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'warning' | 'achievement' | 'event';

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  body?: string;
  ttl: number; // ms remaining
}

interface UIState {
  toasts: Toast[];
  achievements: string[];
  showHotkeys: boolean;
  crtEnabled: boolean;
  pushToast: (t: Omit<Toast, 'id' | 'ttl'> & { ttl?: number }) => void;
  removeToast: (id: string) => void;
  tickToasts: (deltaMs: number) => void;
  unlockAchievement: (id: string, title: string, body?: string) => boolean;
  toggleHotkeys: () => void;
  toggleCrt: () => void;
  resetUI: () => void;
}

let SEQ = 0;

/**
 * CRT scanline defaults OFF when the user asked for reduced motion, else ON.
 * Guarded for non-browser (test / SSR) environments where matchMedia is absent.
 */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export const useUIStore = create<UIState>((set, get) => ({
  toasts: [],
  achievements: [],
  showHotkeys: false,
  crtEnabled: !prefersReducedMotion(),

  pushToast: (t) => {
    const id = `toast-${++SEQ}`;
    set((s) => ({
      toasts: [
        ...s.toasts.slice(-4),
        { id, kind: t.kind, title: t.title, body: t.body, ttl: t.ttl ?? 5000 },
      ],
    }));
  },

  removeToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  tickToasts: (deltaMs) =>
    set((s) => ({
      toasts: s.toasts
        .map((t) => ({ ...t, ttl: t.ttl - deltaMs }))
        .filter((t) => t.ttl > 0),
    })),

  unlockAchievement: (id, title, body) => {
    if (get().achievements.includes(id)) return false;
    set((s) => ({ achievements: [...s.achievements, id] }));
    get().pushToast({
      kind: 'achievement',
      title: `ACHIEVEMENT — ${title}`,
      body,
      ttl: 6500,
    });
    return true;
  },

  toggleHotkeys: () => set((s) => ({ showHotkeys: !s.showHotkeys })),

  toggleCrt: () => set((s) => ({ crtEnabled: !s.crtEnabled })),

  resetUI: () =>
    set((s) => ({
      toasts: [],
      achievements: [],
      showHotkeys: false,
      // Keep the CRT preference across identity resets — it's an accessibility
      // setting, not game state.
      crtEnabled: s.crtEnabled,
    })),
}));
