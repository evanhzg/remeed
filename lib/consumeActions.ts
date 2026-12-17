// The stores side of lib/consume.ts: marking a reminder done (and not done again),
// from Today, Plan, the item screen. One place, so the stock and the reminder always agree.

import { consumes, doneOn, type Reminder } from './reminders';
import { useReminders } from './remindersStore';
import { occurrenceKey, occurrenceOf } from './consume';
import { useStore, type Move } from './store';

export type Completed = {
  /** The stock move made now; null when it was already counted or the reminder takes nothing. */
  move: Move | null;
  /** Puts the reminder and the stock back as they were. */
  undo: () => void;
};

const keys = (patch: Partial<Reminder>) => Object.keys(patch) as (keyof Reminder)[];

/** Marks a reminder done: its own state, and its stock move (once per occurrence). */
export function completeReminder(r: Reminder, now = Date.now()): Completed {
  const patch = doneOn(r, now);
  const before: Partial<Reminder> = {};
  for (const k of keys(patch)) (before as Record<string, unknown>)[k] = r[k];
  const at = consumes(r) ? occurrenceOf(r, now) : null;
  const occurrence = at === null ? undefined : occurrenceKey(at);
  const move = occurrence && r.itemId && r.uses ? useStore.getState().consume({ itemId: r.itemId, uses: r.uses, reminderId: r.id, occurrence, at: now }) : null;
  useReminders.getState().update(r.id, patch);
  return {
    move,
    undo: () => {
      if (move) useStore.getState().unconsume({ id: move.id });
      useReminders.getState().update(r.id, before);
    },
  };
}

/** "Pas encore pris": a routine done (or skipped) today goes back to due, and its stock move is deleted. */
export function uncompleteReminder(r: Reminder, now = Date.now()): boolean {
  const at = consumes(r) ? occurrenceOf(r, now) : null;
  if (at !== null) useStore.getState().unconsume({ reminderId: r.id, occurrence: occurrenceKey(at) });
  useReminders.getState().update(r.id, { lastDone: undefined, later: undefined });
  return true;
}
