// public/sw.js at the root and in a branch's own folder on dev.remeed.fr (/b/<slug>/, scripts/stamp-sw.js
// fills BASE): what each one answers, which caches it clears, and a branch site that was taken away.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SOURCE = readFileSync(join(__dirname, '..', 'public', 'sw.js'), 'utf8');
const ORIGIN = 'https://dev.example.test';

function worker(base: string, opts: { swFile?: number | 'offline' | 'never'; caches?: string[] } = {}) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const fetched: string[] = [];
  const opened: string[] = [];
  const deleted: string[] = [];
  const gone = { unsubscribed: false, unregistered: false };
  const limits: number[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
      pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example.test/d', unsubscribe: async () => (gone.unsubscribed = true) }) },
      unregister: async () => (gone.unregistered = true),
    },
    clients: { matchAll: async () => [], openWindow: async (url: string) => void opened.push(url), claim: async () => undefined },
  };
  const fetchFake = async (url: string, init?: { signal?: AbortSignal }) => {
    fetched.push(String(url));
    if (opts.swFile === 'offline') throw new TypeError('offline');
    // A network that never answers: only the time limit ends the wait.
    if (opts.swFile === 'never') return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)));
    return { ok: (opts.swFile ?? 200) === 200, status: opts.swFile ?? 200 };
  };
  const caches = { keys: async () => opts.caches ?? [], delete: async (k: string) => void deleted.push(k) };
  const code = SOURCE.replace("const BASE = '/';", `const BASE = '${base}';`).replace("const VERSION = 'dev';", "const VERSION = 'v2';");
  if (base !== '/' && code === SOURCE) throw new Error('BASE not found in sw.js');
  // The worker's time limit, written down, then cut short so the test doesn't wait for it.
  const abortSignal = { timeout: (ms: number) => (limits.push(ms), AbortSignal.timeout(20)) };
  runInNewContext(code, { self, fetch: fetchFake, caches, setTimeout, URL, Request, Response, console, AbortSignal: abortSignal });

  const until = async (fire: (waitUntil: (p: Promise<unknown>) => void) => void) => {
    let wait: Promise<unknown> = Promise.resolve();
    fire((p) => (wait = p));
    await wait;
  };
  const push = (msg: unknown) => until((waitUntil) => handlers.push({ data: { json: () => msg }, waitUntil }));
  /** Whether the worker answers this request itself, or leaves it to the network. */
  const answers = (path: string, mode = 'navigate') => {
    let took = false;
    handlers.fetch({ request: { method: 'GET', url: ORIGIN + path, mode, headers: new Map() }, respondWith: (p: Promise<unknown>) => ((took = true), p.catch(() => undefined)) });
    return took;
  };
  const activate = () => until((waitUntil) => handlers.activate({ waitUntil }));
  const click = (url: string) => until((waitUntil) => handlers.notificationclick({ action: '', notification: { data: { url }, close: () => undefined }, waitUntil }));
  return { push, answers, activate, click, shown, fetched, opened, deleted, gone, limits };
}

const reminder = { title: 'Comprimé', body: '21:00', url: '/plan', tag: 'p:1' };

describe('the root worker', () => {
  it('leaves the branches’ sites to their own workers', () => {
    const w = worker('/');
    expect(w.answers('/plan')).toBe(true);
    expect(w.answers('/')).toBe(true);
    expect(w.answers('/b/fix-a/')).toBe(false);
    expect(w.answers('/b/fix-a/plan')).toBe(false);
    expect(w.answers('/b/fix-a/_expo/static/js/web/entry.js', 'no-cors')).toBe(false);
  });

  it('clears only its own older caches', async () => {
    const w = worker('/', { caches: ['remeed-v1', 'remeed-v2', 'remeed@b/fix-a/v1', 'other-app'] });
    await w.activate();
    expect(w.deleted).toEqual(['remeed-v1']);
  });

  it('shows every message, without asking whether its site is still there', async () => {
    const w = worker('/', { swFile: 404 });
    await w.push(reminder);
    expect(w.shown).toHaveLength(1);
    expect(w.fetched).toEqual([]);
    expect(w.gone).toEqual({ unsubscribed: false, unregistered: false });
  });
});

describe('a branch site’s worker', () => {
  const base = '/b/fix-a/';

  it('answers in its folder only', () => {
    const w = worker(base);
    expect(w.answers('/b/fix-a/plan')).toBe(true);
    expect(w.answers('/plan')).toBe(false);
    expect(w.answers('/b/fix-ab/plan')).toBe(false);
    expect(w.answers('/b/other/')).toBe(false);
  });

  it('clears only its own older caches, never the root’s or another branch’s', async () => {
    const w = worker(base, { caches: ['remeed@b/fix-a/v1', 'remeed@b/fix-a/v2', 'remeed@b/fix-ab/v1', 'remeed-v1'] });
    await w.activate();
    expect(w.deleted).toEqual(['remeed@b/fix-a/v1']);
  });

  it('opens the server’s pages in its folder', async () => {
    const w = worker(base);
    await w.click('/plan');
    expect(w.opened).toEqual([`${ORIGIN}/b/fix-a/plan`]);
  });

  it('shows a message while its site is there, its icon in the folder', async () => {
    const w = worker(base);
    await w.push(reminder);
    expect(w.fetched).toEqual(['/b/fix-a/sw.js']);
    expect(w.shown[0].options.icon).toBe('/b/fix-a/pwa-192.png');
  });

  it('still shows it offline, or on any answer but "not found"', async () => {
    for (const swFile of ['offline', 500, 401] as const) {
      const w = worker(base, { swFile });
      await w.push(reminder);
      expect(w.shown).toHaveLength(1);
      expect(w.gone.unregistered).toBe(false);
    }
  });

  it('does not hold a message back for a network that never answers: 3 s, then it shows', async () => {
    const w = worker(base, { swFile: 'never' });
    await w.push(reminder);
    expect(w.limits).toEqual([3000]);
    expect(w.shown).toHaveLength(1);
    expect(w.gone.unregistered).toBe(false);
  });

  it('once its site is taken away: shows nothing, lets go of its push address and of itself', async () => {
    const w = worker(base, { swFile: 404 });
    await w.push(reminder);
    expect(w.shown).toEqual([]);
    expect(w.gone).toEqual({ unsubscribed: true, unregistered: true });
  });
});
