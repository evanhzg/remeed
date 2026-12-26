import { describe, expect, it } from 'vitest';
import { aisleOf, groupByAisle, linePrice, type List, type ListItem, listTotals, moveOrder, pastPrice, keepPrices, priceKey, nextOrder, parseEntry, pendingFor, PUT_BACK, redundantSeeds, remember, restockQty, sections, splitEntries, suggest, swapOf, takenPatch, listKindFor, readEntry, splitList, sameEntry, qtyLabel, ticked, usualItems } from './lists';
import { unitWord } from './units';
import { keyOf, planPull, planPush, type Row } from './syncCore';

const entry = (id: string, p: Partial<ListItem> = {}): ListItem => ({ id, listId: 'a', text: id, done: false, createdAt: 1, updatedAt: 1, ...p });
const list = (id: string, p: Partial<List> = {}): List => ({ id, name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 1, ...p });

describe('parseEntry', () => {
  it.each([
    ['2 lait', { text: 'lait', qty: 2 }],
    ['lait x2', { text: 'lait', qty: 2 }],
    ['lait ×3', { text: 'lait', qty: 3 }],
    ['2x lait', { text: 'lait', qty: 2 }],
    ['lait 2x', { text: 'lait', qty: 2 }],
    ['500 g farine', { text: 'farine', qty: 500, unit: 'g' }],
    ['500g de farine', { text: 'farine', qty: 500, unit: 'g' }],
    ['1,5 l d’eau', { text: 'eau', qty: 1.5, unit: 'L' }],
    ['farine 1 kg', { text: 'farine', qty: 1, unit: 'kg' }],
    ['  pain   complet ', { text: 'pain complet' }],
    ['2 grosses tomates', { text: 'grosses tomates', qty: 2 }],
    ['100% pur jus', { text: '100% pur jus' }],
    ['7up', { text: '7up' }],
    ['2 gels', { text: 'gels', qty: 2 }],
    ['42', { text: '42' }],
    ['0 lait', { text: '0 lait' }],
  ])('%s', (input, out) => expect(parseEntry(input)).toEqual(out));
});

describe('prices', () => {
  it.each([
    ['lait 1,20€', { text: 'lait', price: 120 }],
    ['2 lait 1,20 €', { text: 'lait', qty: 2, price: 120 }],
    ['café 3€50', { text: 'café', price: 350 }],
    ['tomates 2.5 €', { text: 'tomates', price: 250 }],
    ['500 g farine 2 €', { text: 'farine', qty: 500, unit: 'g', price: 200 }],
    ['lait x2 1€', { text: 'lait', qty: 2, price: 100 }],
    // Never guessed: no €, or nothing but the price.
    ['lait 1,20', { text: 'lait 1,20' }],
    ['piles 9', { text: 'piles 9' }],
    ['€ symbole', { text: '€ symbole' }],
  ])('%s', (input, out) => expect(parseEntry(input)).toEqual(out));

  it('costs the price times how many, but once for a weight', () => {
    expect(linePrice({ price: 120, qty: 3 })).toBe(360);
    expect(linePrice({ price: 120, qty: 1.5 })).toBe(180);
    expect(linePrice({ price: 120, qty: 500, unit: 'g' })).toBe(120);
    expect(linePrice({ price: 120 })).toBe(120);
    expect(linePrice({ qty: 2 })).toBeUndefined();
  });

  it('sums what is left and what is ticked, leaving out what is at home', () => {
    const all = [entry('a', { price: 100, qty: 2 }), entry('b'), entry('c', { price: 50, done: true }), entry('d', { done: true }), entry('h', { price: 999, home: true })];
    expect(listTotals(all)).toEqual({ left: 200, taken: 50, priced: 2, unpriced: 2 });
  });

  it('takes over the last price of the same thing in this list, counted the same way first', () => {
    const all = [
      entry('1', { text: 'Œufs', price: 250, updatedAt: 1 }),
      entry('2', { text: 'oeuf', price: 300, updatedAt: 2 }),
      entry('3', { text: 'oeuf', price: 900, unit: 'kg', updatedAt: 3 }),
      entry('4', { text: 'pain', price: 110, listId: 'b' }),
    ];
    expect(pastPrice(all, 'a', { text: 'œuf' })).toBe(300);
    expect(pastPrice(all, 'a', { text: 'oeufs', unit: 'kg' })).toBe(900);
    expect(pastPrice(all, 'a', { text: 'pain' })).toBeUndefined();
  });
});

