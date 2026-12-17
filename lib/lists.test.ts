import { describe, expect, it } from 'vitest';
import {
  aisleOf, groupByAisle, type List, type ListItem, moveOrder, nextOrder, parseEntry, pendingFor, PUT_BACK, redundantSeeds, remember, restockQty, sections, splitEntries, suggest, swapOf, takenPatch,
} from './lists';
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
