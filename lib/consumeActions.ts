// The stores side of lib/consume.ts: marking a reminder done (and not done again),
// from Today, Plan, the item screen. One place, so the stock and the reminder always agree.

import { backed, consumes, isOnce, isRoutine, type Reminder, startOfDay } from './reminders';
import { dayKey } from './diabetes';
import { unlogSince } from './reminderLearn';
import { useReminders } from './remindersStore';
import { alreadyCounted, findUseOnDay, occurrenceKey, occurrenceOf, planDone } from './consume';
import { useStore, type Move } from './store';

export type Completed = {
  /** The stock move made now; null when it was already counted or the reminder takes nothing. */
  move: Move | null;
  /** Puts the reminder and the stock back as they were. */
  undo: () => void;
};

const keys = (patch: Partial<Reminder>) => Object.keys(patch) as (keyof Reminder)[];

/** Marks a reminder done: its own state, and its stock move (once per occurrence). `at`: the ring it answers, when that isn't today's. */
export function completeReminder(r: Reminder, at = Date.now()): Completed {
  const { patch, use } = planDone(r, at, Date.now());
  const before: Partial<Reminder> = {};
  for (const k of keys(patch)) (before as Record<string, unknown>)[k] = r[k];
  // Caught up after a recount: the count already has it.
  const move = use && !alreadyCounted(useStore.getState().items, useStore.getState().moves, use.itemId, use.at) ? useStore.getState().consume(use) : null;
  useReminders.getState().update(r.id, patch);
  return {
    move,
    undo: () => {
      if (move) useStore.getState().unconsume({ id: move.id });
      useReminders.getState().update(r.id, before);
    },
  };
}

/** "Pas encore pris": something done (or skipped) goes back to due, and its stock move is deleted. */
export function uncompleteReminder(r: Reminder, now = Date.now()): boolean {
  const at = consumes(r) ? occurrenceOf(r, now) : null;
  // By day: the time may have been changed since it was ticked.
  const used = at === null ? undefined : findUseOnDay(useStore.getState().moves, r.id, dayKey(new Date(at)));
  if (used) useStore.getState().unconsume({ id: used.id });
  const { update } = useReminders.getState();
  // A one-off was switched off when done: on again.
  if (!isRoutine(r) && !isOnce(r)) {
    update(r.id, { lastDone: undefined, enabled: true });
    return true;
  }
  // Only today's answer is taken back: an earlier day's, caught up today, stays.
  const day = dayKey(new Date(now));
  const answers = isRoutine(r) ? r.answers?.filter((a) => a.day !== day && backed(r, a)) : undefined;
  const lastDone = answers?.map((a) => a.at).sort().pop();
  update(r.id, { lastDone, answers: answers?.length ? answers : undefined, later: undefined, doneLog: unlogSince(r.doneLog, startOfDay(now)) });
  return true;
}
