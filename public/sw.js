// remeed service worker. scripts/stamp-sw.js fills VERSION, PRECACHE and API in dist/.
const VERSION = 'dev';
const PRECACHE = [];
// The account's server (Supabase), where "Fait" and "Plus tard" are sent from a notification.
const API = '';

const BASE = '/';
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
  // On dev.remeed.fr the account's data comes from the same address: never kept here.
  if (/^\/(auth|rest|realtime|functions)\/v1\//.test(url.pathname)) return;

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

// Notifications sent by the push function (supabase/functions/push).
self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { body: event.data ? event.data.text() : '' };
  }
  // A ring may come with "Fait" and "Plus tard" (Android, desktop Chrome; iOS shows none) and the token they use.
  const act = msg.act && typeof msg.act.token === 'string' ? { token: msg.act.token, done: String(msg.act.done || ''), due: String(msg.act.due || '') } : null;
  const actions = act && Array.isArray(msg.actions) ? msg.actions.filter((a) => a && (a.action === 'done' || a.action === 'later') && typeof a.title === 'string').slice(0, 2) : [];
  event.waitUntil(
    self.registration.showNotification(msg.title || 'remeed', {
      body: msg.body || '',
      tag: msg.tag,
      icon: BASE + 'pwa-192.png',
      badge: BASE + 'badge.png',
      data: { url: msg.url || BASE, act },
      ...(actions.length ? { actions: actions.map((a) => ({ action: a.action, title: a.title })) } : {}),
    }),
  );
});

/** One of our own pages, never another site's. */
function ownPage(path) {
  const asked = new URL(path || BASE, self.location.origin);
  return asked.origin === self.location.origin && asked.pathname.startsWith(BASE) ? asked.href : self.location.origin + BASE;
}

/** Shows a page in the open app if there is one, else opens it. */
function show(path) {
  const url = ownPage(path);
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin + BASE));
    if (open) return open.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c));
    return self.clients.openWindow(url);
  });
}

/**
 * "Fait" or "Plus tard", answered without opening the app: the token goes to the reminder-action
 * function with this device's push address, which it is tied to. The open app, if any, syncs at once.
 * Anything that goes wrong (offline, expired) opens the reminder's question in the app instead.
 */
async function answer(action, act) {
  const sub = await self.registration.pushManager.getSubscription();
  if (!API || !sub) return show(act.due);
  let res = null;
  try {
    const r = await fetch(API + '/functions/v1/reminder-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: act.token, action, endpoint: sub.endpoint }),
    });
    res = r.ok ? await r.json() : null;
  } catch {
    res = null;
  }
  if (!res || !res.status) return show(act.due);
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of list) c.postMessage({ type: 'remeed-sync' });
  // Done, or already answered: nothing more to show. A deleted reminder: the app says so.
  if (res.status === 'gone') return show(act.due);
  if (res.status === 'ok' && typeof res.open === 'string') return show(res.open);
}

// Tapping one opens the screen it is about, in the open app if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const act = data.act;
  if (act && event.action === 'later') return event.waitUntil(answer('later', act));
  // Logging a dose is done in the app: "Fait" opens the log, as the app's own button does.
  if (act && event.action === 'done') return event.waitUntil(act.done === 'server' ? answer('done', act) : show(act.done));
  event.waitUntil(show(data.url));
});
