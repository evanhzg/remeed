import { describe, expect, it } from 'vitest';
import { leftLine, leftOf } from './leftText';
import type { Item } from './predict';

const NOW = Date.parse('2026-12-26T09:00:00+01:00');
const doli: Item = { id: 'd', name: 'Doliprane', icon: 'cube', unit: 'comprimé', qty: 12, minQty: 2, leadDays: 7, createdAt: NOW, type: 'medication', usagePerDay: 2 };

describe('what is left, as Stock counts it', () => {
  it('says the count, about how many days, and until when', () => {
    expect(leftOf(doli, [], [], NOW, 'fr')).toBe('12 comprimés, environ 6 jours, jusqu’au 1er janv.');
    expect(leftOf(doli, [], [], NOW, 'en')).toMatch(/^12 comprimés?, about 6 days, until (1 Jan|Jan 1)/);
    expect(leftLine(doli, [], [], NOW, 'fr')).toBe('Doliprane\u00a0: 12 comprimés, environ 6 jours, jusqu’au 1er janv.');
  });

  it('a count without daily use has no days; an empty one is out', () => {
    expect(leftOf({ ...doli, usagePerDay: undefined }, [], [], NOW, 'fr')).toBe('12 comprimés');
    expect(leftOf({ ...doli, qty: 0 }, [], [], NOW, 'fr')).toBe('épuisé');
  });

  it('an estimate since the last count reads "environ"', () => {
    const counted = { ...doli, countedAt: NOW - 3 * 86_400_000, createdAt: NOW - 3 * 86_400_000 };
    expect(leftOf(counted, [], [], NOW, 'fr')).toMatch(/^environ 6 comprimés/);
  });
});
