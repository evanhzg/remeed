import { describe, expect, it } from 'vitest';
import { leftLine, leftOf } from './leftText';
import type { Item } from './predict';

// The tests run in English.
const NOW = Date.parse('2026-12-26T09:00:00+01:00');
const doli: Item = { id: 'd', name: 'Doliprane', icon: 'cube', unit: 'tablet', qty: 12, minQty: 2, leadDays: 7, createdAt: NOW, type: 'medication', usagePerDay: 2 };

describe('what is left, as Stock says it', () => {
  it('says the count, how many days, and until when', () => {
    expect(leftOf(doli, [], [], NOW)).toMatch(/^12 tablets, ≈ 6 days, until (1 Jan|Jan 1)/);
    expect(leftLine(doli, [], [], NOW)).toMatch(/^Doliprane: 12 tablets, ≈ 6 days/);
  });

  it('a count without daily use has no days; counted empty is out', () => {
    expect(leftOf({ ...doli, usagePerDay: undefined }, [], [], NOW)).toBe('12 tablets');
    expect(leftOf({ ...doli, qty: 0 }, [], [], NOW)).toBe('out');
  });

  it('an estimate says so, and an estimate at nothing is "probably out", not a fact (D-3)', () => {
    const counted = { ...doli, countedAt: NOW - 3 * 86_400_000, createdAt: NOW - 3 * 86_400_000 };
    expect(leftOf(counted, [], [], NOW)).toMatch(/^≈ 6 tablets/);
    const gone = { ...doli, qty: 4, countedAt: NOW - 5 * 86_400_000, createdAt: NOW - 5 * 86_400_000 };
    expect(leftOf(gone, [], [], NOW)).toBe('probably out');
  });

  it('someone else\'s insulin is not counted from the main person\'s log', () => {
    const dose = (days: number) => ({ id: `e${days}`, at: new Date(NOW - days * 86_400_000).toISOString(), kind: 'insulin' as const, insulin: 'rapid' as const, value: 30 });
    const log = Array.from({ length: 14 }, (_, i) => dose(i));
    const pens: Item = { id: 'n', name: 'Novorapid', icon: 'cube', unit: 'pen', qty: 3, minQty: 1, leadDays: 7, createdAt: NOW - 20 * 86_400_000, type: 'insulin', details: { kind: 'rapid', unitsPerContainer: 300 } };
    // The main person's pens go down with their doses…
    expect(leftOf(pens, log, [], NOW)).toMatch(/days, until/);
    expect(leftOf({ ...pens, for: { id: 'pm', name: 'Mamie', color: '#4f7cdb' } }, log, [], NOW)).toBe('3 pens');
  });
});
