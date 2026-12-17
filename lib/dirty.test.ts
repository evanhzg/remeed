import { describe, expect, it } from 'vitest';
import { isDirty } from './dirty';

describe('isDirty', () => {
  it('is clean for equal values', () => {
    expect(isDirty({ a: 'x', b: ['1', '2'] }, { a: 'x', b: ['1', '2'] })).toBe(false);
  });
  it('ignores surrounding spaces', () => {
    expect(isDirty({ name: 'Insuline' }, { name: '  Insuline ' })).toBe(false);
    expect(isDirty({ name: 'Insuline' }, { name: 'Insulin' })).toBe(true);
  });
  it('treats numbers and their text as the same', () => {
    expect(isDirty({ qty: 5 }, { qty: '5' })).toBe(false);
    expect(isDirty({ qty: '5' }, { qty: '5,0' })).toBe(false);
    expect(isDirty({ qty: 2.5 }, { qty: '2,5' })).toBe(false);
    expect(isDirty({ qty: 5 }, { qty: '6' })).toBe(true);
  });
  it('keeps dates and times as text', () => {
    expect(isDirty({ day: '2026-12-31' }, { day: '2026-12-30' })).toBe(true);
    expect(isDirty({ at: '08:00' }, { at: '08:00' })).toBe(false);
  });
  it('equates empty, missing and null', () => {
    expect(isDirty({ a: '' }, {})).toBe(false);
    expect(isDirty({ a: undefined }, { a: null })).toBe(false);
    expect(isDirty({ a: '   ' }, { a: '' })).toBe(false);
    expect(isDirty({ a: '' }, { a: 'x' })).toBe(true);
  });
  it('compares arrays in order and by length', () => {
    expect(isDirty(['08:00'], ['08:00', '20:00'])).toBe(true);
    expect(isDirty(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(isDirty([], [])).toBe(false);
  });
  it('compares nested objects regardless of key order', () => {
    expect(isDirty({ a: { x: 1, y: '2' }, b: [] }, { b: [], a: { y: 2, x: '1' } })).toBe(false);
    expect(isDirty({ a: { x: 1 } }, { a: { x: 1, y: 'z' } })).toBe(true);
  });
  it('does not mistake a day for a number', () => {
    expect(isDirty({ d: '2026' }, { d: '2026-01-01' })).toBe(true);
  });
});
