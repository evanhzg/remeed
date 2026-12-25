// What "Fait" and "Plus tard" in a notification write: exactly what the same taps write in the
// app (Reminders.tsx markDone → consumeActions.ts, app/due.tsx), as records the account's
// devices then pull. Pure and unit-tested; supabase/functions/reminder-action runs it on the
// synced records once the token is checked (actionToken.ts).
// Like pushPlan.ts, it must run where the process time zone is UTC: times are moved to the
// phone's wall clock first, where the shared reminder logic reads its hours.

import type { ActionClaims } from './actionToken';
import { alreadyCounted, occurrenceKey, planDone, planUse } from './consume';
import { dayKey, type Entry } from './diabetes';
import { ringLater, waiting } from './insist';
import type { Item } from './predict';
import { offsetMs } from './pushPlan';
import { CHECK_IN, consumes, type Reminder, shiftReminder } from './reminders';
import type { Move } from './store';

/** "Plus tard" from a notification: rings again in 30 min (the middle of the app's 10, 30, 60). */
export const NOTIFICATION_LATER_MIN = 30;

export type Action = 'done' | 'later';
export const isAction = (v: unknown): v is Action => v === 'done' || v === 'later';

/** Done in place, like the app's "Fait": not the long-acting insulin or a glucose check (done by logging), nor the check-in. */
export const doneInPlace = (r: Pick<Reminder, 'kind' | 'preset'>) => r.kind !== 'basal' && r.kind !== 'check' && r.preset !== CHECK_IN;

export type Write = { store: 'reminder' | 'move' | 'item'; id: string; data: unknown };
export type ActionResult =
  | { status: 'ok'; writes: Write[]; /** An app page the reminder opens once done (the pharmacy trip). */ open?: string }
  /** Already answered, or another ring: nothing to do. */
  | { status: 'already' }
  /** The reminder was deleted or turned off. */
  | { status: 'gone' }
  /** Not something a notification can do (logging a dose). */
  | { status: 'refused' };

export type ActionInput = {
  action: Action;
  claims: Pick<ActionClaims, 'r' | 'd' | 'o' | 't'>;
  now: number;
  /** The device's time zone (push_subscriptions.tz). */
  tz: string;
  /** As synced: real times. */
  reminder: Reminder | null;
  items: Item[];
  /** The stock moves of this reminder, at least those of this ring. */
  moves: Move[];
  /** Recent long-acting doses and glucose readings: a ring they answer is no longer waiting. */
  entries?: Entry[];
  /** The id of the stock move, if one is made. */
  moveId: string;
};

const isAppPath = (s: string | undefined): s is string => !!s && s.startsWith('/') && !s.startsWith('//') && !s.includes('\\');

export function planAction(i: ActionInput): ActionResult {
  const r = i.reminder;
  if (!r || r.enabled === false || r.id !== i.claims.r) return { status: 'gone' };
  if (i.action === 'done' && !doneInPlace(r)) return { status: 'refused' };

  const shift = (t: number) => t + offsetMs(i.tz, t);
  const shiftIso = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(shift(Date.parse(iso))).toISOString() : iso);
  const wall = shiftReminder(r, shiftIso);
  const now = shift(i.now);
  const entries = (i.entries ?? []).map((e) => ({ ...e, at: shiftIso(e.at)! }));

  // Still the very ring the token was made for, still waiting for an answer.
  const o = waiting(wall, now, entries);
  if (!o || o.day !== i.claims.d || occurrenceKey(o.at) !== i.claims.o) return { status: 'already' };

  if (i.action === 'later') return { status: 'ok', writes: [{ store: 'reminder', id: r.id, data: { ...r, ...ringLater(o, NOTIFICATION_LATER_MIN, i.now) } }] };

  // Past midnight it answers yesterday's ring, as app/due.tsx does: done at the ring's time.
  const late = o.day !== dayKey(new Date(now));
  const when = late ? i.claims.t : i.now;
  // The app's own patch (lastDone, the habit's log); the occurrence is the ring's, read on the phone's clock.
  const { patch } = planDone(r, when, i.now, { day: o.day, off: -offsetMs(i.tz, when) / 60_000 });
  const writes: Write[] = [{ store: 'reminder', id: r.id, data: { ...r, ...patch } }];
  // Counted since the ring: the count already has it.
  if (consumes(r) && !alreadyCounted(i.items, i.moves, r.itemId!, when)) {
    const plan = planUse(i.items, i.moves, { id: i.moveId, itemId: r.itemId!, uses: r.uses!, reminderId: r.id, occurrence: i.claims.o, at: when });
    const item = plan?.items.find((x) => x.id === r.itemId);
    if (plan && item) writes.push({ store: 'move', id: plan.move.id, data: plan.move }, { store: 'item', id: item.id, data: item });
  }
  return { status: 'ok', writes, ...(r.kind === 'custom' && isAppPath(r.link) ? { open: r.link } : {}) };
}
