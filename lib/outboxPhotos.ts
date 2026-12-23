// The photos of messages waiting to leave (lib/outboxStore.ts): in the browser's database, too big for
// the rest of the storage. Gone once sent, deleted, or when this device's data is erased.
import { isPhotoData, type Photo } from './photo';

const DB = 'remeed-outbox-photos';
const STORE = 'photos';
/** Without that database (a private window), for as long as the app stays open. */
const memory = new Map<string, Photo>();

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    if (typeof indexedDB === 'undefined') return fail(new Error('no IndexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
  try {
    return await new Promise<T>((done, fail) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => done(req.result);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function keepPhoto(id: string, p: Photo) {
  memory.set(id, p);
  await run('readwrite', (s) => s.put({ data: p.data, width: p.width, height: p.height }, id)).catch(() => undefined);
}

/** null: it isn't here. Throws when the device can't tell just now. */
export async function keptPhoto(id: string): Promise<Photo | null> {
  const m = memory.get(id);
  if (m) return m;
  if (typeof indexedDB === 'undefined') return null;
  const v = (await run('readonly', (s) => s.get(id))) as Photo | undefined;
  return v && typeof v.data === 'string' && isPhotoData(v.data) ? v : null;
}

export async function dropPhotos(ids: readonly string[]) {
  for (const id of ids) {
    memory.delete(id);
    await run('readwrite', (s) => s.delete(id)).catch(() => undefined);
  }
}

export async function eraseOutboxPhotos() {
  memory.clear();
  await run('readwrite', (s) => s.clear()).catch(() => undefined);
}
