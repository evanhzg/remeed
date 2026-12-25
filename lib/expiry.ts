// Expiry dates as people read them on a box: a month, or a day. Pure, unit-tested.
// A date is kept as 'YYYY-MM-DD'; as a moment, it lasts until the end of that day.

import { parseDay } from './itemTypes';

const pad = (n: number) => String(n).padStart(2, '0');
/** A box this old is not in a cupboard: '12/03' is a day and month without its year. */
const PAST_YEARS = 3;
const lastDay = (year: number, month: number) => new Date(year, month, 0).getDate();

/**
 * '03/2027', '3/27', '0327', '032027' → the month's last day; '31/03/2027', '31032027' and
 * '2027-03-31' → that day; '2027-03' → the month's last day. Null when it can't be read.
 */
export function readExpiry(text: string, now: number = Date.now()): string | null {
  const day = readDay(text);
  return day && !isOld(day, now) ? day : null;
}

const isOld = (day: string, now: number) => Number(day.slice(0, 4)) < new Date(now).getFullYear() - PAST_YEARS;

/** Read as a date, but of a year long past: the field says why it is refused. */
export function longPast(text: string, now: number = Date.now()): boolean {
  const day = readDay(text);
  return !!day && isOld(day, now);
}

function readDay(text: string): string | null {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(s);
  const day = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  const month = /^(\d{1,2})[/. -](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{4}|\d{2})$/.exec(s);
  const parts = iso ? [iso[1], iso[2], iso[3]] : day ? [day[3], day[2], day[1]] : month ? [month[2], month[1], undefined] : null;
  if (!parts) return null;
  const year = parts[0]!.length === 2 ? 2000 + Number(parts[0]) : Number(parts[0]);
  const m = Number(parts[1]);
  if (year < 2000 || year > 2099 || m < 1 || m > 12) return null;
  const d = parts[2] === undefined ? lastDay(year, m) : Number(parts[2]);
  return d >= 1 && d <= lastDay(year, m) ? `${year}-${pad(m)}-${pad(d)}` : null;
}

/** A stored day back in the field: 'MM/YYYY' for a month's last day, else 'DD/MM/YYYY'. Other text stays. */
export function showExpiry(value: string): string {
  if (parseDay(value) === null) return value;
  const [y, m, d] = value.split('-').map(Number);
  return d === lastDay(y, m) ? `${pad(m)}/${y}` : `${pad(d)}/${pad(m)}/${y}`;
}

/** The moment an expiry day ends, as a scanned box code gives it (lib/barcodes.ts); undefined without a day. */
export function expiryAt(day: string | undefined): number | undefined {
  const start = parseDay(day);
  if (start === null) return undefined;
  return new Date(start).setHours(23, 59, 0, 0);
}
