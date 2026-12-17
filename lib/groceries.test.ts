import { describe, expect, it } from 'vitest';
import { catalogue, iconOf, productOf, sectionFor, shelvesOf, suggestProducts } from './groceries';
import { addCat, addSub, aisleOf, catGroups, freeName, type ListItem, moveCat, normalize, subFor } from './lists';

const names = (typed: string, onList: string[] = [], fr = true) => suggestProducts(typed, onList, fr).map((p) => (fr ? p.fr : p.en));

describe('catalogue', () => {
  it('is large, with an icon on everything', () => {
    expect(catalogue().length).toBeGreaterThan(250);
    for (const p of catalogue()) expect(p.icon.trim()).not.toBe('');
  });

  it('never gives two products the same name in one language', () => {
    for (const lang of ['fr', 'en'] as const) {
      const seen = new Map<string, string>();
      for (const p of catalogue()) {
        const k = normalize(p[lang]);
        expect(seen.get(k), `${lang}: ${p[lang]}`).toBeUndefined();
        seen.set(k, p[lang]);
      }
    }
  });

  it('knows what is written, plural or not, with a quantity or a brand around it', () => {
    expect(iconOf('Carottes')).toBe('🥕');
    expect(iconOf('carotte')).toBe('🥕');
    expect(iconOf('Lait demi-écrémé')).toBe('🥛');
    expect(productOf('pommes de terre')?.en).toBe('Potatoes');
    expect(productOf('Pommes')?.en).toBe('Apples');
    expect(productOf('jus d’orange')?.en).toBe('Orange juice');
    expect(productOf('Pâtes')?.shelf).toBe('pantry');
    expect(productOf('chips')?.en).toBe('Crisps');
    expect(productOf('Bandelettes')?.shelf).toBe('pharmacy');
    expect(productOf('Appeler maman')).toBeUndefined();
  });
});

describe('suggestions while typing', () => {
  it('starts with names that begin like what is typed, the short ones first', () => {
    expect(names('car')[0]).toBe('Carottes');
    expect(names('to')).toContain('Tomates');
    expect(names('pâ')).toContain('Pâtes');
  });

  it('leaves out the quantity and what is already on the list', () => {
    expect(names('2 lai')[0]).toBe('Lait');
    expect(names('lai', ['Lait demi-écrémé'])).not.toContain('Lait');
  });

  it('finds a product by its other name, and in English', () => {
    expect(names('doli')).toEqual(['Paracétamol']);
    expect(names('milk', [], false)[0]).toBe('Milk');
    expect(names('')).toEqual([]);
  });
});

describe('aisles of a store', () => {
  it('reads what a section sells', () => {
    expect(shelvesOf('Fruits et légumes').sort()).toEqual(['fruit', 'veg']);
    expect(shelvesOf('Animaux')).toEqual(['pets']);
    expect(shelvesOf('Rayon 4')).toEqual([]);
  });

  it('puts an entry in the section selling it, else one on the same aisle', () => {
    const lidl = ['Légumes', 'Viande', 'Animaux', 'Jardin'];
    expect(sectionFor('Carottes', lidl, aisleOf('Carottes'))).toBe('Légumes');
    expect(sectionFor('Croquettes chat', lidl, aisleOf('Croquettes chat'))).toBe('Animaux');
    expect(sectionFor('Terreau', lidl, aisleOf('Terreau'))).toBe('Jardin');
    expect(sectionFor('Pommes', lidl, aisleOf('Pommes'))).toBe('Légumes');
    expect(sectionFor('Jambon', ['Frais', 'Épicerie'], aisleOf('Jambon'))).toBe('Frais');
    expect(sectionFor('Pommes', ['Fruits de mer', 'Fruits'], aisleOf('Pommes'))).toBe('Fruits');
    expect(sectionFor('Ruban', lidl, aisleOf('Ruban'))).toBeUndefined();
    // Milk is not meat, even if both are fresh.
    expect(sectionFor('Lait', lidl, aisleOf('Lait'))).toBeUndefined();
    expect(sectionFor('Lait', ['Viande', 'Frais'], aisleOf('Lait'))).toBe('Frais');
    expect(sectionFor('Biscottes', ['Légumes', 'Épicerie'], aisleOf('Biscottes'))).toBe('Épicerie');
    expect(sectionFor('Gel douche', ['Entretien', 'Jardin'], aisleOf('Gel douche'))).toBe('Entretien');
  });
});

describe('list categories', () => {
  const at = (id: string, text: string, cat?: string, sub?: string): ListItem => ({ id, listId: 'l', text, cat, sub, done: false, createdAt: 0, updatedAt: 0 });

  it('adds, refuses doubles, moves', () => {
    let cats = addCat([], ' Carrefour ');
    cats = addCat(cats, 'carrefour');
    cats = addCat(cats, 'Lidl');
    expect(cats.map((c) => c.name)).toEqual(['Carrefour', 'Lidl']);
    cats = addSub(cats, 'Lidl', 'Viande');
    cats = addSub(cats, 'Lidl', 'viande');
    expect(cats[1].subs).toEqual(['Viande']);
    expect(moveCat(cats, 'Lidl', -1).map((c) => c.name)).toEqual(['Lidl', 'Carrefour']);
    expect(moveCat(cats, 'Lidl', 1)).toBe(cats);
    expect(freeName(['Carrefour', 'Lidl'], 'Lidl', 'carrefour')).toBeUndefined();
    expect(freeName(['Carrefour', 'Lidl'], 'Lidl', 'Lidl Gare')).toBe('Lidl Gare');
  });

  it('picks the sub-category of a new entry', () => {
    expect(subFor('Steak haché', { name: 'Lidl', subs: ['Légumes', 'Viande'] })).toBe('Viande');
    expect(subFor('Steak haché', { name: 'Marché' })).toBeUndefined();
  });

  it('groups by category and sub-category, the rest last', () => {
    const cats = [{ name: 'Carrefour', subs: ['Légumes', 'Jouets'] }, { name: 'Lidl' }];
    const es = [at('1', 'Carottes', 'Carrefour', 'Légumes'), at('2', 'Puzzle', 'Carrefour', 'Jouets'), at('3', 'Lait', 'Carrefour'), at('4', 'Pain', 'Lidl'), at('5', 'Pommes'), at('6', 'Riz', 'Ancien')];
    const all = catGroups(es, cats, { aisles: true });
    expect(all.map((g) => g.cat)).toEqual(['Carrefour', 'Lidl', undefined]);
    expect(all[0].parts.map((p) => [p.sub, p.other, p.entries.map((e) => e.id)])).toEqual([
      ['Légumes', undefined, ['1']],
      ['Jouets', undefined, ['2']],
      [undefined, true, ['3']],
    ]);
    expect(all[1].parts).toEqual([{ entries: [es[3]], other: false }]);
    expect(all[2].parts.map((p) => p.aisle)).toEqual(['produce', 'pantry']);
    const lidl = catGroups(es, cats, { aisles: false, only: 'Lidl' });
    expect(lidl.map((g) => g.cat)).toEqual(['Lidl', undefined]);
    expect(catGroups(es.slice(4), undefined, { aisles: false })).toEqual([{ parts: [{ entries: es.slice(4) }] }]);
  });
});
