/* Dispensary Hisab service worker — offline app shell for laptop PWA.
 * Bump CACHE_VERSION when the shell caching rules change. Hashed JS/CSS
 * assets are cached at runtime; navigations are network-first so a new
 * deploy is picked up immediately when online, and the cached shell
 * opens the app offline. Shop data lives in IndexedDB (Dexie) and is
 * never touched by this worker. Hash routes (#/sale) need no server
 * rewrites and keep working offline.
 */
const CACHE_VERSION = 'v1';
const SHELL_CACHE = `dispensary-hisab-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `dispensary-hisab-assets-${CACHE_VERSION}`;
const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches
            .open(SHELL_CACHE)
            .then((cache) => cache.put('/index.html', copy));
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

  // Same-origin static assets (hashed bundles, icons, manifest):
  // cache-first, then network and store for offline use.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
