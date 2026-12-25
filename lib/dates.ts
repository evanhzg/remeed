// A date as lists write it: always with its month, and with its year when that isn't this one.

import { dateLocale } from './i18n';

export function listDate(at: number, now: number = Date.now(), long = false): string {
  const d = new Date(at);
  return d.toLocaleDateString(dateLocale, {
    weekday: long ? 'long' : 'short',
    day: 'numeric',
    month: long ? 'long' : 'short',
    ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' as const }),
  });
}
