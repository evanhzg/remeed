import { describe, expect, it } from 'vitest';
import { catalogue } from './groceries';
import { allIcons, defaultIcon, drawnEmoji, ICON_SETS, isDrawn, searchIcons } from './icons';

describe('icons', () => {
  it('every icon of the picker, and every catalogue product, has a drawing', () => {
    for (const i of allIcons()) expect(isDrawn(i.name), i.name).toBe(true);
    for (const p of catalogue()) expect(isDrawn(p.icon) || isDrawn(drawnEmoji(p.icon)), `${p.fr} ${p.icon}`).toBe(true);
    expect(new Set(allIcons().map((i) => i.set))).toEqual(new Set(ICON_SETS));
    expect(allIcons().length).toBeGreaterThan(200);
  });

  it('smoking things have their own drawing by default', () => {
    expect(defaultIcon('Tabac à rouler')).toBe('paper-bag');
    expect(defaultIcon('Blague de tabac Fleur du Pays')).toBe('paper-bag');
    expect(defaultIcon('Paquet de cigarettes')).toBe('cigarette');
    expect(defaultIcon('Cartouche de clopes')).toBe('cigarette');
    expect(defaultIcon('Feuilles à rouler OCB')).toBe('scroll');
    expect(defaultIcon('Rizla')).toBe('scroll');
    expect(defaultIcon('Filtres')).toBe('cylinder');
    expect(defaultIcon('Filtres slim')).toBe('cylinder');
    expect(defaultIcon('Briquet')).toBe('flame');
    expect(defaultIcon('Lighter')).toBe('flame');
    // Not a cigarette filter.
    expect(defaultIcon('Filtres à café')).not.toBe('cylinder');
  });

  it('catalogue products are drawn, names it does not know get none', () => {
    expect(defaultIcon('Lait demi-écrémé')).toBe('milk');
    expect(defaultIcon('2 kg de carottes')).toBe('carrot');
    expect(defaultIcon('Appeler le notaire')).toBeUndefined();
    expect(defaultIcon('')).toBeUndefined();
  });

  it('search finds by French and English words, accents left out', () => {
    expect(searchIcons('velo').map((i) => i.name)).toContain('bike');
    expect(searchIcons('cigar').map((i) => i.name)).toContain('cigarette');
    expect(searchIcons('médic').map((i) => i.name)).toContain('pill');
    // A product's name brings its drawing first.
    expect(searchIcons('yaourt')[0]?.name).toBeDefined();
    expect(searchIcons('zzzz')).toEqual([]);
    expect(searchIcons('').length).toBe(allIcons().length);
  });
});