describe('aisleOf', () => {
  it.each([
    ['Pommes', 'produce'],
    ['pommes de terre', 'produce'],
    ['Œufs', 'fresh'],
    ['lait', 'fresh'],
    ['lait de coco', 'pantry'],
    ['lait d’avoine', 'drinks'],
    ['jus de pomme', 'drinks'],
    ['apple juice', 'drinks'],
    ['compote de pommes', 'pantry'],
    ['shampooing aux pommes', 'hygiene'],
    ['Bandelettes', 'pharmacy'],
    ['sucre de raisin', 'pharmacy'],
    ['toothpaste', 'hygiene'],
    ['ampoule', 'other'],
  ])('%s → %s', (text, aisle) => expect(aisleOf(text)).toBe(aisle));

  it('groups in shop order', () => {
    expect(groupByAisle([entry('savon'), entry('banane'), entry('clou')]).map((g) => g.aisle)).toEqual(['produce', 'hygiene', 'other']);
  });
});

describe('order', () => {
  it('keeps open entries in manual order and ticked ones latest first', () => {
    const { open, done } = splitEntries(
      [entry('b', { order: 2 }), entry('a', { order: 1 }), entry('x', { done: true, doneAt: 1 }), entry('y', { done: true, doneAt: 2 }), entry('z', { listId: 'other' })],
      'a',
    );
    expect(open.map((e) => e.id)).toEqual(['a', 'b']);
    expect(done.map((e) => e.id)).toEqual(['y', 'x']);
  });

  it('puts what is at home apart from what is to buy, and ticked wins', () => {
    const { open, home, done } = splitEntries(
      [entry('a', { order: 1, home: true }), entry('b', { order: 2 }), entry('c', { order: 0, home: false }), entry('d', { home: true, done: true, doneAt: 1 })],
      'a',
    );
    expect(open.map((e) => e.id)).toEqual(['c', 'b']);
    expect(home.map((e) => e.id)).toEqual(['a']);
    expect(done.map((e) => e.id)).toEqual(['d']);
  });

  it('moves one entry by changing only its own order', () => {
    const s = [entry('a', { order: 1 }), entry('b', { order: 2 }), entry('c', { order: 3 })];
    expect(moveOrder(s, 'c', -1)).toBe(1.5);
    expect(moveOrder(s, 'b', -1)).toBe(0);
    expect(moveOrder(s, 'b', 1)).toBe(4);
    expect(moveOrder(s, 'a', -1)).toBeUndefined();
    expect(nextOrder(s)).toBe(4);
  });
});

describe('suggestions', () => {
  it('remembers once, latest first', () => {
    expect(remember(['lait', 'Pain'], 'pain')).toEqual(['pain', 'lait']);
  });
  it('matches what is typed and skips what is already to get', () => {
    const history = ['Lait', 'Pain', 'Lentilles', 'Pain de mie'];
    expect(suggest(history, [entry('1', { text: 'pain' })], '')).toEqual(['Lait', 'Lentilles', 'Pain de mie']);
    expect(suggest(history, [], '2 l')).toEqual(['Lait', 'Lentilles']);
    expect(suggest(history, [], 'mie')).toEqual(['Pain de mie']);
  });
});

describe('stock link', () => {
  it('finds the entry still asking for an item', () => {
    const all = [entry('1', { itemId: 'i', done: true }), entry('2', { itemId: 'i', listId: 'b' })];
    expect(pendingFor(all, ['a'], 'i')).toBeUndefined();
    expect(pendingFor(all, ['a', 'b'], 'i')?.id).toBe('2');
  });
  it('restocks by count, one by one for weights', () => {
    expect(restockQty({ qty: 3 }, 'pcs')).toBe(3);
    expect(restockQty({ qty: 500, unit: 'g' }, 'pcs')).toBe(1);
    expect(restockQty({}, 'pcs')).toBe(1);
  });
});

