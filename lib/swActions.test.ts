// public/sw.js: the notification's "Fait" and "Plus tard", run in a sandbox with a fake worker scope.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SOURCE = readFileSync(join(__dirname, '..', 'public', 'sw.js'), 'utf8');
const ORIGIN = 'https://app.example.test';
const API = 'https://api.example.test';
const ENDPOINT = 'https://push.example.test/device';

type Reply = { ok: boolean; body?: unknown } | 'offline' | Promise<{ ok: boolean; body?: unknown }>;

function worker(opts: { api?: string; reply?: Reply; subscribed?: boolean; open?: boolean } = {}) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const fetched: { url: string; init: { method: string; body: string } }[] = [];
  const opened: string[] = [];
  const messages: unknown[] = [];
  const reply = opts.reply ?? { ok: true, body: { status: 'ok' } };
  const client: Record<string, unknown> = { url: `${ORIGIN}/`, postMessage: (m: unknown) => messages.push(m), navigate: async (url: string) => void opened.push(url) };
  client.focus = async () => client;
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
      pushManager: { getSubscription: async () => (opts.subscribed === false ? null : { endpoint: ENDPOINT }) },
    },
    clients: {
      // The app is open: its page is shown there (navigate), else in a new window.
      matchAll: async () => (opts.open === false ? [] : [client]),
      openWindow: async (url: string) => void opened.push(url),
    },
  };
  const fetchFake = async (url: string, init: { method: string; body: string }) => {
    fetched.push({ url, init });
    if (reply === 'offline') throw new TypeError('offline');
    const r = await reply;
    return { ok: r.ok, json: async () => r.body };
  };
  const code = SOURCE.replace("const API = '';", `const API = '${opts.api ?? API}';`);
  runInNewContext(code, { self, fetch: fetchFake, caches: {}, setTimeout: (fn: () => void) => setTimeout(fn, 5), URL, Request, Response, console });

  const push = async (msg: unknown) => {
    let wait: Promise<unknown> = Promise.resolve();
    handlers.push({ data: { json: () => msg }, waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
    return shown.at(-1)!;
  };
  const click = async (data: unknown, action = '') => {
    let wait: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({ action, notification: { data, close: () => undefined }, waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
  };
  return { push, click, fetched, opened, messages };
}

const ring = {
  title: 'Comprimé',
  body: '21:00',
  url: '/',
  tag: 'p:2026-12-18',
  actions: [
    { action: 'done', title: 'Fait' },
    { action: 'later', title: 'Plus tard' },
  ],
  act: { token: 'tok.sig', done: 'server', due: '/?due=p&day=2026-12-18' },
};

describe('a ring with buttons', () => {
  it('shows "Fait" and "Plus tard", and keeps the token for them', async () => {
    const w = worker();
    const n = await w.push(ring);
    expect(n.options.actions).toEqual(ring.actions);
    expect(n.options.data).toEqual({ url: '/', act: ring.act });
  });

  it('shows no button without a token, and nothing it doesn’t know', async () => {
    const w = worker();
    expect((await w.push({ ...ring, act: undefined })).options.actions).toBeUndefined();
    const odd = await w.push({ ...ring, actions: [{ action: 'pay', title: 'x' }, { action: 'done', title: 'Fait' }, 'x', { action: 'later', title: 'Plus tard' }, { action: 'done', title: 'again' }] });
    expect(odd.options.actions).toEqual(ring.actions);
  });
});

describe('"Fait" and "Plus tard"', () => {
  it('"Fait" sends the token and this device’s address, opens nothing, and the open app syncs', async () => {
    const w = worker();
    await w.click({ url: '/', act: ring.act }, 'done');
    expect(w.fetched).toHaveLength(1);
    expect(w.fetched[0].url).toBe(`${API}/functions/v1/reminder-action`);
    expect(w.fetched[0].init.method).toBe('POST');
    expect(JSON.parse(w.fetched[0].init.body)).toEqual({ token: 'tok.sig', action: 'done', endpoint: ENDPOINT });
    expect(w.opened).toEqual([]);
    expect(w.messages).toEqual([{ type: 'remeed-sync' }]);
  });

  it('"Plus tard" too', async () => {
    const w = worker();
    await w.click({ url: '/', act: ring.act }, 'later');
    expect(JSON.parse(w.fetched[0].init.body)).toMatchObject({ action: 'later' });
    expect(w.opened).toEqual([]);
  });

  it('"Fait" on a dose to log opens the log, as the app does, and sends nothing', async () => {
    const w = worker();
    await w.click({ url: '/log?insulin=basal', act: { ...ring.act, done: '/log?insulin=basal' } }, 'done');
    expect(w.fetched).toEqual([]);
    expect(w.opened).toEqual([`${ORIGIN}/log?insulin=basal`]);
  });

  it('opens the page the reminder links to, ours only', async () => {
    const w = worker({ reply: { ok: true, body: { status: 'ok', open: '/lists/pharmacy' } } });
    await w.click({ url: '/', act: ring.act }, 'done');
    expect(w.opened).toEqual([`${ORIGIN}/lists/pharmacy`]);
    const x = worker({ reply: { ok: true, body: { status: 'ok', open: 'https://elsewhere.example/' } } });
    await x.click({ url: '/', act: ring.act }, 'done');
    expect(x.opened).toEqual([`${ORIGIN}/`]);
  });

  it('already answered: nothing to show', async () => {
    const w = worker({ reply: { ok: true, body: { status: 'already' } } });
    await w.click({ url: '/', act: ring.act }, 'done');
    expect(w.opened).toEqual([]);
  });

  it('offline, refused or expired: opens the question in the app instead', async () => {
    for (const reply of ['offline', { ok: false, body: { error: 'expired' } }, { ok: true, body: { status: 'gone' } }] as Reply[]) {
      const w = worker({ reply });
      await w.click({ url: '/', act: ring.act }, 'done');
      expect(w.opened).toEqual([`${ORIGIN}/?due=p&day=2026-12-18`]);
    }
  });

  it('without a server address (a dev build) or a subscription, asks in the app', async () => {
    for (const w of [worker({ api: '' }), worker({ subscribed: false })]) {
      await w.click({ url: '/', act: ring.act }, 'later');
      expect(w.fetched).toEqual([]);
      expect(w.opened).toEqual([`${ORIGIN}/?due=p&day=2026-12-18`]);
    }
  });

  it('with the app closed, a new window', async () => {
    const w = worker({ open: false, reply: 'offline' });
    await w.click({ url: '/', act: ring.act }, 'done');
    expect(w.opened).toEqual([`${ORIGIN}/?due=p&day=2026-12-18`]);
    expect(w.messages).toEqual([]);
  });

  it('a tap on the notification itself opens its page, as before', async () => {
    const w = worker();
    await w.click({ url: '/log', act: ring.act });
    expect(w.fetched).toEqual([]);
    expect(w.opened).toEqual([`${ORIGIN}/log`]);
    const x = worker();
    await x.click({ url: 'https://elsewhere.example/x' });
    expect(x.opened).toEqual([`${ORIGIN}/`]);
  });
});

describe('"Tout va bien ?"', () => {
  const ask = {
    title: 'Ana vous demande : tout va bien ?',
    url: '/allwell',
    tag: 'check:q:ask',
    actions: [
      { action: 'check-ok', title: 'Oui, tout va bien' },
      { action: 'check-help', title: 'J’ai besoin d’aide' },
    ],
    check: { token: 'c.sig' },
  };
  const data = { url: '/allwell', act: null, check: { token: 'c.sig' } };
  const said = (w: ReturnType<typeof worker>) => w.fetched.map((f) => JSON.parse(f.init.body));

  it('shows its two answers, and says it arrived once shown', async () => {
    const w = worker();
    const n = await w.push(ask);
    expect(n.options.actions).toEqual(ask.actions);
    expect(n.options.data).toEqual(data);
    expect(said(w)).toEqual([{ token: 'c.sig', action: 'arrived', endpoint: ENDPOINT }]);
  });

  it('shows no answer without a token, and says nothing for other notifications', async () => {
    const w = worker();
    expect((await w.push({ ...ask, check: undefined })).options.actions).toBeUndefined();
    await w.push(ring);
    expect(w.fetched).toEqual([]);
  });

  it('is shown even when saying so fails', async () => {
    const w = worker({ reply: 'offline' });
    expect((await w.push(ask)).title).toBe(ask.title);
  });

  it('"Oui" is sent and opens nothing; the open app reads again', async () => {
    const w = worker();
    await w.click(data, 'check-ok');
    expect(said(w)).toEqual([{ token: 'c.sig', action: 'check-ok', endpoint: ENDPOINT }]);
    expect(w.opened).toEqual([]);
    expect(w.messages).toEqual([{ type: 'remeed-checkin' }]);
  });

  it('"J’ai besoin d’aide" is sent, and opens the numbers to call, whatever happens to it', async () => {
    for (const reply of [{ ok: true, body: { status: 'ok' } }, 'offline', { ok: false }] as Reply[]) {
      const w = worker({ reply });
      await w.click(data, 'check-help');
      expect(said(w)).toMatchObject([{ action: 'check-help' }]);
      expect(w.opened).toEqual([`${ORIGIN}/allwell?sending=1`]);
    }
  });

  it('on a network that hangs, the numbers are open before any answer; a late one only tells the app', async () => {
    let arrive: (r: { ok: boolean; body: unknown }) => void = () => undefined;
    const w = worker({ reply: new Promise((r) => (arrive = r)) });
    const click = w.click(data, 'check-help');
    await new Promise((r) => setTimeout(r, 0));
    expect(w.opened).toEqual([`${ORIGIN}/allwell?sending=1`]);
    expect(w.messages).toEqual([]);
    arrive({ ok: true, body: { status: 'ok' } });
    await click;
    expect(w.opened).toHaveLength(1);
    expect(w.messages).toEqual([{ type: 'remeed-checkin' }]);
  });

  it('"Oui" on a network that hangs: the app asks; a late one only tells it', async () => {
    let arrive: (r: { ok: boolean; body: unknown }) => void = () => undefined;
    const w = worker({ reply: new Promise((r) => (arrive = r)) });
    const click = w.click(data, 'check-ok');
    await new Promise((r) => setTimeout(r, 30));
    expect(w.opened).toEqual([`${ORIGIN}/allwell?failed=1`]);
    arrive({ ok: true, body: { status: 'already' } });
    await click;
    expect(w.opened).toHaveLength(1);
    expect(w.messages).toEqual([{ type: 'remeed-checkin' }]);
  });

  it('an answer that did not leave, or a question that is gone: asked in the app', async () => {
    for (const reply of ['offline', { ok: false, body: { error: 'consent' } }, { ok: true, body: { status: 'gone' } }] as Reply[]) {
      const w = worker({ reply });
      await w.click(data, 'check-ok');
      expect(w.opened).toEqual([`${ORIGIN}/allwell?failed=1`]);
    }
  });

  it('a call for help stays on screen; the rest does not', async () => {
    const w = worker();
    expect((await w.push({ title: 'x', tag: 't', loud: true })).options.requireInteraction).toBe(true);
    expect((await w.push(ring)).options.requireInteraction).toBeUndefined();
  });
});
