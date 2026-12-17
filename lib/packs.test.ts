import { describe, expect, it } from 'vitest';
import { boxSuggestion } from './itemTypes';
import { boxWord, lineUnits, type PackLine, packRestocks, resolvePack } from './packs';
import type { Item } from './predict';

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, name: id, icon: 'cube', unit: 'pcs', qty: 0, minQty: 0, leadDays: 3, createdAt: 0, ...extra });
const items = [item('insulin', { box: { size: 5 } }), item('strips', { box: { size: 50 } }), item('catheter')];
const line = (itemId: string, qty: number, unit: PackLine['unit']): PackLine => ({ itemId, name: itemId, qty, unit });

describe('packs', () => {
  it('turns boxes into units and keeps the box count', () => {
    expect(packRestocks([line('insulin', 3, 'box'), line('strips', 1, 'box'), line('catheter', 10, 'unit')], items)).toEqual([
      { itemId: 'insulin', delta: 15, boxes: 3 },
      { itemId: 'strips', delta: 50, boxes: 1 },
      { itemId: 'catheter', delta: 10 },
    ]);
  });

  it('skips deleted items, lost box sizes and empty quantities', () => {
    const lines = [line('gone', 2, 'unit'), line('catheter', 2, 'box'), line('insulin', 0, 'box'), line('strips', NaN, 'unit')];
    expect(packRestocks(lines, items)).toEqual([]);
    expect(resolvePack(lines, items).map((r) => r.problem)).toEqual(['deleted', 'noBox', undefined, undefined]);
  });

  it('counts whole, positive quantities only', () => {
    expect(lineUnits(2.9, 'box', items[0])).toBe(10);
    expect(lineUnits(-3, 'unit', items[2])).toBe(0);
  });

  it('names boxes', () => {
    const fr = { one: 'boîte', many: 'boîtes' };
    expect(boxWord(undefined, 1, fr)).toBe('boîte');
    expect(boxWord(undefined, 2, fr)).toBe('boîtes');
    expect(boxWord('Sachet', 3, fr)).toBe('sachets');
    expect(boxWord('Étui', 1, fr)).toBe('étui');
  });

  it('suggests a box size per kind of item', () => {
    expect(boxSuggestion(item('a', { type: 'sensor' }))).toBe(1);
    expect(boxSuggestion(item('a', { type: 'insulin' }))).toBe(5);
    expect(boxSuggestion(item('a', { type: 'insulin', details: { format: 'vial' } }))).toBe(1);
    expect(boxSuggestion(item('Bandelettes', { type: 'supply' }))).toBe(50);
    expect(boxSuggestion(item('a', { type: 'other' }))).toBeUndefined();
  });
});
