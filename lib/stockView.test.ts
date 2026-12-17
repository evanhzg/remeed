import { describe, expect, it } from 'vitest';
import type { Item } from './predict';
import { categoriesOf, cleanCategory, groupStock, sortByLow } from './stockView';

const NOW = Date.UTC(2026, 11, 17);
const item = (o: Partial<Item> & { id: string }): Item => ({
  name: o.id, icon: 'cube-outline', unit: 'u', qty: 10, minQty: 2, leadDays: 7, createdAt: 1, ...o,
});

describe('cleanCategory', () => {
  it('trims, flattens and bounds; empty means none', () => {
    expect(cleanCategory('  Pharmacie \n du  coin ')).toBe('Pharmacie du coin');
    expect(cleanCategory('   ')).toBeUndefined();
    expect(cleanCategory(undefined)).toBeUndefined();
    expect(cleanCategory('x'.repeat(80))).toHaveLength(30);
  });
});

describe('sortByLow', () => {
  it('puts what is at or under its minimum first, emptiest first', () => {
    const a = item({ id: 'a', qty: 9, minQty: 2 });
    const b = item({ id: 'b', qty: 1, minQty: 2 });
    const c = item({ id: 'c', qty: 0, minQty: 4 });
    expect(sortByLow([a, b, c]).map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('groupStock', () => {
  const sensor = item({ id: 'sensor', type: 'sensor', createdAt: 5, category: 'Voyage' });
  const pills = item({ id: 'pills', type: 'medication', createdAt: 9 });
  const strips = item({ id: 'strips', type: 'supply', createdAt: 7, category: 'Voyage' });
  const all = [sensor, pills, strips];

  it('is one group for urgency, low and new', () => {
    for (const s of ['urgency', 'low', 'new'] as const) expect(groupStock(all, s, NOW)).toHaveLength(1);
    expect(groupStock(all, 'new', NOW)[0].items.map((i) => i.id)).toEqual(['pills', 'strips', 'sensor']);
  });

  it('puts diabetes items first, then the rest', () => {
    const g = groupStock(all, 'diabetes', NOW);
    expect(g.map((x) => x.key)).toEqual(['diabetes', 'rest']);
    expect(g[0].items.map((i) => i.id)).toEqual(['sensor']);
  });

  it('groups by type, skipping empty types', () => {
    expect(groupStock(all, 'type', NOW).map((g) => g.key)).toEqual(['sensor', 'medication', 'supply']);
  });

  it('groups by category with the uncategorised last', () => {
    const g = groupStock(all, 'category', NOW);
    expect(g.map((x) => x.key)).toEqual(['Voyage', '']);
    expect(g[0].items).toHaveLength(2);
    expect(categoriesOf(all)).toEqual(['Voyage']);
  });

  it('returns nothing for no items', () => {
    for (const s of ['urgency', 'diabetes', 'type', 'low', 'new', 'category'] as const) expect(groupStock([], s, NOW)).toEqual([]);
  });
});
