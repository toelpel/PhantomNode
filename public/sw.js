/*
 * Phantom Node service worker — minimal, dependency-free offline shell.
 *
 * Strategy:
 *  - navigation requests: network-first, fall back to the cached shell (so the
 *    app opens offline after the first visit).
 *  - static assets (Vite emits hashed, immutable filenames): cache-first, then
 *    fill the cache on first fetch. Hashed names never go stale, so this is safe
 *    without knowing the filenames at build time.
 *  - anything else / cross-origin: pass straight through to the network.
 */
const CACHE = 'phantomnode-v4';
// Resolve everything against the worker's own scope, so the same file works at
// a domain root and under a sub-path (GitHub Pages: /PhantomNode/).
const SCOPE = self.registration.scope;
const SHELL = new URL('index.html', SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([SCOPE, SHELL, new URL('manifest.webmanifest', SCOPE).href, new URL('icon.svg', SCOPE).href])),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // don't touch fonts/CDN

  // App navigations → network-first, cached shell as the offline fallback.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(SHELL, copy));
          return res;
        })
        .catch(() => caches.match(SHELL).then((r) => r || caches.match(SCOPE))),
    );
    return;
  }

  // Static assets → cache-first, populate on miss.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
