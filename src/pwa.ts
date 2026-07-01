import { usePwaStore, type BeforeInstallPromptEvent } from './store/pwaStore';

/**
 * PWA wiring (PRD follow-up): register the offline service worker and capture
 * the browser's install prompt so the UI can offer an "install" affordance.
 * Idempotent + guarded for environments without the APIs.
 */
export function initPwa(): void {
  // Capture the deferred install prompt (Chromium/Android/desktop Chrome).
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.getState().setPrompt(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    usePwaStore.getState().setInstalled(true);
  });
  // Already running as an installed app? Mark it so the install button hides.
  if (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari standalone flag.
    (navigator as unknown as { standalone?: boolean }).standalone
  ) {
    usePwaStore.getState().setInstalled(true);
  }

  // Register the service worker in production only (dev is served by Vite HMR).
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* offline support just won't be available this session */
      });
    });
  }
}
