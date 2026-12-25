// Getting ready for an appointment: the questions to ask, then what was said. Kept apart from the
// appointment itself (a reminder, which the circle may see): this stays the account's own. Pure.

import { dayKey } from './diabetes';
import { addDays, DEFAULT_DURATION_MIN, hasAt, type Reminder } from './reminders';

export type Question = { id: string; text: string; done?: boolean };
export type Visit = {
  id: string;
  /** The appointment it is for; its date moves on when the next one is planned. */
  reminderId: string;
  /** Copied from the appointment, to still make sense once it has moved or is deleted. */
  title: string;
  who?: string;
  /** ISO; none while the appointment has no date. */
  at?: string;
  ask: Question[];
  /** What was said, what to do next. */
  after?: string;
  /** "Rien à noter": Today stops asking. */
  quiet?: boolean;
};

const MAX_VISITS = 200;
export const MAX_QUESTIONS = 40;
export const MAX_QUESTION = 300;
export const MAX_AFTER = 5000;

const text = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);
const isId = (v: unknown): v is string => typeof v === 'string' && !!v && v.length <= 64;

/** The synced record (settings/visits), or null when it isn't one. */
export function cleanVisits(v: unknown): Visit[] | null {
  const raw = (v as { visits?: unknown } | null | undefined)?.visits;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: Visit[] = [];
  for (const r of raw.slice(-MAX_VISITS) as Partial<Visit>[]) {
    if (!r || !isId(r.id) || !isId(r.reminderId) || seen.has(r.id)) continue;
    seen.add(r.id);
    const at = typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? r.at : undefined;
    const who = text(r.who, 200);
    const after = text(r.after, MAX_AFTER);
    out.push({
      id: r.id,
      reminderId: r.reminderId,
      title: text(r.title, 200) ?? '',
      ...(who ? { who } : {}),
      ...(at ? { at } : {}),
      ask: (Array.isArray(r.ask) ? r.ask : []).slice(0, MAX_QUESTIONS).flatMap((q: Partial<Question> | null) => {
        const t = text(q?.text, MAX_QUESTION);
        return q && isId(q.id) && t ? [{ id: q.id, text: t, ...(q.done === true ? { done: true } : {}) }] : [];
      }),
      ...(after ? { after } : {}),
      ...(r.quiet === true ? { quiet: true } : {}),
    });
  }
  return out;
}

const when = (v: Pick<Visit, 'at'>) => (v.at ? Date.parse(v.at) : Infinity);
/** Newest first; one without a date is still to come, so before the others. */
export const newestVisits = (list: Visit[]) => [...list].sort((a, b) => (when(b) === when(a) ? 0 : when(b) - when(a)));

type Appointment = Pick<Reminder, 'id' | 'kind' | 'title' | 'practitioner' | 'at'>;

/**
 * The visit an appointment stands for now. Moved before it took place, it keeps its questions;
 * planned again after it took place, it is a new visit (`id` is then used for it).
 */
export function visitFor(list: Visit[], r: Appointment, now: number, id: string): Visit {
  const at = hasAt(r) ? r.at : undefined;
  const open = newestVisits(list.filter((v) => v.reminderId === r.id)).find((v) => !v.at || v.at === at || when(v) > now);
  const { at: _, who: __, ...kept } = open ?? { id, reminderId: r.id, ask: [] };
  return { ...kept, title: r.title, ...(r.practitioner ? { who: r.practitioner } : {}), ...(at ? { at } : {}) };
}

/** The visits before this one for the same appointment, newest first. */
export const before = (list: Visit[], v: Visit) => newestVisits(list.filter((x) => x.reminderId === v.reminderId && x.id !== v.id && !!x.at && when(x) < when(v)));

/** Questions left unasked last time and not already on this visit. */
export function leftOver(list: Visit[], v: Visit): Question[] {
  const has = new Set(v.ask.map((q) => q.text));
  return (before(list, v)[0]?.ask ?? []).filter((q) => !q.done && !has.has(q.text));
}

/** What Today shows: an appointment today or tomorrow, else one of the last two days without a note. */
export function visitToday(reminders: Reminder[], list: Visit[], now: number): { state: 'soon' | 'past'; reminder: Reminder; visit: Visit } | null {
  const tomorrow = addDays(now, 1);
  const all = reminders
    .filter((r) => r.kind === 'appointment' && !r.personal && r.enabled && hasAt(r))
    .map((reminder) => {
      const start = Date.parse(reminder.at!);
      return { reminder, start, end: start + (reminder.durationMin || DEFAULT_DURATION_MIN) * 60_000, visit: visitFor(list, reminder, now, '') };
    })
    .sort((a, b) => a.start - b.start);
  const soon = all.find((x) => x.end > now && dayKey(new Date(x.start)) <= tomorrow);
  if (soon) return { state: 'soon', reminder: soon.reminder, visit: soon.visit };
  const past = all.reverse().find((x) => x.end <= now && now - x.end < 2 * 86_400_000 && !x.visit.after && !x.visit.quiet);
  return past ? { state: 'past', reminder: past.reminder, visit: past.visit } : null;
}
