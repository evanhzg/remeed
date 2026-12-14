// remeed service worker. scripts/stamp-sw.js fills VERSION and PRECACHE in dist/.
const VERSION = 'dev';
const PRECACHE = [];

const BASE = '/remeed/';
const SHELL = BASE + 'index.html';
// Cache Storage is shared by every app on the origin: only touch our own.
const PREFIX = 'remeed-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function put(key, response) {
  if (response.ok) await (await caches.open(CACHE)).put(key, response.clone());
  return response;
}

async function fromCache(key) {
  return (await caches.open(CACHE)).match(key, { ignoreVary: true });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;

  if (request.mode === 'navigate') {
    // Every route is the same SPA shell, so it is cached under one key.
    event.respondWith(
      fetch(request)
        .then((res) => (res.headers.get('content-type')?.includes('text/html') ? put(SHELL, res) : res))
        .catch(async () => (await fromCache(SHELL)) ?? Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith(BASE + '_expo/') || url.pathname.startsWith(BASE + 'assets/')) {
    event.respondWith(fromCache(request).then((hit) => hit ?? fetch(request).then((res) => put(request, res))));
    return;
  }

  // Manifest and icons: fresh when online, cached when not.
  event.respondWith(
    fetch(request)
      .then((res) => put(request, res))
      .catch(async () => (await fromCache(request)) ?? Response.error()),
  );
});
