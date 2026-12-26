// Pure run-out / change-cycle prediction. No I/O, fully unit-tested.

import type { Details, ItemType } from './itemTypes';

export const DAY_MS = 86_400_000;

export type Item = {
  id: string;
  name: string;
  /** A drawn icon (lib/icons) or, saved before them, an Ionicons name. */
  icon: string;
  /** Which one exactly: "Fleur du Pays", "paquet de 40 g". */
  brand?: string;
  variant?: string;
  unit: string;
  qty: number;
  minQty: number;
  /** Average units consumed per day. Optional if changeEveryDays is set. */
  usagePerDay?: number;
  /** Device-style items (sensor, pump site, lancet…): replaced every N days. */
  changeEveryDays?: number;
  lastChangedAt?: number; // epoch ms
  /** When the quantity was last said to be right; none: when the item was added. */
  countedAt?: number; // epoch ms
  /**
   * Intakes due before this are already out of `qty`: set only when a quantity that covers them is
   * written (a recount, or an estimate of past days saved as the count), so a late tick skips them.
   */
  coveredTo?: number; // epoch ms
  /** Only on an item as `resolveItem` sees it, never saved: its `qty` is an estimate. */
  estimate?: Estimate;
  expiresAt?: number; // epoch ms
  /** Warn this many days before something is due. */
  leadDays: number;
  createdAt: number;
  /** Kind of item. Missing on items saved before types: use `typeOf` in itemTypes. */
  type?: ItemType;
  /** Per-type details (model, posologie, units per pen…), plain JSON. */
  details?: Details;
  /** How it is bought: units per box. `label` replaces the word "box". */
  box?: Box;
  /** The person's own category ("Voyage", "Pharmacie"…), free text; none = uncategorised. */
  category?: string;
  /** Barcodes of its boxes (normalized, see lib/barcodes), latest first: a scan finds it. */
  codes?: string[];
  /** Kept to its owner: hidden from their circle, with its moves and its discussion (public.item_visible). */
  private?: boolean;
  /** Whom it is for (lib/people.ts): the person's id, with a copy of their name and colour. None: the main person. */
  for?: { id: string; name: string; color: string };
};

export type Box = { size: number; label?: string };

/** `stored`: the quantity as counted and recorded; `countedAt`: the count it starts from. */
export type Estimate = { stored: number; countedAt: number };

/** What the estimate reads of a stock move (lib/store.ts). */
export type StockMove = { itemId: string; reason: string; delta: number; at: number; short?: number };

export type Level = 'ok' | 'soon' | 'now';
export type Reason = 'low' | 'runout' | 'change' | 'expiry';

export type Status = {
  level: Level;
  reason: Reason | null;
  /** Days of stock left at current usage, or null if usage is unknown. */
  daysLeft: number | null;
  runOutAt: number | null;
  /** For what is changed every N days: how long the spares last, the one in place apart. */
  spareDays: number | null;
  /** The day to buy more by: `leadDays` before it runs out. */
  reorderAt: number | null;
  nextChangeAt: number | null;
  /** Earliest of run-out, next change and expiry. */
  dueAt: number | null;
  /** When the earliest warning should fire, or null. */
  alertAt: number | null;
};

export function effectiveUsage(item: Pick<Item, 'usagePerDay' | 'changeEveryDays'>): number | null {
  if (item.usagePerDay && item.usagePerDay > 0) return item.usagePerDay;
  if (item.changeEveryDays && item.changeEveryDays > 0) return 1 / item.changeEveryDays;
  return null;
}

/** Changed every N days (sensor, pump site): its spares are used one change at a time. */
export const isCycle = (item: Pick<Item, 'usagePerDay' | 'changeEveryDays'>): boolean =>
  !!item.changeEveryDays && item.changeEveryDays > 0 && !(item.usagePerDay && item.usagePerDay > 0);

/** Calendar days from one instant to another, in the running time zone. */
export function calendarDays(from: number, to: number): number {
  const day = (ts: number) => new Date(ts).setHours(12, 0, 0, 0);
  return Math.max(0, Math.round((day(to) - day(from)) / DAY_MS));
}

/** The longest move history read from the server, and kept on a device: a list that long is missing older ones. */
export const MOVES_READ = 1000;
export const MOVES_KEPT = 2000;

/** Where a cut history starts: before it, restocks may be missing, so no daily use is taken. */
const historyStart = (moves: StockMove[]): number =>
  moves.length === MOVES_READ || moves.length >= MOVES_KEPT ? moves.reduce((at, m) => Math.min(at, m.at), Infinity) : -Infinity;

const thousandths = (n: number) => Math.round(n * 1000) / 1000;

/** The last time the quantity was said to be right: the item's date, or a later correction. */
export function countedAt(item: Pick<Item, 'id' | 'countedAt' | 'createdAt'>, moves: StockMove[]): number | undefined {
  return moves.reduce<number | undefined>((at, m) => (m.itemId === item.id && m.reason === 'correct' && !(at! >= m.at) ? m.at : at), item.countedAt ?? item.createdAt);
}

