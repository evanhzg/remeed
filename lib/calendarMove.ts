// Moving a calendar event to another day: what changes, and how to undo it.
// Pure; the calendar applies it to the stores.

import type { CalEvent } from './calendar';
import type { Goal, Step } from './goals';
import type { Reminder } from './reminders';

export type Move =
  | { store: 'reminder'; id: string; patch: Partial<Reminder>; undo: Partial<Reminder> }
  | { store: 'step'; id: string; patch: Pick<Step, 'due'>; undo: Pick<Step, 'due'> }
  | { store: 'goal'; id: string; patch: Pick<Goal, 'target'> | Pick<Goal, 'chapters'>; undo: Pick<Goal, 'target'> | Pick<Goal, 'chapters'> };

type Data = { reminders: Reminder[]; steps: Step[]; goals: Goal[] };

/** The same hour on another day, in local time. */
export function sameTimeOn(at: string, day: string): string {
  const d = new Date(at);
  const [y, m, dd] = day.split('-').map(Number);
  d.setFullYear(y, m - 1, dd);
  return d.toISOString();
}

/**
 * What moving this event to `day` changes, or undefined when it cannot move:
 * routines, stock changes and run-outs follow their own rhythm, a proposed next
 * appointment is not booked yet, and of a repeating reminder only the next one moves.
 */
export function moveOf(e: CalEvent, day: string, data: Data): Move | undefined {
  if (e.daily || e.proposed) return undefined;
  const [kind] = e.key.split(':');
  if (e.reminderId && (kind === 'o' || kind === 'a' || kind === 'd')) {
    const r = data.reminders.find((x) => x.id === e.reminderId);
    if (!r) return undefined;
    const undo: Partial<Reminder> = { at: r.at, nextDue: r.nextDue, enabled: r.enabled, later: r.later, ...(r.everyMonths ? { monthDay: r.monthDay } : {}) };
    // A monthly one keeps the day it is moved to.
    const kept: Partial<Reminder> = r.everyMonths ? { monthDay: Number(day.slice(8)) } : {};
    if (kind === 'd') {
      if (r.nextDue !== e.day) return undefined;
      return { store: 'reminder', id: r.id, patch: { nextDue: day, enabled: true, later: undefined, ...kept }, undo };
    }
    if (!r.at) return undefined;
    return { store: 'reminder', id: r.id, patch: { at: sameTimeOn(r.at, day), nextDue: day, enabled: true, later: undefined, ...kept }, undo };
  }
  if (kind === 's') {
    const s = data.steps.find((x) => `s:${x.id}` === e.key);
    return s ? { store: 'step', id: s.id, patch: { due: day }, undo: { due: s.due } } : undefined;
  }
  const g = e.goalId ? data.goals.find((x) => x.id === e.goalId) : undefined;
  if (!g) return undefined;
  if (kind === 'g') return { store: 'goal', id: g.id, patch: { target: day }, undo: { target: g.target } };
  if (kind === 'h' && g.chapters?.some((c) => c.name === e.title)) {
    return { store: 'goal', id: g.id, patch: { chapters: g.chapters.map((c) => (c.name === e.title ? { ...c, due: day } : c)) }, undo: { chapters: g.chapters } };
  }
  return undefined;
}

/** Can this event be dragged at all (to any other day)? */
export const canMove = (e: CalEvent, data: Data) => !!moveOf(e, e.day === '2000-01-01' ? '2000-01-02' : '2000-01-01', data);
