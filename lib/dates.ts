// A date as lists write it: always with its month, and with its year when that isn't this one.

import { dateLocale, HM } from './i18n';

export function listDate(at: number, now: number = Date.now(), long = false): string {
  const d = new Date(at);
  return d.toLocaleDateString(dateLocale, {
    weekday: long ? 'long' : 'short',
    day: 'numeric',
    month: long ? 'long' : 'short',
    ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' as const }),
  });
}

/** Today or not. */
export const sameDay = (at: number, now: number = Date.now()) => new Date(at).toDateString() === new Date(now).toDateString();

/** When something was done on a list: its time today ("18:02"), else its date as lists write it. */
export const doneWhen = (at: number, now: number = Date.now()): string => (sameDay(at, now) ? new Date(at).toLocaleTimeString(dateLocale, HM) : listDate(at, now));
