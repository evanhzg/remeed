// What is said about an estimated quantity: that it is one, since when, and how to correct it.

import { isOne } from './units';
import { dateLocale, isFr, num, t, unitFor } from './i18n';
import { calendarDays, type Item } from './predict';

const day = (ts: number) => new Date(ts).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });

const en = {
  days: (n: number) => (n <= 0 ? 'probably out' : `≈ ${t.daysLeft(n)}`),
  left: (n: number, unit: string) => `estimate: ≈ ${num(n)} ${unitFor(n, unit)} left`,
  ago: (n: number) => (n <= 0 ? 'counted today' : n === 1 ? 'counted yesterday' : `counted ${n} days ago`),
  recount: 'Recount',
  spares: (n: number) => (n <= 0 ? 'no spare' : n === 1 ? 'spares: 1 day' : `spares: ${n} days`),
  orderBy: (ts: number) => `order by ${day(ts)}`,
  orderNow: 'order now',
  typeCount: (unit: string) => `Type the count (${unit})`,
  lastCount: 'last count',
  countButton: (value: string, unit: string, last: boolean) => `${value} ${unit}, ${last ? 'last count, ' : ''}type the count`,
};

const fr: typeof en = {
  days: (n) => (n <= 0 ? 'sans doute épuisé' : `≈ ${t.daysLeft(n)}`),
  left: (n, unit) => `estimation : ≈ ${num(n)} ${unitFor(n, unit)} restant${isOne(n, true) ? '' : 's'}`,
  ago: (n) => (n <= 0 ? 'compté aujourd’hui' : n === 1 ? 'compté hier' : `compté il y a ${n} jours`),
  recount: 'Recompter',
  spares: (n) => (n <= 0 ? 'aucune réserve' : n === 1 ? 'réserve : 1 jour' : `réserve : ${n} jours`),
  orderBy: (ts) => `à commander avant le ${day(ts)}`,
  orderNow: 'à commander maintenant',
  typeCount: (unit) => `Saisir le nombre (${unit})`,
  lastCount: 'dernier comptage',
  countButton: (value, unit, last) => `${value} ${unit}, ${last ? 'dernier comptage, ' : ''}saisir le nombre`,
};

export const tes = isFr ? fr : en;

/** How long it lasts, as Stock says it: "≈ 6 jours", "sans doute épuisé" for a guess, "épuisé" once counted empty (D-3). */
export function lasts(item: Item, daysLeft: number): string {
  if (daysLeft < 1 && item.qty > 0) return t.lessThanDay;
  // Counted as empty is no guess.
  if ((item.estimate?.stored ?? item.qty) <= 0) return t.daysLeft(0);
  return tes.days(Math.floor(daysLeft));
}

/** For an item as `resolveItem` sees it: the estimate, when it is at least one unit off what was counted. */
export function estimateLine(item: Item, now: number): string | null {
  const e = item.estimate;
  if (!e || Math.abs(e.stored - item.qty) < 1) return null;
  return `${tes.left(Math.round(item.qty * 10) / 10, item.unit)} · ${tes.ago(calendarDays(e.countedAt, now))}`;
}

/** When to buy the spares of what is changed every N days. */
export const orderText = (reorderAt: number, now: number) => (reorderAt <= now ? tes.orderNow : tes.orderBy(reorderAt));
