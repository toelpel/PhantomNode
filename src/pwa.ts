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
  // The Tauri desktop build counts: it IS the installed app.
  if (
    isDesktopShell() ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari standalone flag.
    (navigator as unknown as { standalone?: boolean }).standalone
  ) {
    usePwaStore.getState().setInstalled(true);
  }

  // Register the service worker in production only (dev is served by Vite HMR).
  // The desktop shell serves the bundle from disk, so an offline cache is pure
  // overhead there; only the browser build registers one.
  if (import.meta.env.PROD && !isDesktopShell() && 'serviceWorker' in navigator) {
    // When a new SW takes control (after a deploy), reload once so the page
    // runs the fresh bundle instead of a stale cached one. Guarded against
    // reload loops.
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .then((reg) => {
          // Poll for updates so a long-lived installed PWA still picks up new
          // deploys without a manual reinstall.
          reg.update();
          window.setInterval(() => reg.update(), 60 * 60 * 1000);
        })
        .catch(() => {
          /* offline support just won't be available this session */
        });
    });
  }
}

/** True inside the Tauri desktop build (Windows release), false in a browser. */
export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
