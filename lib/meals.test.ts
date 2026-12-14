import { describe, expect, it } from 'vitest';
import { addPortions, byUse, type Food, options, search, totalCarbs } from './meals';

const food = (id: string, name: string, carbs: number, uses = 0, lastUsed?: string): Food => ({ id, name, carbs, uses, lastUsed });
const foods = [food('a', 'Pain', 15, 3), food('b', 'Pâtes', 42.5, 5), food('c', 'Yaourt', 6, 3, '2026-12-01T12:00:00Z')];

describe('meals', () => {
  it('totals a selection, with half portions and unknown foods ignored', () => {
    expect(totalCarbs([{ foodId: 'a', portions: 1.5 }, { foodId: 'b', portions: 0.5 }, { foodId: 'gone', portions: 2 }], foods)).toBe(43.8);
  });

  it('computes a meal total and the foods it uses', () => {
    const meal = { id: 'm', name: 'Midi', uses: 9, items: [{ foodId: 'a', portions: 2 }, { foodId: 'c', portions: 1 }] };
    const m = byUse(options(foods, [meal]))[0];
    expect([m.id, m.carbs, m.foodIds]).toEqual(['m', 36, ['a', 'c']]);
  });

  it('sorts by frequency then recency', () => {
    expect(byUse(foods).map((f) => f.id)).toEqual(['b', 'c', 'a']);
  });

  it('searches without accents or case', () => {
    expect(search(foods, 'pates').map((f) => f.id)).toEqual(['b']);
    expect(search([food('o', 'Œuf', 1)], 'oeuf')).toHaveLength(1);
    expect(search(foods, ' ')).toHaveLength(3);
  });

  it('adds and removes portions', () => {
    const two = addPortions(addPortions([], 'a', 1), 'a', 1);
    expect(two).toEqual([{ id: 'a', portions: 2 }]);
    expect(addPortions(two, 'a', -0.5)).toEqual([{ id: 'a', portions: 1.5 }]);
    expect(addPortions(two, 'a', -2)).toEqual([]);
  });
});