describe('first lists of two devices', () => {
  const mine = list('seed-b', { createdAt: 5, updatedAt: 5 });
  const theirs = list('seed-a', { createdAt: 2, updatedAt: 2 });
  it('keeps the oldest of two untouched ones', () => {
    expect(redundantSeeds([mine, theirs], [])).toEqual(['seed-b']);
  });
  it('drops the untouched one when another is in use', () => {
    expect(redundantSeeds([mine, theirs], [entry('1', { listId: 'seed-b' })])).toEqual(['seed-a']);
    expect(redundantSeeds([mine, list('other')], [])).toEqual(['seed-b']);
  });
  it('leaves a single, renamed or to-do list alone', () => {
    expect(redundantSeeds([mine], [])).toEqual([]);
    expect(redundantSeeds([list('x', { updatedAt: 3 }), list('seed-c', { kind: 'todo' })], [])).toEqual([]);
  });
});

it('two devices ticking different entries keep both ticks', () => {
  const a = entry('1');
  const b = entry('2');
  const base = { [keyOf('listItem', '1')]: a, [keyOf('listItem', '2')]: b };
  const { known } = planPush(base, {}, 'now');
  // The other device ticked 2, this one ticked 1.
  const remote: Row = { store: 'listItem', id: '2', data: { ...b, done: true }, deleted: false, updated_at: 'now' };
  const local = { ...base, [keyOf('listItem', '1')]: { ...a, done: true } };
  const pulled = planPull(local, known, [remote]);
  expect(pulled.changes.map((c) => c.id)).toEqual(['2']);
  const after = { ...local, [keyOf('listItem', '2')]: pulled.changes[0].value };
  expect(planPush(after, pulled.known, 'now').rows.map((r) => r.id)).toEqual(['1']);
});

describe('already taken', () => {
  it('puts ticked (latest first) then at-home entries apart from what is to get', () => {
    const { toBuy, taken } = sections(
      [entry('a'), entry('h', { home: true }), entry('d1', { done: true, doneAt: 1 }), entry('d2', { done: true, doneAt: 2, home: true }), entry('x', { listId: 'b' })],
      'a',
    );
    expect(toBuy.map((e) => e.id)).toEqual(['a']);
    expect(taken.map((e) => e.id)).toEqual(['d2', 'd1', 'h']);
  });

  it('keeps what was taken instead, trimmed, and only while ticked', () => {
    const e = entry('lait', takenPatch(5, { kind: 'brand', text: ' Lactel ' }));
    expect(e).toMatchObject({ done: true, doneAt: 5, swap: { kind: 'brand', text: 'Lactel' } });
    expect(swapOf(e)?.text).toBe('Lactel');
    // An older app unticks without knowing about the swap.
    expect(swapOf({ ...e, done: false })).toBeUndefined();
    expect(takenPatch(5, { kind: 'qty', text: '  ' }).swap).toBeUndefined();
    expect({ ...e, ...PUT_BACK }).toMatchObject({ done: false, home: false, swap: undefined });
  });
});

describe('prices kept once a list is cleared', () => {
  const e = (text: string, price?: number, unit?: string, updatedAt = 1) => ({ id: text, listId: 'l', text, done: true, createdAt: 1, updatedAt, ...(price !== undefined ? { price } : {}), ...(unit ? { unit } : {}) });
  it('keeps the newest price, apart for a weight', () => {
    const kept = keepPrices({ [priceKey({ text: 'lait' })]: 90 }, [e('Laits', 130, undefined, 5), e('Lait', 120, undefined, 2), e('Lait', 300, 'L'), e('Pain')]);
    expect(kept[priceKey({ text: 'lait' })]).toBe(130);
    expect(kept[priceKey({ text: 'lait', unit: 'L' })]).toBe(300);
    expect(Object.keys(kept)).toHaveLength(2);
  });
  it('drops the oldest past 300', () => {
    const kept = keepPrices({ old: 1 }, Array.from({ length: 300 }, (_, i) => e(`a${i}b`, i, undefined, i)));
    expect(Object.keys(kept)).toHaveLength(300);
    expect(kept.old).toBeUndefined();
  });
});

