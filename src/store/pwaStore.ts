import { create } from 'zustand';

/** The (non-standard but widely-supported) install-prompt event. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** Captured install prompt — present only when the browser offers install. */
  deferredPrompt: BeforeInstallPromptEvent | null;
  installed: boolean;
  setPrompt: (e: BeforeInstallPromptEvent | null) => void;
  setInstalled: (v: boolean) => void;
  /** Fire the native install prompt; clears the deferred event afterwards. */
  promptInstall: () => Promise<void>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  deferredPrompt: null,
  installed: false,
  setPrompt: (e) => set({ deferredPrompt: e }),
  setInstalled: (v) => set({ installed: v, deferredPrompt: v ? null : get().deferredPrompt }),
  promptInstall: async () => {
    const e = get().deferredPrompt;
    if (!e) return;
    await e.prompt();
    try {
      await e.userChoice;
    } finally {
      set({ deferredPrompt: null });
    }
  },
}));
