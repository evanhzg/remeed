import { describe, expect, it } from 'vitest';
import { anyInvalid, readAmount, RULES } from './input';

describe('a typed amount is kept or refused, never rewritten (R023)', () => {
  it('keeps decimals, with a comma or a point', () => {
    expect(readAmount('2,5')).toEqual({ value: 2.5 });
    expect(readAmount(' 2.5 ')).toEqual({ value: 2.5 });
    expect(readAmount('0')).toEqual({ value: 0 });
  });
  it('is empty when nothing is typed', () => {
    expect(readAmount('  ')).toEqual({});
    expect(readAmount('', { required: true })).toEqual({ error: 'required' });
  });
  it.each(['-5', 'abc', '1e999', '2,5,1', '1 000', '.'])('refuses %s', (text) => expect(readAmount(text)).toEqual({ error: 'number' }));
  it('has an upper bound', () => expect(readAmount('999999999999999999999')).toEqual({ error: 'max' }));
  it('refuses 3.5 days rather than rounding it (R025)', () => expect(readAmount('3,5', RULES.days)).toEqual({ error: 'whole' }));
  it('refuses zero where it means nothing', () => expect(readAmount('0', RULES.dose)).toEqual({ error: 'zero' }));
  it('spots one bad field among several', () => {
    expect(anyInvalid(['1', RULES.stock], ['', RULES.days])).toBe(false);
    expect(anyInvalid(['1', RULES.stock], ['x', RULES.days])).toBe(true);
  });
  it('does not read a thousands comma as a decimal point outside French', () => {
    expect(readAmount('1,000', {}, false)).toEqual({ error: 'number' });
    expect(readAmount('12,500', {}, false)).toEqual({ error: 'number' });
    expect(readAmount('2,5', {}, false)).toEqual({ value: 2.5 });
    expect(readAmount('0,125', {}, false)).toEqual({ value: 0.125 });
    expect(readAmount('1,000', {}, true)).toEqual({ value: 1 });
  });
});
