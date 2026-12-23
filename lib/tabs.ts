import type { StoreApi } from 'zustand';

// The app open twice in one browser: each tab holds the person's data in memory, over one shared copy on
// the device. A tab left behind would write, and send, what it held before the other one's changes.
// So a tab reads again what another one saved: when told, and before it syncs.

type Saved = Pick<StoreApi<unknown>, 'subscribe'> & {
  persist: { rehydrate: () => Promise<void> | void; hasHydrated: () => boolean; onFinishHydration: (f: () => void) => () => void; getOptions: () => { name?: string } };
};
type Plain = { key: string; subscribe: (f: () => void) => () => void; read: (raw: string | null) => void };
type Disk = Pick<Storage, 'getItem'>;

/** Follows what is on the device for these stores. `erased`: another tab removed the person's data. */
export function followDisk(stores: Saved[], plain: Plain[], disk: Disk, erased: () => void) {
  /** What the device held when this tab last read it or wrote it. */
  const seen = new Map<string, string | null>();
  const nameOf = (s: Saved) => s.persist.getOptions().name!;
  let busy = 0;
  /** After a change here: the saving comes right after the listeners. A device that refuses to save keeps `seen` as it was, and the change in memory. */
  const wrote = (key: string) => () => {
    if (!busy) queueMicrotask(() => seen.set(key, disk.getItem(key)));
  };
  const offs = [
    ...stores.flatMap((s) => {
      const note = () => seen.set(nameOf(s), disk.getItem(nameOf(s)));
      if (s.persist.hasHydrated()) note();
      return [s.subscribe(wrote(nameOf(s))), s.persist.onFinishHydration(note)];
    }),
    ...plain.map((p) => {
      seen.set(p.key, disk.getItem(p.key));
      return p.subscribe(wrote(p.key));
    }),
  ];
  return {
    /** Reading another tab's changes: they are not this tab's own. */
    reading: () => busy > 0,
    async catchUp() {
      const old = (key: string) => seen.has(key) && seen.get(key) !== disk.getItem(key);
      const behind = stores.filter((s) => s.persist.hasHydrated() && old(nameOf(s)));
      if (behind.some((s) => disk.getItem(nameOf(s)) === null)) return erased();
      busy++;
      try {
        for (const p of plain.filter((x) => old(x.key))) {
          const raw = disk.getItem(p.key);
          seen.set(p.key, raw);
          p.read(raw);
        }
        await Promise.all(behind.map((s) => s.persist.rehydrate()));
      } finally {
        busy--;
      }
    },
    stop: () => offs.forEach((f) => f()),
  };
}

/** How long to wait for another tab's sync: one that hangs must not stop this one for good. */
const WAIT_MS = 15_000;

/** One tab at a time, where the browser can tell. */
export async function oneTab(name: string, job: () => Promise<void>): Promise<void> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return job();
  const waiting = new AbortController();
  const t = setTimeout(() => waiting.abort(), WAIT_MS);
  let started = false;
  try {
    await locks.request(name, { signal: waiting.signal }, () => {
      started = true;
      clearTimeout(t);
      return job();
    });
  } catch (e) {
    if (started) throw e;
    await job();
  } finally {
    clearTimeout(t);
  }
}
