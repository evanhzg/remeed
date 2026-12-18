import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import type { Option } from './meals';
import { matchMeals, usualMeals } from './usualMeals';

let n = 0;
const carbs = (note: string | undefined, value: number, day: number, extra: Partial<Entry> = {}): Entry => ({
  id: String(n++),
  at: `2026-01-${String(day).padStart(2, '0')}T12:00:00.000Z`,
  kind: 'carbs',
  value,
  note,
  ...extra,
});
const option = (name: string, grams: number, uses: number, lastUsed?: string): Option => ({ id: `o-${name}`, name, carbs: grams, uses, lastUsed, foodIds: [] });

describe('usualMeals', () => {
  it('counts by name whatever the accents and case, with the usual carbs', () => {
    const { usual } = usualMeals([carbs('Pâtes', 60, 1), carbs('pates', 60, 2), carbs('Pâtes', 80, 3)], []);
    expect(usual).toMatchObject([{ name: 'Pâtes', carbs: 60, count: 3 }]);
  });
  it('takes the latest carbs when tied', () => {
    expect(usualMeals([carbs('Riz', 40, 1), carbs('Riz', 50, 2)], []).usual[0].carbs).toBe(50);
  });
  it('leaves out unnamed entries, the pump’s and other kinds', () => {
    const list = [carbs(undefined, 30, 1), carbs('Pompe', 30, 2, { source: 'pump' }), carbs('Note', 5, 3, { kind: 'insulin' })];
    expect(usualMeals(list, [])).toEqual({ usual: [], recent: [] });
  });
  it('puts meals seen once among the recent ones, latest first', () => {
    const r = usualMeals([carbs('Soupe', 20, 1), carbs('Tarte', 35, 4)], []);
    expect(r.usual).toEqual([]);
    expect(r.recent.map((m) => m.name)).toEqual(['Tarte', 'Soupe']);
  });
  it('joins saved meals with the log, and keeps unused ones out', () => {
    const r = usualMeals([carbs('Porridge', 45, 2)], [option('porridge', 40, 5, '2026-01-09'), option('Jamais', 10, 0)]);
    expect(r.usual).toMatchObject([{ name: 'Porridge', carbs: 45, count: 5, optionId: 'o-porridge' }]);
    expect(r.recent).toEqual([]);
  });
  it('matches the start of a name from two letters', () => {
    const { recent } = usualMeals([carbs('Pâtes', 60, 1)], []);
    expect(matchMeals('pa', recent)).toHaveLength(1);
    expect(matchMeals('p', recent)).toEqual([]);
    expect(matchMeals('tes', recent)).toEqual([]);
  });
});
