// One prescription, one end date: the medicines a record covers take theirs from it
// (details.recordEnd), so the item, Stock, Today and the pushes all say what the record says.
// What was typed on the item (rxEnd, prescriber) is left as it is, and counts again without a record.

import { typeOf } from './itemTypes';
import type { Item } from './predict';
import { endsOn, type Rx } from './prescriptions';

/** What to write on the stock's items: a covered medicine's record end (the latest of them), and none elsewhere. */
export function rxLinks(items: Item[], list: Rx[], today: string): { id: string; details: NonNullable<Item['details']> }[] {
  return items.flatMap((item) => {
    const d = item.details ?? {};
    const ends = typeOf(item) === 'medication' ? list.filter((r) => r.items.includes(item.id)).map((r) => endsOn(r, today)) : [];
    const end = ends.sort().pop();
    return d.recordEnd === end ? [] : [{ id: item.id, details: { ...d, recordEnd: end } }];
  });
}
