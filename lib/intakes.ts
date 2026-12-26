// Intake reminders follow the medicine: when its dose or its times are saved, the reminders made
// from them change with it (lib/itemTypes.ts intakeReminders makes them). Pure and unit-tested.

import { type Details, intakeReminders } from './itemTypes';
import { intakeUses } from './consume';
import type { Reminder } from './reminders';

export type Medicine = { name: string; unit: string; details: Details };
export type Reconciled = { remove: string[]; update: { id: string; patch: Partial<Reminder> }[]; add: Omit<Reminder, 'id'>[] };

const timeOf = (r: Reminder, itemId: string) => r.preset!.slice(`med:${itemId}:`.length);

/**
 * What to change on an item's intake reminders, from what was saved before to what is saved now.
 * A moved time keeps its reminder (with its follow-ups and who is told); a title written by hand
 * stays. Nothing when the item has no intake reminders: they are never made unasked.
 */
export function reconcileIntakes(
  item: { id: string; createdAt?: number },
  before: Medicine,
  after: Medicine,
  reminders: Reminder[],
  now: number,
  fmt: (n: number) => string = String,
  word?: (n: number, unit: string) => string,
): Reconciled {
  const out: Reconciled = { remove: [], update: [], add: [] };
  const mine = reminders.filter((r) => r.preset?.startsWith(`med:${item.id}:`)).sort((a, b) => timeOf(a, item.id).localeCompare(timeOf(b, item.id)));
  if (!mine.length) return out;
  const wanted = new Map(
    intakeReminders({ id: item.id, name: after.name, unit: after.unit }, after.details, [], now, item.createdAt ?? now, fmt, word).map((r) => [r.time!, r]),
  );
  const kept = new Map<string, Reminder>();
  const orphans: Reminder[] = [];
  for (const r of mine) {
    const time = timeOf(r, item.id);
    if (wanted.has(time) && !kept.has(time)) kept.set(time, r);
    else orphans.push(r);
  }
  const had = new Set(before.details.times ?? []);
  // The times with no reminder yet, the newly written ones first: an orphan moves to one of them.
  const free = [...wanted.keys()].filter((t) => !kept.has(t)).sort((a, b) => Number(had.has(a)) - Number(had.has(b)) || a.localeCompare(b));

  // Only what was changed on the medicine is applied: what was set on a reminder itself stays.
  const uses = intakeUses(after.details, after.unit).uses;
  const usesChanged = uses !== intakeUses(before.details, before.unit).uses;
  const cycle = (d: Details) => Math.max(1, Math.round(d.everyDays ?? 1));
  const everyDays = cycle(after.details);
  const cycleChanged = everyDays !== cycle(before.details);
  // A start typed or moved (`before`: the one that was shown): the reminders move to it.
  const startChanged = everyDays > 1 && !!after.details.startDay && after.details.startDay !== before.details.startDay;
  const auto = (title: string) => [before.name, after.name].some((n) => title === n || title.startsWith(`${n} · `));
  const follow = (r: Reminder, time: string, moved: boolean) => {
    const w = wanted.get(time)!;
    const patch: Partial<Reminder> = {};
    // A new time only: it keeps its days, and what is unanswered stays listed (`since` as it was).
    if (moved) Object.assign(patch, { preset: w.preset, time, since: r.since });
    if (cycleChanged || startChanged) {
      Object.assign(patch, { everyDays, nextDue: w.nextDue });
      delete patch.since;
    }
    if (auto(r.title) && r.title !== w.title) patch.title = w.title;
    if (r.uses === undefined || r.itemId !== item.id || (r.uses !== uses && (usesChanged || patch.title))) Object.assign(patch, { itemId: item.id, uses });
    if (Object.keys(patch).length) out.update.push({ id: r.id, patch });
  };

  for (const [time, r] of kept) follow(r, time, false);
  for (const r of orphans) {
    const time = free.shift();
    if (time) follow(r, time, true);
    else out.remove.push(r.id);
  }
  // Only a time just written gets a new reminder: one deleted by hand stays deleted.
  out.add = free.filter((t) => !had.has(t)).map((t) => wanted.get(t)!);
  return out;
}

export const reconciles = (c: Reconciled) => c.remove.length + c.update.length + c.add.length > 0;
