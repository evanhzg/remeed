// Photos of prescriptions: kept on this device only, in the browser's database (IndexedDB),
// never synced or sent. Too big for a synced record (64 kB), and a health document is safer
// at home. Not in the backup file either: the prescription itself is, its photo is not.

import { create } from 'zustand';
import { isPhotoData, type Photo } from './photo';

const DB = 'remeed-photos';
const STORE = 'rx';

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    if (typeof indexedDB === 'undefined') return fail(new Error('no IndexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => done(req.result);
      req.onerror = () => fail(req.error);
    });
  } finally {
    db.close();
  }
}

const isPhoto = (v: unknown): v is Photo => !!v && typeof (v as Photo).data === 'string' && isPhotoData((v as Photo).data) && (v as Photo).width > 0 && (v as Photo).height > 0;

/** Which prescriptions have a photo here; `ready` once read. */
type State = { ids: string[]; ready: boolean };
export const useRxPhotos = create<State>(() => ({ ids: [], ready: false }));

/** Reads which photos this device holds, once. */
export async function loadRxPhotos(): Promise<void> {
  if (useRxPhotos.getState().ready) return;
  const ids = await run('readonly', (s) => s.getAllKeys()).catch(() => [] as IDBValidKey[]);
  useRxPhotos.setState({ ids: ids.map(String), ready: true });
}

export async function getRxPhoto(id: string): Promise<Photo | null> {
  const v = await run('readonly', (s) => s.get(id)).catch(() => undefined);
  return isPhoto(v) ? { data: v.data, width: v.width, height: v.height } : null;
}

export async function putRxPhoto(id: string, p: Photo): Promise<void> {
  if (!isPhoto(p)) throw new Error('not a photo');
  await run('readwrite', (s) => s.put({ data: p.data, width: p.width, height: p.height }, id));
  const { ids } = useRxPhotos.getState();
  useRxPhotos.setState({ ids: ids.includes(id) ? ids : [...ids, id] });
}

export async function deleteRxPhoto(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id)).catch(() => undefined);
  useRxPhotos.setState({ ids: useRxPhotos.getState().ids.filter((x) => x !== id) });
}
