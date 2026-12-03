// Strum service worker: a versioned precache, so it plays offline and every
// deploy arrives whole (hub CLAUDE.md §3; the pattern is maxgear/sw.js).
//
// Update model ("opt-in"): bump VERSION on every deploy. The page registers
// with { updateViaCache: 'none' } and asks for an update on load and whenever
// it comes back to the foreground, so a changed sw.js is found and the new
// cache filled in the background. The new worker then WAITS. Opened within a
// few seconds of it, ../arcade/update-on-open.js takes it at once; later, the
// start screen shows "Update ready" and only that tap sends SKIP_WAITING, so
// a song is never cut off by a reload. GET_VERSION lets the start screen say
// which version is actually serving it.
//
// Why it exists at all: GitHub Pages lets a browser keep every file for ten
// minutes (Cache-Control: max-age=600), so without this an installed Strum
// reopened soon after a deploy ran the old page and the old stylesheet.

const VERSION = 'v1.1.0'; // a service worker, so an installed Strum takes each deploy when it opens
const CACHE = `strum-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/main.js',
  './js/songs.js',
  './js/listen.js',
  // the melody voice: 470 KB, and without it the songs play on the plain synth
  './audio/melody.m4a',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// `cache: 'reload'`: past the browser's HTTP cache, which may hold the last
// deploy's copy of a file for ten minutes, so a version is never filed with
// some of the previous version's files inside it.
const fresh = (url) => new Request(url, { cache: 'reload' });

self.addEventListener('install', (event) => {
  // No skipWaiting() here: the new worker waits until it is taken on open or asked for.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map(fresh))));
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});

self.addEventListener('activate', (event) => {
  // Only our own old caches: every game on this origin shares CacheStorage.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('strum-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  // Cache-first from this version's cache only (cacheName: a bare match would
  // search every game's cache on the origin). A miss, such as the arcade's
  // update-on-open.js, comes from the network and is kept with this version.
  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      }).catch(() => (request.mode === 'navigate' ? caches.match('./index.html', { cacheName: CACHE }) : undefined));
    })
  );
});
