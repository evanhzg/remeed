// The simple stock list: how it is sorted and grouped. Pure, unit-tested.

import { ITEM_TYPES, type ItemType, typeOf } from './itemTypes';
import { type Item, type See, sortByUrgency, status } from './predict';

export const STOCK_SORTS = ['urgency', 'expiry', 'name', 'diabetes', 'type', 'low', 'new', 'category'] as const;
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

/** The soonest expiry first (as `see` gives it: an opened insulin counts), then what has none, by name. */
export function sortByExpiry(items: Item[], see: See = (i) => i): Item[] {
  const at = (i: Item) => see(i).expiresAt ?? Infinity;
  return [...items].sort((a, b) => (at(a) === at(b) ? byName(a, b) : at(a) - at(b)));
}

/** More items than this, and the stock can be searched. */
export const SEARCH_ABOVE = 10;

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** The items holding every word typed, in their name (`nameOf`: as shown), brand, variant or category; accents don't matter. */
export function searchStock(items: Item[], query: string, nameOf: (name: string) => string = (n) => n): Item[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const text = fold([nameOf(i.name), i.brand, i.variant, i.category].filter(Boolean).join(' '));
    return words.every((w) => text.includes(w));
  });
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
    case 'expiry':
      return one(sortByExpiry(items, see));
    case 'name':
      return one([...items].sort(byName));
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
