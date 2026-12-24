import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// The real lib/sync.ts against a pretend server: signing out while a slow sync is under way, then signing in again.
// Loading the whole sync takes a while when every test file runs at once.
vi.setConfig({ testTimeout: 30_000 });

const disk = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void disk.set(k, v),
    removeItem: async (k: string) => void disk.delete(k),
    getAllKeys: async () => [...disk.keys()],
  },
}));

vi.mock('react-native', () => ({ Appearance: { setColorScheme: () => undefined, getColorScheme: () => 'light', addChangeListener: () => ({ remove() {} }) }, Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default }, useColorScheme: () => 'light', useWindowDimensions: () => ({ width: 400, height: 800 }), AppState: { addEventListener: () => ({ remove() {} }) }, StyleSheet: { create: (o: unknown) => o, hairlineWidth: 1 } }));
vi.mock('./designStore', async () => ({ refreshDesign: async () => undefined, saveExtra: () => undefined, saveLook: () => undefined, useDesignStore: (await import('zustand')).create(() => ({ look: null, extra: null })) }));
vi.mock('./push', () => ({ disablePush: async () => undefined, dropPushIfGone: async () => undefined }));

type Rec = { store: string; id: string; data: unknown; deleted: boolean; updated_at: string; synced_at: string };
let online: Rec[] = [];
/** Holds the answer for the sensor's readings, the last thing a sync asks for. */
let slow: Promise<void> | null = null;
const query = () => {
  const f: { cgm?: boolean; from?: string } = {};
  const q = {
    select: () => q,
    order: () => q,
    limit: () => q,
    gte: () => q,
    in: () => q,
    neq: () => q,
    eq: (k: string, v: unknown) => ((f.cgm ||= k === 'store' && v === 'cgm'), q),
    gt: (_: string, v: string) => ((f.from = v), q),
    upsert: async (rows: Rec[]) => {
      for (const r of rows) online = [...online.filter((x) => x.store !== r.store || x.id !== r.id), { ...r, synced_at: new Date().toISOString() }];
      return { error: null };
    },
    then: (ok: (v: unknown) => void) => void (f.cgm ? (slow ?? Promise.resolve()) : Promise.resolve()).then(() => ok({ data: f.cgm ? [] : online.filter((r) => !f.from || r.synced_at > f.from), error: null })),
  };
  return q;
};
vi.mock('./supabase', () => ({
  SUPABASE_URL: 'https://example.test',
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@example.test' } } } }), signOut: async () => ({}) },
    from: query,
    rpc: async () => ({ data: [], error: null }),
  },
}));
vi.mock('./consentStore', () => ({
  askConsent: async () => ({ version: 1, given_at: '2026-01-01T00:00:00Z', withdrawn_at: null }),
  knownAnswer: () => 'yes',
  recallConsent: async () => undefined,
  forgetConsent: async () => undefined,
  eraseOnline: async () => undefined,
}));
vi.mock('./consent', async (real) => ({ ...(await real<object>()), answerOf: () => 'yes', afterWithdrawal: (m: unknown) => m }));

/** The app as it starts: nothing in memory, what the disk holds. */
const start = async () => {
  vi.resetModules();
  const sync = await import('./sync');
  const { useReminders } = await import('./remindersStore');
  await vi.advanceTimersByTimeAsync(50);
  return { sync, reminders: () => useReminders.getState().reminders.length };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T01:00:00Z') });
  disk.clear();
  const at = '2026-12-20T08:00:00.000Z';
  online = ['a', 'b', 'c'].map((id) => ({ store: 'reminder', id, data: { id, title: id, date: '2026-12-30', at }, deleted: false, updated_at: at, synced_at: at }));
});
afterEach(() => vi.useRealTimers());

const deleted = () => online.filter((r) => r.deleted && r.store === 'reminder').map((r) => r.id);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A sync stuck on the server's last answer; `meanwhile` runs, then the answer comes, before the app has restarted. */
async function duringSlowSync(app: Awaited<ReturnType<typeof start>>, meanwhile: () => Promise<unknown>) {
  let answer = () => {};
  slow = new Promise((r) => (answer = r));
  const syncing = app.sync.syncNow();
  await wait(100);
  expect(app.reminders()).toBe(3);
  const doing = meanwhile();
  await wait(3500);
  await doing;
  answer();
  await syncing;
  slow = null;
}

test('signing out during a slow sync leaves nothing behind, and signing in again deletes nothing online', async () => {
  const first = await start();
  await duringSlowSync(first, () => first.sync.clearPersonalData());
  await wait(10_000);
  expect(disk.has('remeed-sync')).toBe(false);

  const again = await start();
  await again.sync.syncNow();
  expect(deleted()).toEqual([]);
  expect(again.reminders()).toBe(3);
});

test('a device an older version left empty but sure to be in sync reads everything again', async () => {
  await (await start()).sync.syncNow();
  const meta = disk.get('remeed-sync')!;
  disk.clear();
  disk.set('remeed-sync', meta);

  const again = await start();
  await again.sync.syncNow();
  expect(deleted()).toEqual([]);
  expect(again.reminders()).toBe(3);
});

test('restoring an older backup during a slow sync deletes nothing online', async () => {
  const first = await start();
  await first.sync.syncNow();
  const saved = JSON.parse(disk.get('remeed-reminders')!);
  saved.state.reminders = saved.state.reminders.slice(0, 1);
  const { restoreData } = await import('./backup');
  await duringSlowSync(first, async () => {
    await first.sync.closeSync();
    await restoreData({ keys: { 'remeed-reminders': JSON.stringify(saved) } } as unknown as Parameters<typeof restoreData>[0]);
  });

  const again = await start();
  expect(again.reminders()).toBe(1);
  await again.sync.syncNow();
  expect(deleted()).toEqual([]);
  expect(again.reminders()).toBe(3);
});

test('what the person deletes is still deleted online: one after a restart, then all the rest', async () => {
  await (await start()).sync.syncNow();
  const app = await start();
  const { useReminders } = await import('./remindersStore');
  useReminders.setState((s) => ({ reminders: s.reminders.filter((r) => r.id !== 'a') }));
  await app.sync.syncNow();
  expect(deleted()).toEqual(['a']);
  useReminders.setState({ reminders: [] });
  await app.sync.syncNow();
  expect(deleted().sort()).toEqual(['a', 'b', 'c']);
});