describe('a task keeps its words', () => {
  it.each(['15 janvier : déclarer la CAF', '3 rue Pasteur : déposer les clés', 'Rendre à Sam 20 €'])('%s', (text) => {
    expect(readEntry('todo', text)).toEqual({ text });
  });
  it('and a shopping list still reads quantities', () => {
    expect(readEntry('groceries', '2 lait')).toEqual({ text: 'lait', qty: 2 });
  });
});

describe('grocery entries', () => {
  it.each([
    ['lait 6x1L', { text: 'lait', qty: 6, unit: '× 1 L' }],
    ['Eau 6x1,5L', { text: 'Eau', qty: 6, unit: '× 1,5 L' }],
    ['pois chiches 2 boîtes', { text: 'pois chiches', qty: 2, unit: 'boîtes' }],
    ['farine 2 paquets', { text: 'farine', qty: 2, unit: 'paquets' }],
    ['2 boîtes de thon', { text: 'thon', qty: 2, unit: 'boîtes' }],
    ['une douzaine d’œufs', { text: 'œufs', qty: 12 }],
  ])('%s', (typed, read) => expect(parseEntry(typed)).toEqual(read));
  it('splits a comma list, not a decimal', () => {
    expect(splitList('groceries', 'tomates, oignons, ail, coriandre')).toEqual(['tomates', 'oignons', 'ail', 'coriandre']);
    expect(splitList('groceries', 'lait 1,5 L')).toEqual(['lait 1,5 L']);
    expect(splitList('todo', 'appeler, puis écrire')).toEqual(['appeler, puis écrire']);
  });
  it('keeps a pharmacy line or a task whole at its commas, and parts them at ";" and new lines', () => {
    for (const line of ['Doliprane 1000 mg, comprimé', 'Lantus 100 U/ml, stylo']) expect(splitList('pharmacy', line)).toEqual([line]);
    expect(splitList('pharmacy', 'Doliprane; Lantus')).toEqual(['Doliprane', 'Lantus']);
    expect(splitList('todo', 'appeler Sam\nécrire à Ana')).toEqual(['appeler Sam', 'écrire à Ana']);
  });
  it('keeps the line whole when a part is only a number, an amount or a price', () => {
    for (const line of ['pain,2 €', 'pain, 2 €', 'café, 3€50', 'beurre demi-sel, 250 g', 'eau, 6x1L', 'thon, 2 boîtes', 'œufs, 12', 'lait, x2']) expect(splitList('groceries', line)).toEqual([line]);
    expect(splitList('groceries', 'pain 2 €, lait')).toEqual(['pain 2 €', 'lait']);
    for (const line of ['pain, 2 euros', 'pain, €2', 'jambon, 6 tranches']) expect(splitList('groceries', line)).toEqual([line]);
  });
  it('reads a line kept whole without the comma in the name', () => {
    for (const line of ['pain,2 €', 'pain, 2 €']) expect(readEntry('groceries', line)).toEqual({ text: 'pain', price: 200 });
    expect(readEntry('groceries', 'thon, 2 boîtes')).toEqual({ text: 'thon', qty: 2, unit: 'boîtes' });
    expect(readEntry('groceries', 'beurre demi-sel, 250 g')).toEqual({ text: 'beurre demi-sel', qty: 250, unit: 'g' });
    expect(readEntry('groceries', 'thon, 2 boîtes, 3 €')).toEqual({ text: 'thon', qty: 2, unit: 'boîtes', price: 300 });
    expect(readEntry('groceries', 'lait, x2')).toEqual({ text: 'lait', qty: 2 });
    expect(readEntry('groceries', 'lait 1,5 L')).toEqual({ text: 'lait', qty: 1.5, unit: 'L' });
    expect(readEntry('todo', 'payer, 20 €')).toEqual({ text: 'payer, 20 €' });
    expect(readEntry('groceries', 'farine T55, 1 kg')).toEqual({ text: 'farine T55', qty: 1, unit: 'kg' });
    expect(readEntry('groceries', 'vitamine B12, 2 boîtes')).toEqual({ text: 'vitamine B12', qty: 2, unit: 'boîtes' });
    expect(readEntry('groceries', 'Coca Zero 0, 6x1L')).toEqual({ text: 'Coca Zero 0', qty: 6, unit: '× 1 L' });
    expect(readEntry('groceries', 'farine T55, 2 €')).toEqual({ text: 'farine T55', price: 200 });
    expect(splitList('groceries', 'yaourt, 0 %')).toEqual(['yaourt, 0 %']);
  });
  it('leaves a comma that is not before the last amount, and every comma outside groceries', () => {
    for (const kind of ['groceries', 'pharmacy', 'custom'] as const) {
      for (const line of ['Doliprane, 1000 mg, comprimé', 'chambre, 2 lits']) expect(readEntry(kind, line)).toEqual({ text: line });
    }
    expect(readEntry('pharmacy', 'Doliprane, 1000 mg')).toEqual({ text: 'Doliprane', qty: 1000, unit: 'mg' });
    expect(readEntry('pharmacy', 'Doliprane, 3 €')).toEqual({ text: 'Doliprane', price: 300 });
  });
  it('knows world food and pets', () => {
    for (const [text, aisle] of [['Dattes', 'pantry'], ['feuilles de brick', 'fresh'], ['vermicelles', 'pantry'], ['croquettes chat', 'pets'], ['litière', 'pets']]) expect(aisleOf(text)).toBe(aisle);
  });
  it('a patch added as "Other" goes to the pharmacy', () => {
    expect(listKindFor('other', 'Patch')).toBe('pharmacy');
    expect(listKindFor('other', 'Lait')).toBe('groceries');
  });
});

