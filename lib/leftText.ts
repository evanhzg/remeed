// "What's left" of a stock item, for a text sent to someone (the report, the stock to share):
// "12 comprimés, ≈ 6 jours, jusqu'au 1er janv.", with the numbers and the words Stock uses (D-3:
// a guess says so).

import { lasts } from './estimateText';
import { dateLocale, isFr, num, tName, unitFor } from './i18n';
import { resolveItem } from './itemTypes';
import { type Item, type StockMove, status } from './predict';

const DAY = 86_400_000;

type Log = Parameters<typeof resolveItem>[1];

/** "1 janv.", "1er janv." in French. */
function shortDay(ts: number): string {
  const d = new Date(ts);
  const text = d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });
  return isFr && d.getDate() === 1 ? text.replace(/^1(?=\D)/, '1er') : text;
}

const until = (day: string) => (isFr ? `jusqu’au ${day}` : `until ${day}`);

/** What is left of it, how long that lasts and until when. */
export function leftOf(raw: Item, entries: Log, moves: StockMove[], now: number): string {
  const item = resolveItem(raw, entries, moves, now);
  const qty = Math.max(0, Math.round(item.qty * 10) / 10);
  // Nothing left: counted empty, or most likely (an estimate).
  if (qty <= 0) return lasts(item, 0);
  const estimated = !!item.estimate && Math.abs(item.estimate.stored - item.qty) >= 1;
  const parts = [`${estimated ? '≈ ' : ''}${num(qty)} ${unitFor(qty, item.unit)}`];
  const { daysLeft } = status(item, now);
  if (daysLeft !== null && Number.isFinite(daysLeft)) {
    parts.push(lasts(item, daysLeft));
    if (daysLeft >= 1) parts.push(until(shortDay(now + daysLeft * DAY)));
  }
  return parts.join(', ');
}

/** "Doliprane : 12 comprimés, ≈ 6 jours, jusqu'au 1er janv." */
export const leftLine = (raw: Item, entries: Log, moves: StockMove[], now: number): string => `${tName(raw.name)}${isFr ? '\u00a0:' : ':'} ${leftOf(raw, entries, moves, now)}`;
