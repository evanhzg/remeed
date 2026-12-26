// remeed service worker. scripts/stamp-sw.js fills VERSION, PRECACHE and API in dist/.
const VERSION = 'dev';
const PRECACHE = [];
// The SHA-256 of this version's barcode reader.
const READER = '';
// The account's server (Supabase), where "Fait" and "Plus tard" are sent from a notification.
const API = '';

// The app's folder: '/', or '/b/<branch>/' for a branch's own preview on dev.remeed.fr (scripts/stamp-sw.js).
const BASE = '/';
const SHELL = BASE + 'index.html';
// Cache Storage is shared by every app on the origin: only touch our own. A branch's preview
// names its caches after its folder ("remeed@b/<branch>/<version>"): not "remeed-", which the
// root's worker clears, today's and every older one.
const PREFIX = BASE === '/' ? 'remeed-' : 'remeed@' + BASE.slice(1);
const CACHE = PREFIX + VERSION;
/** One of our own caches, from an older version. */
const outdated = (key) => key.startsWith(PREFIX) && key !== CACHE;
/** In this app's folder. At the root, the branches' previews (/b/<branch>/) have their own workers and are left to them. */
const mine = (pathname) => pathname.startsWith(BASE) && (BASE !== '/' || !pathname.startsWith('/b/'));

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
    keepReader()
      .then(() => caches.keys())
      .then((keys) => Promise.all(keys.filter(outdated).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/**
 * The barcode reader isn't precached (1 MB): the one an older version fetched is carried over
 * before its cache goes, if it is byte for byte this version's. Never a reason not to activate.
 */
async function keepReader() {
  try {
    const url = BASE + 'zxing_reader.wasm';
    for (const name of await caches.keys()) {
      if (!outdated(name)) continue;
      const hit = await (await caches.open(name)).match(url, { ignoreVary: true });
      if (!hit) continue;
      const sum = await crypto.subtle.digest('SHA-256', await hit.clone().arrayBuffer());
      if (Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('') !== READER) continue;
      await (await caches.open(CACHE)).put(url, hit);
      return;
    }
  } catch {
    // Fetched again from Stock, or at the next scan.
  }
}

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
  if (request.method !== 'GET' || url.origin !== self.location.origin || !mine(url.pathname)) return;
  // On dev.remeed.fr the account's data and the preview's live file come from the same address: never kept here.
  if (/^\/((auth|rest|realtime|functions)\/v1|_live)\//.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    // Every route is the same SPA shell, so it is cached under one key.
    event.respondWith(
      fetch(request)
        .then((res) => (res.headers.get('content-type')?.includes('text/html') ? put(SHELL, res) : res))
        .catch(async () => (await fromCache(SHELL)) ?? Response.error()),
    );
    return;
  }

  // The bundles, the fonts and the barcode reader (lib/barcodeReader.ts) never change within a version.
  if (url.pathname.startsWith(BASE + '_expo/') || url.pathname.startsWith(BASE + 'assets/') || url.pathname === BASE + 'zxing_reader.wasm') {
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
  // "Tout va bien ?": its two answers, and the token they use.
  const check = msg.check && typeof msg.check.token === 'string' ? { token: msg.check.token } : null;
  if (check && Array.isArray(msg.actions)) actions.push(...msg.actions.filter((a) => a && (a.action === 'check-ok' || a.action === 'check-help') && typeof a.title === 'string').slice(0, 2));
  const ring = () =>
    self.registration.showNotification(msg.title || 'remeed', {
      body: msg.body || '',
      tag: msg.tag,
      icon: BASE + 'pwa-192.png',
      badge: BASE + 'badge.png',
      data: { url: msg.url || BASE, act, ...(check ? { check } : {}) },
      // A call for help stays on screen until it is seen.
      ...(msg.loud === true ? { requireInteraction: true, renotify: !!msg.tag, vibrate: [400, 200, 400, 200, 400] } : {}),
      ...(actions.length ? { actions: actions.map((a) => ({ action: a.action, title: a.title })) } : {}),
    }).then(() => (check ? tellServer('arrived', check.token) : null));
  event.waitUntil(siteGone().then((gone) => (gone ? leave() : ring())));
});

/**
 * A branch's preview whose site was taken away (preview-cleanup.yml): its worker and push address
 * stay on the phone, and the dev server goes on sending to them. A tap would open a missing page.
 * Only a clear "not found" for this very file counts: offline or any other answer, the message shows.
 * Never at the root (remeed.fr, dev.remeed.fr).
 */
async function siteGone() {
  if (BASE === '/') return false;
  try {
    // Not long: the message waits for the answer. Too slow is taken as "still there".
    return (await fetch(BASE + 'sw.js', { cache: 'no-store', signal: AbortSignal.timeout(3000) })).status === 404;
  } catch {
    return false;
  }
}

/** Lets go of the push address and of this worker: nothing more comes, nothing is shown. */
async function leave() {
  const sub = await self.registration.pushManager.getSubscription();
  if (sub) await sub.unsubscribe().catch(() => undefined);
  await self.registration.unregister();
}

/** Hands a token to the reminder-action function, with this device's push address, which it is tied to. null: no answer, or refused. */
async function tellServer(action, token) {
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (!API || !sub) return null;
    const r = await fetch(API + '/functions/v1/reminder-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action, endpoint: sub.endpoint }),
    });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/** How long "Oui, tout va bien" may take before the app opens to ask. */
const ANSWER_MS = 4000;

/**
 * "J'ai besoin d'aide": the app opens at once on the numbers to call, whatever the network does; the
 * page finds out by itself whether the call for help left. "Oui, tout va bien": sent, nothing to
 * open, unless it didn't leave or that isn't known in time. The sending goes on either way: arriving
 * late, or twice, changes nothing.
 */
async function answerCheck(action, check, url) {
  const sending = tellServer(action, check.token).then(async (res) => {
    const done = !!res && (res.status === 'ok' || res.status === 'already');
    if (done) for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'remeed-checkin' });
    return done;
  });
  if (action === 'check-help') return Promise.all([show(url + '?sending=1'), sending]);
  const done = await Promise.race([sending, new Promise((r) => setTimeout(() => r(false), ANSWER_MS))]);
  if (!done) await show(url + '?failed=1');
  return sending;
}

/** One of our own pages, never another site's. The server names them from the root ("/plan"): a branch's preview finds them in its folder. */
function ownPage(path) {
  const asked = new URL(path || BASE, self.location.origin);
  if (asked.origin !== self.location.origin) return self.location.origin + BASE;
  if (!asked.pathname.startsWith(BASE)) asked.pathname = BASE + asked.pathname.slice(1);
  return mine(asked.pathname) ? asked.href : self.location.origin + BASE;
}

/** Shows a page in the open app if there is one, else opens it. */
function show(path) {
  const url = ownPage(path);
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin) && mine(new URL(c.url).pathname));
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
  if (data.check && (event.action === 'check-ok' || event.action === 'check-help')) return event.waitUntil(answerCheck(event.action, data.check, data.url));
  if (act && event.action === 'later') return event.waitUntil(answer('later', act));
  // Logging a dose is done in the app: "Fait" opens the log, as the app's own button does.
  if (act && event.action === 'done') return event.waitUntil(act.done === 'server' ? answer('done', act) : show(act.done));
  event.waitUntil(show(data.url));
});
