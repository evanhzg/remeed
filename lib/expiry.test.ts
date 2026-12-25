import { describe, expect, it } from 'vitest';
import { expiryAt, longPast, readExpiry, showExpiry } from './expiry';

describe('a typed expiry date', () => {
  it('reads a month as its last day', () => {
    for (const s of ['03/2027', '3/27', '0327', '032027', '03.2027', '2027-03']) expect(readExpiry(s)).toBe('2027-03-31');
    expect(readExpiry('02/2028')).toBe('2028-02-29');
  });

  it('reads a full day', () => {
    for (const s of ['15/03/2027', '15032027', '15-3-27', '2027-03-15']) expect(readExpiry(s)).toBe('2027-03-15');
  });

  it('refuses what is not a date', () => {
    for (const s of ['', '13/2027', '31/02/2027', '2027', 'mars 2027', '03/20277']) expect(readExpiry(s)).toBeNull();
  });

  it('writes it back the way it was meant', () => {
    expect(showExpiry('2027-03-31')).toBe('03/2027');
    expect(showExpiry('2027-03-15')).toBe('15/03/2027');
    expect(showExpiry('13/20')).toBe('13/20');
  });

  it('refuses a year long past: a day and month typed without theirs', () => {
    const now = new Date(2026, 11, 25).getTime();
    expect(readExpiry('12/03', now)).toBeNull();
    expect(longPast('12/03', now)).toBe(true);
    // A box that ran out not long ago is still one.
    expect(readExpiry('12/23', now)).toBe('2023-12-31');
    expect(longPast('13/2027', now)).toBe(false);
  });

  it('lasts until the end of the day', () => {
    expect(new Date(expiryAt('2027-03-31')!).getHours()).toBe(23);
    expect(expiryAt('nope')).toBeUndefined();
  });
});
