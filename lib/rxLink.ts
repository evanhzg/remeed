// One prescription, one end date: the medicines a record covers take theirs from it
// (details.rxEnd), so the item, Stock, Today and the pushes all say what the record says.

import { typeOf } from './itemTypes';
import type { Item } from './predict';
import { endsOn, type Rx } from './prescriptions';

/**
 * What to write on the stock's medicines. Covered by a record: its end (the latest of them) and who
 * wrote it. No longer covered (`before` had it): the end goes. Never covered: left as typed.
 */
export function rxLinks(items: Item[], list: Rx[], today: string, before: Rx[] = []): { id: string; details: NonNullable<Item['details']> }[] {
  return items.flatMap((item): { id: string; details: NonNullable<Item['details']> }[] => {
    if (typeOf(item) !== 'medication') return [];
    const d = item.details ?? {};
    const mine = list.filter((r) => r.items.includes(item.id)).map((rx) => ({ rx, end: endsOn(rx, today) })).sort((a, b) => b.end.localeCompare(a.end))[0];
    if (!mine) return before.some((r) => r.items.includes(item.id)) && d.rxEnd ? [{ id: item.id, details: { ...d, rxEnd: undefined } }] : [];
    const prescriber = mine.rx.by ?? d.prescriber;
    return d.rxEnd === mine.end && d.prescriber === prescriber ? [] : [{ id: item.id, details: { ...d, rxEnd: mine.end, prescriber } }];
  });
}
