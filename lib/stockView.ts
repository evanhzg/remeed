// The simple stock list: how it is sorted and grouped. Pure, unit-tested.

import { ITEM_TYPES, type ItemType, typeOf } from './itemTypes';
import { type Item, type See, sortByUrgency, status } from './predict';

export const STOCK_SORTS = ['urgency', 'diabetes', 'type', 'low', 'new', 'category'] as const;
export type StockSort = (typeof STOCK_SORTS)[number];

export const MAX_CATEGORY = 30;
/** A category as stored: trimmed, one line, bounded. Empty means none. */
export const cleanCategory = (s: string | undefined): string | undefined => s?.replace(/\s+/g, ' ').trim().slice(0, MAX_CATEGORY) || undefined;

export const DIABETES_TYPES: ItemType[] = ['sensor', 'pumpSite', 'insulin'];

export type StockGroup = {
  /** An item type, 'diabetes' | 'rest', a category name ('' = none), or 'all'. */
  key: string;
  items: Item[];
};

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name);

/** Lowest stock first: at or under the minimum, the emptiest relative to it first; the rest by name. */
export function sortByLow(items: Item[]): Item[] {
  const ratio = (i: Item) => (i.minQty > 0 ? i.qty / i.minQty : i.qty <= 0 ? 0 : Infinity);
  const under = (i: Item) => (i.qty <= i.minQty ? 0 : 1);
  return [...items].sort((a, b) => under(a) - under(b) || ratio(a) - ratio(b) || a.qty - b.qty || byName(a, b));
}

/** The categories in use, alphabetical. */
export const categoriesOf = (items: Item[]): string[] =>
  [...new Set(items.map((i) => i.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b));

/** Items split for the list. Empty groups are left out. */
export function groupStock(items: Item[], sort: StockSort, now: number = Date.now(), see?: See): StockGroup[] {
  const urgent = sortByUrgency(items, now, see);
  const one = (list: Item[]): StockGroup[] => (list.length ? [{ key: 'all', items: list }] : []);
  switch (sort) {
    case 'urgency':
      return one(urgent);
    case 'low':
      return one(sortByLow(items));
    case 'new':
      return one([...items].sort((a, b) => b.createdAt - a.createdAt || byName(a, b)));
    case 'diabetes': {
      const d = urgent.filter((i) => DIABETES_TYPES.includes(typeOf(i)));
      const rest = urgent.filter((i) => !DIABETES_TYPES.includes(typeOf(i)));
      return [
        ...(d.length ? [{ key: 'diabetes', items: d }] : []),
        ...(rest.length ? [{ key: 'rest', items: rest }] : []),
      ];
    }
    case 'type':
      return ITEM_TYPES.map((k) => ({ key: k, items: urgent.filter((i) => typeOf(i) === k) })).filter((g) => g.items.length);
    case 'category': {
      const named = categoriesOf(items).map((k) => ({ key: k, items: urgent.filter((i) => i.category === k) }));
      const loose = urgent.filter((i) => !i.category);
      return loose.length ? [...named, { key: '', items: loose }] : named;
    }
  }
}

export const isStockSort = (v: unknown): v is StockSort => (STOCK_SORTS as readonly unknown[]).includes(v);

/** Counts for the list's summary line. */
export function stockSummary(items: Item[], now: number = Date.now(), see: See = (i) => i): { total: number; low: number } {
  return { total: items.length, low: items.filter((i) => status(see(i), now).level !== 'ok').length };
}
