// Undo for a change to someone else's stock: the server counted it, so the server says
// what there is to give back, not the quantity that was on screen.

import { tName } from './i18n';
import type { Item } from './predict';
import { undoable } from './undo';
import { tun } from './undoText';

type Offer = {
  group: string;
  delta: number;
  /** The item as the server has it after the change. */
  after: Item;
  /** What the server noted it could not give (the move's `short`). */
  shortOf: () => Promise<number>;
  giveBack: (amount: number) => void;
};

export async function offerBack({ group, delta, after, shortOf, giveBack }: Offer) {
  let taken = delta;
  // Something is left: it gave all that was asked. At zero it may have given less, or nothing.
  if (delta < 0 && after.qty <= 0) {
    const short = await shortOf().catch(() => null);
    if (short === null) return;
    taken = Math.round((delta + short) * 1000) / 1000;
  }
  if (taken) undoable((total) => tun.stock(tName(after.name), total, after.unit), () => giveBack(-taken), { group, amount: taken });
}
