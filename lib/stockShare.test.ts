import { describe, expect, it } from 'vitest';
import type { Item } from './predict';
import { stockText } from './stockShare';

const NOW = Date.parse('2026-12-26T09:00:00+01:00');
const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({ id, name, icon: 'cube', unit: 'tablet', qty: 12, minQty: 2, leadDays: 7, createdAt: NOW, type: 'medication', ...extra });

describe('the stock to share', () => {
  it('says whose it is, what is left of each, and what to buy', () => {
    const text = stockText({ items: [item('d', 'Doliprane', { usagePerDay: 2, leadDays: 3 }), item('s', 'Strips', { qty: 1, minQty: 5 })], entries: [], moves: [], now: NOW, who: 'Mamie' });
    const lines = text.split('\n');
    expect(lines[0]).toBe('Mamie’s stock');
    expect(text).toMatch(/• Doliprane: 12 tablets, ≈ 6 days, until (1 Jan|Jan 1)/);
    expect(text).toContain('To buy\n• Strips');
    expect(text.split('To buy')[1]).not.toContain('Doliprane');
  });

  it('with nobody chosen, it is the stock, with nothing to buy said when there is none', () => {
    const text = stockText({ items: [item('d', 'Doliprane')], entries: [], moves: [], now: NOW });
    expect(text.split('\n')[0]).toBe('Stock');
    expect(text).not.toContain('To buy');
  });

  it('with everyone shown, each line says whose it is', () => {
    const mamie = { id: 'pm', name: 'Mamie', color: '#4f7cdb' };
    const text = stockText({ items: [item('d', 'Doliprane', { for: mamie }), item('s', 'Strips', { qty: 1, minQty: 5, for: mamie }), item('v', 'Ventolin')], entries: [], moves: [], now: NOW });
    expect(text).toContain('• Doliprane · Mamie: 12 tablets');
    expect(text).toContain('• Ventolin: 12 tablets');
    expect(text).toContain('To buy\n• Strips · Mamie');
  });
});