describe('the same thing again', () => {
  const row = (id: string, text: string, more: object = {}) => ({ id, listId: 'l', text, done: false, createdAt: 1, updatedAt: 1, ...more }) as ListItem;
  it('is told apart in every script and by emoji', () => {
    const all = ['молоко', 'تمر', '豆腐', '🍌', 'が'].map((t) => row(t, t));
    for (const text of ['хлеб', 'حليب', '米', '🍎', 'か']) expect(sameEntry(all, 'l', { text })).toBeUndefined();
    for (const text of ['Молоко', 'تمر', '🍌']) expect(sameEntry(all, 'l', { text })?.id).toBe(text.toLowerCase());
  });
  it('is found in a category when typed at the top, the unfiled row first', () => {
    const filed = row('filed', 'Lait', { cat: 'Frais' });
    expect(sameEntry([filed], 'l', { text: 'lait' })?.id).toBe('filed');
    expect(sameEntry([filed, row('top', 'lait')], 'l', { text: 'lait' })?.id).toBe('top');
    expect(sameEntry([row('top', 'lait')], 'l', { text: 'lait' }, 'Frais')).toBeUndefined();
  });
  it('agrees a pack unit with its count', () => {
    expect(qtyLabel({ qty: 3, unit: 'boîte' }, String, (n, u) => unitWord(n, u, true))).toBe('3 boîtes');
    expect(qtyLabel({ qty: 6, unit: '× 1 L' }, String, (n, u) => unitWord(n, u, true))).toBe('6 × 1 L');
  });
});

describe('who took it', () => {
  it('is kept with the tick and dropped when it is put back', () => {
    expect(takenPatch(5, undefined, 'u-1')).toEqual({ done: true, doneAt: 5, doneBy: 'u-1', swap: undefined });
    const back = { ...entry('a', takenPatch(5, undefined, 'u-1')), ...PUT_BACK };
    expect(JSON.parse(JSON.stringify(back)).doneBy).toBeUndefined();
  });
});

describe('reusing a list', () => {
  it('puts back only what is ticked, never a finished session or another list', () => {
    const all = [entry('a', { done: true }), entry('b', { home: true }), entry('c'), entry('d', { done: true, listId: 'x' }), entry('e', { done: true, session: { startedAt: 1, sec: 1, sets: [] } as never })];
    expect(ticked(all, 'a').map((e) => e.id)).toEqual(['a']);
  });

  it('offers everything the list had and lacks now, what was cleared last time ticked', () => {
    const history = ['Pain', 'Lait', 'Œufs', 'Beurre'];
    expect(usualItems(history, [{ text: 'lait' }], ['Pain', 'oeufs'])).toEqual([
      { text: 'Pain', checked: true },
      { text: 'Œufs', checked: true },
      { text: 'Beurre', checked: false },
    ]);
  });
});
