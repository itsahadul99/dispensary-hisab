/* Dispensary Hisab service worker — offline app shell for the laptop PWA.
 *
 * BUILD_ID is stamped per build by vite.config.ts (so every deploy changes
 * this file and the browser detects the update). On install the worker
 * precaches every built file listed in precache-manifest.json, so code-split
 * screens work offline even if never opened before. A new version waits
 * until the owner taps "update" in the app (never swaps mid-bill).
 * Shop data lives in IndexedDB and is never touched by this worker.
 */
const BUILD_ID = '__BUILD_ID__';
const CACHE = `dispensary-hisab-${BUILD_ID}`;
const SHELL_URLS = ['/', '/index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL_URLS);
      try {
        const response = await fetch('/precache-manifest.json', { cache: 'no-store' });
        const { files } = await response.json();
        // Best effort per file: one missing asset must not block install.
        await Promise.allSettled(files.map((url) => cache.add(url)));
      } catch {
        // Manifest missing (dev build): runtime caching below still works.
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('dispensary-hisab-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js' || url.pathname === '/precache-manifest.json') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match('/index.html', { ignoreSearch: true })
            .then((cached) => cached || caches.match('/')),
        ),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
