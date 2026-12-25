import { describe, expect, it } from 'vitest';
import { unitWord } from './units';

describe('a unit beside its count', () => {
  it.each<[number, string, string]>([
    [1, 'comprimés', 'comprimé'],
    [1, 'stylos', 'stylo'],
    [2, 'comprimé', 'comprimés'],
    [2, 'patchs', 'patchs'],
  ])('French: %s %s', (n, unit, said) => expect(unitWord(n, unit, true)).toBe(said));
  it('English plurals', () => {
    expect(unitWord(1, 'tablets', false)).toBe('tablet');
    expect(unitWord(1, 'pens', false)).toBe('pen');
    expect(unitWord(8, 'patchs', false)).toBe('patches');
    expect(unitWord('1', 'patches', false)).toBe('patch');
    expect(unitWord(2, 'box', false)).toBe('boxes');
    expect(unitWord(0, 'tablet', false)).toBe('tablets');
    expect(unitWord(2, 'test strips', false)).toBe('test strips');
  });
  it('"pieces" is never shown as such in French', () => {
    expect(unitWord(2, 'pcs', true)).toBe('unités');
    expect(unitWord(1, 'pcs', true)).toBe('unité');
    expect(unitWord(1, 'pcs', false)).toBe('pc');
  });
  it('leaves measures and abbreviations, and agrees "de …" units on their first word', () => {
    for (const u of ['mg', 'ml', 'U', 'cp', 'gél.', '× 1 L']) expect(unitWord(3, u, true)).toBe(u);
    expect(unitWord('1,5', 'comprimés sécables', true)).toBe('comprimé sécable');
    expect(unitWord(3, 'boîte de compresses', true)).toBe('boîtes de compresses');
    expect(unitWord(2, 'mois', true)).toBe('mois');
  });
  it('keeps a final s that belongs to the word, and measures', () => {
    for (const u of ['repas', 'vis', 'souris', 'brebis', 'radis', 'lens', 'gas']) expect(unitWord(1, u, false)).toBe(u);
    expect(unitWord(1, 'lenses', false)).toBe('lens');
    expect(unitWord(2, 'lens', false)).toBe('lenses');
    for (const u of ['mmol', 'mEq', 'gtt', 'comp', 'oz']) expect(unitWord(2, u, false)).toBe(u);
  });
});
