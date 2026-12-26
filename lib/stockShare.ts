// "Partager le stock": a plain text of what is left, until when, and what to buy, for someone
// with no account (a sister, a nurse). Pure: the screen gives the items shown on the switch.

import type { Entry } from './diabetes';
import { tfor } from './forText';
import { dateLocale, tName } from './i18n';
import { leftLine } from './leftText';
import type { Item, StockMove } from './predict';
import { named } from './tagName';
import { lowStock } from './upcoming';

export type StockShareInput = { items: Item[]; entries: Entry[]; moves: StockMove[]; now: number; /** Whose stock, when one person is shown. */ who?: string };

export function stockText({ items, entries, moves, now, who }: StockShareInput): string {
  const day = new Date(now).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' });
  const sorted = [...items].sort((a, b) => tName(a.name).localeCompare(tName(b.name), dateLocale));
  const buy = sorted.filter((i) => lowStock(i, entries, moves, now));
  // Everyone's together: each line says whose it is.
  const label = (i: Item): Item => (who ? i : { ...i, name: named(tName(i.name), i.for) });
  const out = [who ? tfor.stockOf(who) : tfor.stockTitle, tfor.asOf(day), '', tfor.leftHead, ...sorted.map((i) => `• ${leftLine(label(i), entries, moves, now)}`)];
  if (buy.length) out.push('', tfor.buyHead, ...buy.map((i) => `• ${label(i).name}`));
  return out.join('\n');
}
