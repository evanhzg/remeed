// "What's left" of a stock item, for a text sent to someone (the report, the stock to share):
// "12 comprimés, environ 6 jours, jusqu'au 1er janv.", from the same numbers Stock shows.
// An estimated count, and any number of days, read "environ" (D-3).

import { dateLocale, isFr, num, tName, unitFor } from './i18n';
import { resolveItem } from './itemTypes';
import { type Item, type StockMove, status } from './predict';

const DAY = 86_400_000;

type Log = Parameters<typeof resolveItem>[1];

/** "1 janv.", "1er janv." in French. */
function shortDay(ts: number, fr: boolean): string {
  const d = new Date(ts);
  const text = d.toLocaleDateString(fr ? 'fr-FR' : dateLocale.startsWith('fr') ? 'en-GB' : dateLocale, { day: 'numeric', month: 'short' });
  return fr && d.getDate() === 1 ? text.replace(/^1(?=\D)/, '1er') : text;
}

const en = {
  qty: (n: string, unit: string, about: boolean) => `${about ? 'about ' : ''}${n} ${unit}`,
  days: (n: number) => (n < 1 ? 'less than a day' : `about ${n} day${n === 1 ? '' : 's'}`),
  until: (day: string) => `until ${day}`,
  out: 'out',
};
const fr: typeof en = {
  qty: (n, unit, about) => `${about ? 'environ ' : ''}${n} ${unit}`,
  days: (n) => (n < 1 ? 'moins d’un jour' : `environ ${n} jour${n === 1 ? '' : 's'}`),
  until: (day) => `jusqu’au ${day}`,
  out: 'épuisé',
};

/** What is left of it, how long that lasts and until when. */
export function leftOf(raw: Item, entries: Log, moves: StockMove[], now: number, lang: 'fr' | 'en' = isFr ? 'fr' : 'en'): string {
  const tx = lang === 'fr' ? fr : en;
  const item = resolveItem(raw, entries, moves, now);
  const qty = Math.max(0, Math.round(item.qty * 10) / 10);
  if (qty <= 0) return tx.out;
  const estimated = !!item.estimate && Math.abs(item.estimate.stored - item.qty) >= 1;
  const parts = [tx.qty(num(qty), unitFor(qty, item.unit), estimated)];
  const { daysLeft } = status(item, now);
  if (daysLeft !== null && Number.isFinite(daysLeft)) {
    const n = Math.floor(daysLeft);
    parts.push(tx.days(n));
    if (n >= 1) parts.push(tx.until(shortDay(now + daysLeft * DAY, lang === 'fr')));
  }
  return parts.join(', ');
}

/** "Doliprane : 12 comprimés, environ 6 jours, jusqu'au 1er janv." */
export const leftLine = (raw: Item, entries: Log, moves: StockMove[], now: number, lang: 'fr' | 'en' = isFr ? 'fr' : 'en'): string =>
  `${tName(raw.name)}${lang === 'fr' ? '\u00a0:' : ':'} ${leftOf(raw, entries, moves, now, lang)}`;
