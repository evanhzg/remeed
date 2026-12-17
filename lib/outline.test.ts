import { describe, expect, it } from 'vitest';
import { copyName, dropItem, dropSection, nudgeItem, nudgeSection, numberOf, placesOf, rowsOf, sectionsOf } from './outline';

const A = [{ key: 'A', ids: ['1', '2'] }, { key: 'B', ids: [] }, { key: 'C', ids: ['3'] }, { key: '', ids: ['4'] }];
const flat = [{ key: '', ids: ['1', '2', '3'] }];
const show = (s?: { key: string; ids: string[] }[]) => s?.map((x) => `${x.key}:${x.ids.join('')}`).join(' ');

describe('outline', () => {
  it('splits elements by chapter, keeps empty chapters, and unknown chapters count as none', () => {
    const items = [{ id: '1', chapter: 'A' }, { id: '2' }, { id: '3', chapter: 'gone' }, { id: '4', chapter: 'A' }];
    expect(show(sectionsOf(items, ['B', 'A']))).toBe('B: A:14 :23');
    expect(show(sectionsOf(items.slice(0, 1), ['A']))).toBe('A:1');
    expect(show(sectionsOf([], []))).toBe(':');
  });

  it('has a row per heading only when there are chapters', () => {
    expect(rowsOf(A).length).toBe(8);
    expect(rowsOf(flat).length).toBe(3);
  });

  it('drops an element anywhere, never above the first heading', () => {
    // rows without '2': A 1 B C 3 '' 4
    expect(show(dropItem(A, '2', 0))).toBe('A:21 B: C:3 :4');
    expect(show(dropItem(A, '2', 1))).toBe('A:21 B: C:3 :4');
    expect(show(dropItem(A, '2', 2))).toBe('A:12 B: C:3 :4');
    expect(show(dropItem(A, '2', 3))).toBe('A:1 B:2 C:3 :4');
    expect(show(dropItem(A, '2', 4))).toBe('A:1 B: C:23 :4');
    expect(show(dropItem(A, '2', 99))).toBe('A:1 B: C:3 :42');
    expect(show(dropItem(flat, '1', 2))).toBe(':231');
    expect(show(dropItem(flat, '3', 0))).toBe(':312');
  });

  it('putting an element back on its own row changes nothing', () => {
    rowsOf(A).forEach((r, i) => r.type === 'item' && expect(dropItem(A, r.id, i)).toEqual(A));
  });

  it('moves a chapter with its elements; the loose ones stay last', () => {
    expect(show(dropSection(A, 'C', 0))).toBe('C:3 A:12 B: :4');
    expect(show(dropSection(A, 'A', 1))).toBe('B: A:12 C:3 :4');
    expect(show(dropSection(A, 'A', 50))).toBe('B: C:3 A:12 :4');
    expect(show(dropSection(A, '', 0))).toBe(show(A));
    expect(dropSection(A, 'C', 4)).toEqual(A);
  });

  it('arrows step through the headings', () => {
    expect(show(nudgeItem(A, '2', -1))).toBe('A:21 B: C:3 :4');
    expect(show(nudgeItem(A, '2', 1))).toBe('A:1 B:2 C:3 :4');
    expect(show(nudgeItem(A, '3', -1))).toBe('A:12 B:3 C: :4');
    expect(nudgeItem(A, '1', -1)).toBeUndefined();
    expect(nudgeItem(A, '4', 1)).toBeUndefined();
    expect(show(nudgeSection(A, 'B', -1))).toBe('B: A:12 C:3 :4');
    expect(nudgeSection(A, 'C', 1)).toBeUndefined();
    expect(nudgeSection(A, '', -1)).toBeUndefined();
  });

  it('numbers and places', () => {
    expect([...placesOf(A)]).toEqual([['1', { order: 1, chapter: 'A' }], ['2', { order: 2, chapter: 'A' }], ['3', { order: 3, chapter: 'C' }], ['4', { order: 4, chapter: undefined }]]);
    expect(numberOf(1, 0)).toBe('2.1');
    expect(numberOf(undefined, 2)).toBe('3');
  });

  it('names a copy', () => {
    expect(copyName('Semaine 1', ['Semaine 1'])).toBe('Semaine 2');
    expect(copyName('Semaine 1', ['Semaine 1', 'Semaine 2'])).toBe('Semaine 3');
    expect(copyName('Matériel', ['Matériel'])).toBe('Matériel 2');
    expect(copyName('2026', [])).toBe('2027');
    expect(copyName('x'.repeat(40), [])).toHaveLength(40);
  });
});
