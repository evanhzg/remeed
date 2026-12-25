// What needs planning ahead: low stock, a prescription ending, an open insulin past
// its days. Shared by the Today card and the push planner. Pure, no I/O.
// Days are local calendar days of the timestamps given.

import type { Entry } from './diabetes';
import { DEFAULT_OPEN_DAYS, dayOf, openExpiry, parseDay, resolveItem, rxEndOf, rxState, typeOf } from './itemTypes';
import { DAY_MS, type Item, type StockMove, status } from './predict';

/** Show an open insulin this many days before it has to be thrown away. */
export const OPEN_SOON_DAYS = 3;

/**
 * Below the minimum, or running out within `leadDays` (predict.ts's run-out warning).
 * `daysLeft` is null when the usage is unknown; `qty` is what is probably left.
 */
export function lowStock(raw: Item, entries: Entry[], moves: StockMove[], now: number): { daysLeft: number | null; qty: number } | null {
  // A finished treatment has nothing left to restock.
  const end = parseDay(raw.details?.endDate);
  if (typeOf(raw) === 'medication' && end !== null && dayOf(end) < dayOf(now)) return null;
  const item = resolveItem(raw, entries, moves, now);
  const qty = Math.max(0, item.qty);
  const { daysLeft } = status(item, now);
  return qty <= item.minQty || (daysLeft !== null && daysLeft <= item.leadDays) ? { daysLeft, qty } : null;
}

/** The medication's prescription, once inside its warning window (or over). */
export function rxDue(item: Item, now: number): { rxEnd: string; daysLeft: number; level: 'soon' | 'now' } | null {
  if (typeOf(item) !== 'medication') return null;
  const state = rxState(item.details ?? {}, now);
  if (!state || state.level === 'ok') return null;
  return { rxEnd: rxEndOf(item.details!)!, daysLeft: state.daysLeft, level: state.level };
}

/** The open insulin container: calendar days until it must be thrown away (0 = today). */
export function openDue(item: Item, now: number): { daysLeft: number; openDays: number } | null {
  if (typeOf(item) !== 'insulin') return null;
  const d = item.details ?? {};
  const expiry = openExpiry(d);
  if (expiry === null) return null;
  const daysLeft = Math.round((parseDay(dayOf(expiry))! - parseDay(dayOf(now))!) / DAY_MS);
  return { daysLeft, openDays: d.openDays && d.openDays > 0 ? d.openDays : DEFAULT_OPEN_DAYS };
}