/**
 * What is probably left: the count, less the use per day for each day since (up to `until`),
 * plus what was bought. A recorded use is part of that daily use, not on top of it: between
 * two purchases, the larger of the two is taken. Never under 0, so a box bought after
 * running out is counted whole.
 */
export function estimateQty(item: Pick<Item, 'id' | 'qty' | 'countedAt' | 'createdAt'>, usage: number, moves: StockMove[], until: number): number {
  const start = countedAt(item, moves);
  if (start === undefined) return item.qty;
  let from = Math.max(start, historyStart(moves));
  const since = moves.filter((m) => m.itemId === item.id && m.reason !== 'correct' && m.at > from).sort((a, b) => a.at - b.at);
  // What a move really changed: one that asked for more than there was says by how much.
  const change = (m: StockMove) => m.delta + (m.delta < 0 ? (m.short ?? 0) : 0);
  let qty = Math.max(0, item.qty - since.reduce((n, m) => n + change(m), 0));
  let recorded = 0;
  const spend = (to: number) => {
    qty = Math.max(0, qty - Math.max(usage * calendarDays(from, to), recorded));
    from = Math.max(from, to);
    recorded = 0;
  };
  for (const m of since) {
    if (m.delta > 0) {
      spend(Math.min(m.at, until));
      qty += m.delta;
    } else recorded -= change(m);
  }
  spend(until);
  return thousandths(qty);
}

export function status(item: Item, now: number = Date.now()): Status {
  const usage = effectiveUsage(item);
  const qty = Math.max(0, item.qty);
  const nextChangeAt =
    item.changeEveryDays && item.lastChangedAt
      ? item.lastChangedAt + item.changeEveryDays * DAY_MS
      : null;
  // Spares start where the one in place ends: its change date, however long ago that was.
  const spareDays = usage && isCycle(item) ? qty / usage : null;
  const runOutAt = usage ? ((spareDays !== null ? nextChangeAt : null) ?? now) + (qty / usage) * DAY_MS : null;
  const daysLeft = runOutAt !== null ? Math.max(0, (runOutAt - now) / DAY_MS) : null;

  // Each deadline has its own warning window: restock/expiry use leadDays,
  // a device change only warns shortly before (≤ 1 day, ≤ ¼ of the cycle).
  const deadlines: { at: number; alertAt: number; reason: Reason }[] = [];
  const lead = item.leadDays * DAY_MS;
  if (runOutAt !== null) deadlines.push({ at: runOutAt, alertAt: runOutAt - lead, reason: 'runout' });
  if (nextChangeAt !== null && item.changeEveryDays) {
    const changeLead = Math.min(DAY_MS, (item.changeEveryDays * DAY_MS) / 4);
    deadlines.push({ at: nextChangeAt, alertAt: nextChangeAt - changeLead, reason: 'change' });
  }
  if (item.expiresAt) deadlines.push({ at: item.expiresAt, alertAt: item.expiresAt - lead, reason: 'expiry' });

  const byDue = [...deadlines].sort((a, b) => a.at - b.at);
  const byAlert = [...deadlines].sort((a, b) => a.alertAt - b.alertAt);
  const dueAt = byDue[0]?.at ?? null;
  const alertAt = byAlert[0]?.alertAt ?? null;

  let level: Level = 'ok';
  let reason: Reason | null = null;
  if (byDue[0] && byDue[0].at <= now) {
    level = 'now';
    reason = byDue[0].reason;
  } else if (qty <= item.minQty) {
    level = qty === 0 ? 'now' : 'soon';
    reason = 'low';
  } else if (byAlert[0] && byAlert[0].alertAt <= now) {
    level = 'soon';
    reason = byAlert[0].reason;
  }

  return { level, reason, daysLeft, runOutAt, spareDays, reorderAt: runOutAt === null ? null : runOutAt - lead, nextChangeAt, dueAt, alertAt };
}

/** 0..1 fill for the ring: share of the lead window still ahead (1 = plenty). */
export function fill(item: Item, now: number = Date.now()): number {
  const s = status(item, now);
  if (s.dueAt === null) return item.qty > item.minQty ? 1 : 0;
  // Few left, however long they last: the ring says so too.
  const share = s.reason === 'low' ? item.qty / (3 * Math.max(1, item.minQty)) : 1;
  const horizon = Math.max(item.leadDays * 3, 7) * DAY_MS;
  return Math.min(1, share, Math.max(0, (s.dueAt - now) / horizon));
}

/** How each item is looked at before judging it (`resolveItem`); the items themselves come back. */
export type See = (item: Item) => Item;

export function sortByUrgency(items: Item[], now: number = Date.now(), see: See = (i) => i): Item[] {
  const rank: Record<Level, number> = { now: 0, soon: 1, ok: 2 };
  return [...items].sort((a, b) => {
    const sa = status(see(a), now);
    const sb = status(see(b), now);
    if (rank[sa.level] !== rank[sb.level]) return rank[sa.level] - rank[sb.level];
    return (sa.dueAt ?? Infinity) - (sb.dueAt ?? Infinity);
  });
}

export function daysUntil(ts: number, now: number = Date.now()): number {
  return Math.ceil((ts - now) / DAY_MS);
}
