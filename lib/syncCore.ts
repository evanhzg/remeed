// Sync decisions, pure and unit-tested. The phone is the source of truth:
// a local change not yet pushed always wins over what comes from the server.

export const STORES = ['entry', 'item', 'move', 'reminder', 'food', 'meal', 'settings', 'list', 'listItem', 'goal', 'step', 'track'] as const;
export type Store = (typeof STORES)[number];

/** A row of public.records. */
export type Row = { store: Store; id: string; data: unknown; deleted: boolean; updated_at: string; synced_at?: string };

/** `${store}/${id}` → the record as the app holds it. */
export type LocalMap = Record<string, unknown>;
/** `${store}/${id}` → hash of the value both sides last agreed on. */
export type Known = Record<string, string>;
/** What to change locally: a value, or undefined to remove. */
export type Change = { store: Store; id: string; value: unknown };

export const keyOf = (store: Store, id: string) => `${store}/${id}`;
export function splitKey(key: string): [Store, string] {
  const i = key.indexOf('/');
  return [key.slice(0, i) as Store, key.slice(i + 1)];
}

/** JSON with sorted keys, so equal values give equal strings. */
export function stable(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`;
}

/** cyrb53: a fast 53-bit string hash, plenty to notice that a record changed. */
export function hash(v: unknown): string {
  const s = stable(v);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const localHash = (local: LocalMap, key: string) => (key in local ? hash(local[key]) : undefined);

/**
 * Applies pulled rows. A key changed locally since the last sync is left alone
 * (it is pushed next); otherwise the server's version replaces the local one.
 * Mutates nothing: returns the changes and the next known map.
 */
export function planPull(local: LocalMap, known: Known, rows: Row[]): { changes: Change[]; known: Known } {
  const next = { ...known };
  const changes: Change[] = [];
  for (const r of rows) {
    const key = keyOf(r.store, r.id);
    const mine = localHash(local, key);
    const remote = r.deleted ? undefined : hash(r.data);
    // A device that never synced a setting holds only its defaults: the account's wins.
    const fresh = r.store === 'settings' && known[key] === undefined && !r.deleted;
    const dirty = mine !== known[key] && !fresh;
    if (dirty) {
      // Both sides already agree: nothing to push or apply.
      if (mine === remote) {
        if (remote === undefined) delete next[key];
        else next[key] = remote;
      }
      continue;
    }
    if (remote === mine) {
      // Our own push coming back, or a row we already have.
      if (remote === undefined) delete next[key];
      else next[key] = remote;
      continue;
    }
    changes.push({ store: r.store, id: r.id, value: r.deleted ? undefined : r.data });
    if (remote === undefined) delete next[key];
    else next[key] = remote;
  }
  return { changes, known: next };
}

/** Rows to upsert for every local change since the last sync, deletions as tombstones. */
export function planPush(local: LocalMap, known: Known, now: string): { rows: Row[]; known: Known } {
  const next = { ...known };
  const rows: Row[] = [];
  for (const [key, value] of Object.entries(local)) {
    const h = hash(value);
    if (known[key] === h) continue;
    const [store, id] = splitKey(key);
    rows.push({ store, id, data: value, deleted: false, updated_at: now });
    next[key] = h;
  }
  for (const key of Object.keys(known)) {
    if (key in local) continue;
    const [store, id] = splitKey(key);
    // Settings are never deleted, only replaced.
    if (store === 'settings') continue;
    rows.push({ store, id, data: null, deleted: true, updated_at: now });
    delete next[key];
  }
  return { rows, known: next };
}

/**
 * After a full read of the account: the records that did not find their place here, by key. One deleted
 * here and not sent yet is meant to be missing. Settings are left out: a value this version
 * can't read is replaced by the device's own.
 */
export const missingHere = (local: LocalMap, knownBefore: Known, rows: Row[]): string[] =>
  rows.filter((r) => !r.deleted && r.store !== 'settings').map((r) => keyOf(r.store, r.id)).filter((k) => !(k in local) && knownBefore[k] === undefined);

/** Applies changes to a list of records by id, keeping order; new ones go first or last. */
export function applyToList<T extends { id: string }>(list: T[], changes: { id: string; value: unknown }[], newFirst = false): T[] {
  if (!changes.length) return list;
  const byId = new Map(changes.map((c) => [c.id, c.value as T | undefined]));
  const out: T[] = [];
  for (const x of list) {
    if (!byId.has(x.id)) out.push(x);
    else {
      const v = byId.get(x.id);
      if (v !== undefined) out.push(v);
      byId.delete(x.id);
    }
  }
  const added = [...byId.values()].filter((v): v is T => v !== undefined);
  return newFirst ? [...added, ...out] : [...out, ...added];
}
