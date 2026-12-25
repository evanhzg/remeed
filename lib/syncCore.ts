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
/**
 * A stock item as the server last gave it, or last took it: others change it too (the circle,
 * "Fait" in a notification), so a change made here is merged with theirs instead of replacing it.
 * `sent`: what was being sent when nothing more was heard.
 */
export type Seen = { data?: unknown; at?: string; sent?: { data: unknown; at: string } };
/** `item/${id}` → what was last seen of it. */
export type Base = Record<string, Seen>;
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

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * One stock item changed on both sides since `base`. The quantity is counted: both changes add up,
 * never under 0. Any other field: ours if we changed it, else theirs.
 */
export function mergeItem(base: Obj, mine: Obj, theirs: Obj): Obj {
  const out: Obj = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = stable(mine[k]) === stable(base[k]) ? theirs[k] : mine[k];
    if (v !== undefined) out[k] = v;
  }
  const [b, m, t] = [base.qty, mine.qty, theirs.qty];
  if (typeof b === 'number' && typeof m === 'number' && typeof t === 'number') out.qty = Math.max(0, Math.round((t + m - b) * 1000) / 1000);
  // Counted on both sides: two counts don't add up, the later one stands with its number.
  // Counted on one side only, or taken back: the rules above.
  if (mine.countedAt !== base.countedAt && theirs.countedAt !== base.countedAt && typeof mine.countedAt === 'number' && typeof theirs.countedAt === 'number') {
    const later = theirs.countedAt > mine.countedAt ? theirs : mine;
    out.countedAt = later.countedAt;
    out.qty = later.qty;
  }
  // What either side's quantity covers stays covered.
  if (mine.coveredTo !== base.coveredTo && theirs.coveredTo !== base.coveredTo && typeof mine.coveredTo === 'number' && typeof theirs.coveredTo === 'number') out.coveredTo = Math.max(mine.coveredTo, theirs.coveredTo);
  return out;
}

/** `theirs`, counted at the latest recount of it among the rows that this device has never had: a member's count is only a move. */
function withCount(theirs: Obj, id: string, since: unknown, rows: Row[], local: LocalMap, known: Known): Obj {
  // Never back: not before what they already say, nor before the count we started from.
  const counted = Math.max(typeof since === 'number' ? since : 0, typeof theirs.countedAt === 'number' ? theirs.countedAt : 0);
  let at = counted;
  for (const r of rows) {
    const key = keyOf(r.store, r.id);
    const m = r.data;
    if (r.store !== 'move' || r.deleted || key in local || key in known || !isObj(m)) continue;
    if (m.itemId === id && m.reason === 'correct' && typeof m.at === 'number' && m.at > at) at = m.at;
  }
  return at > counted ? { ...theirs, countedAt: at } : theirs;
}

/** The version our own change started from: the one last seen, or the one we sent if it did arrive. */
function baseOf(seen: Seen | undefined, r: Row): Obj | undefined {
  const arrived = seen?.sent && (seen.data === undefined || Date.parse(seen.sent.at) === Date.parse(r.updated_at));
  const from = arrived ? seen.sent!.data : seen?.data;
  return isObj(from) ? from : undefined;
}

const localHash = (local: LocalMap, key: string) => (key in local ? hash(local[key]) : undefined);

/**
 * Applies pulled rows. A key changed locally since the last sync is left alone
 * (it is pushed next), a stock item merged; otherwise the server's version replaces the local one.
 * Mutates nothing: returns the changes, the next known map and the next `base`.
 */
export function planPull(local: LocalMap, known: Known, rows: Row[], base: Base = {}): { changes: Change[]; known: Known; base: Base } {
  const next = { ...known };
  const seen = { ...base };
  const changes: Change[] = [];
  for (const r of rows) {
    const key = keyOf(r.store, r.id);
    const mine = localHash(local, key);
    const remote = r.deleted ? undefined : hash(r.data);
    // A device that never synced a setting holds only its defaults: the account's wins.
    const fresh = r.store === 'settings' && known[key] === undefined && !r.deleted;
    const dirty = mine !== known[key] && !fresh;
    if (r.store === 'item') seen[key] = { data: r.deleted ? null : r.data, at: r.updated_at };
    if (dirty) {
      // Both sides already agree: nothing to push or apply.
      if (mine === remote) {
        if (remote === undefined) delete next[key];
        else next[key] = remote;
      } else if (r.store === 'item' && key in local && isObj(local[key])) {
        const ours = local[key];
        const from = baseOf(base[key], r);
        let merged = from && !r.deleted && isObj(r.data) ? mergeItem(from, ours, withCount(r.data, r.id, from.countedAt, rows, local, known)) : ours;
        // Restored from an older backup: what was kept from the circle since stays so.
        if (merged.private === undefined && isObj(r.data) && r.data.private === true) merged = { ...merged, private: true };
        if (hash(merged) !== mine) changes.push({ store: 'item', id: r.id, value: merged });
        if (remote !== undefined) next[key] = remote;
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
  return { changes, known: next, base: seen };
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
/** An item as public.stock_push takes it: with the version it was made from, and a date the server will take. */
export type ItemPush = { id: string; data: unknown; deleted: boolean; updated_at: string; base: string | null };

/** Splits what goes through stock_push from the rest, and notes what is being sent, in case no answer comes. */
export function planItems(rows: Row[], base: Base): { items: ItemPush[]; rest: Row[]; base: Base } {
  const next = { ...base };
  const items: ItemPush[] = [];
  for (const r of rows) {
    if (r.store !== 'item') continue;
    const key = keyOf('item', r.id);
    const at = base[key]?.at;
    // A phone whose clock is late would send something older than what is there: refused.
    const updated_at = at && Date.parse(at) >= Date.parse(r.updated_at) ? new Date(Date.parse(at) + 1).toISOString() : r.updated_at;
    items.push({ id: r.id, data: r.data, deleted: r.deleted, updated_at, base: at ?? null });
    next[key] = { ...base[key], sent: { data: r.data, at: updated_at } };
  }
  return { items, rest: rows.filter((r) => r.store !== 'item'), base: next };
}

/** After the answer: what was written is the new version seen; what wasn't is still to send (`known` as before). */
export function settleItems(items: ItemPush[], written: readonly string[], before: Known, known: Known, base: Base): { known: Known; base: Base; refused: string[] } {
  const next = { ...known };
  const seen = { ...base };
  const refused: string[] = [];
  for (const i of items) {
    const key = keyOf('item', i.id);
    if (written.includes(i.id)) {
      seen[key] = { data: i.data, at: i.updated_at };
      continue;
    }
    refused.push(i.id);
    // Not written: nothing of ours is on its way any more.
    seen[key] = { data: base[key]?.data, at: base[key]?.at };
    if (before[key] === undefined) delete next[key];
    else next[key] = before[key];
  }
  return { known: next, base: seen, refused };
}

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
