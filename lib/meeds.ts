// Meeds: the small reward for taking care of oneself (remeed = re + remedy + meed).
// Earned from what really happened, never stored as a running total: each thing
// done has one key, so seeing it twice (sync, reopening) never counts it twice.
// The keys already seen are kept, so a meed is never taken back when its source
// changes (a reminder only remembers its last time, a step can be deleted).
// After a month a day is closed for good: its keys give way to four small numbers, or the
// synced record would outgrow its 64 KB within months.
// Pure: no React Native here.

import { dayKey, type Entry } from './diabetes';
import { addDays } from './reminders';
import { isStepDone, type Step } from './goals';
import type { Track } from './care';
import { type Reminder, resolve } from './reminders';
import { COLORS, type Look } from './look';

export const COST = 60;
export const UNLOCK_DAYS = 30;

/** What one of each brings, and how many count in a day ('r' reminder, 's' step, 'c' check-in, 'd' closed day). */
export const KINDS = {
  r: { each: 1, cap: 5 },
  s: { each: 1, cap: 5 },
  c: { each: 1, cap: 3 },
  d: { each: 3, cap: 1 },
} as const;
export type Kind = keyof typeof KINDS;

export type Color = Look['colors'];
/** The colour sets meeds can open: all but the app's own. */
export const UNLOCKABLE: readonly Color[] = COLORS.filter((c) => c !== 'encre');

export type Spend = { at: string; what: Color; cost: number; until: string };
/** How many of each kind a closed day had, within the caps, in the order of KIND_ORDER. */
export type Counts = [number, number, number, number];
const KIND_ORDER: readonly Kind[] = ['r', 's', 'c', 'd'];
/** The synced record settings/meeds. `kept`: key of each thing done → its local day. `folded`: the days up to `until`, closed for good. */
export type Meeds = { spent: Spend[]; kept: Record<string, string>; folded?: { until: string; days: Record<string, Counts> } };
/** Days whose keys are kept one by one: long enough for a device that was away to catch up. */
export const KEEP_DAYS = 30;
export const EMPTY_MEEDS: Meeds = { spent: [], kept: {} };

/** One thing done. `at`: when, if known (only used to celebrate what just happened). */
export type Event = { key: string; day: string; at?: number };

export type History = {
  reminders: Reminder[];
  moves: { reason: string; reminderId?: string; at: number }[];
  entries: Entry[];
  steps: Step[];
  tracks: Track[];
  closed: string[];
  /** Whose ticks count on a step; 'me' always does. */
  actor: string;
  now: number;
};

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Everything the stores still remember having been done. */
export function history(h: History): Event[] {
  const out: Event[] = [];
  const add = (kind: Kind, id: string, at: number) => {
    if (!Number.isFinite(at) || at > h.now + 60_000) return;
    const day = dayKey(new Date(at));
    out.push({ key: kind === 'r' ? `r:${id}:${day}` : `${kind}:${id}`, day, at });
  };
  for (const r of h.reminders) {
    if (r.lastDone) add('r', r.id, Date.parse(r.lastDone));
    // A dose or a reading in the log answers its reminder without a tap.
    if (r.enabled && (r.kind === 'basal' || r.kind === 'check')) {
      const now = resolve(r, { now: h.now, entries: h.entries });
      if (now.state === 'done' && !now.skipped) add('r', r.id, h.now);
    }
  }
  for (const m of h.moves) if (m.reason === 'use' && m.reminderId) add('r', m.reminderId, m.at);
  for (const s of h.steps) {
    if (s.doneAt && isStepDone(s) && (!s.doneBy || s.doneBy === 'me' || s.doneBy === h.actor)) add('s', s.id, s.doneAt);
  }
  for (const t of h.tracks) if (t.kind === 'check') add('c', t.id, Date.parse(t.at));
  for (const day of h.closed) if (isDay(day) && day <= dayKey(new Date(h.now))) out.push({ key: `d:${day}`, day });
  return out;
}

/** The record with these events remembered; the same object when there is nothing new. */
export function keep(m: Meeds, events: Event[]): Meeds {
  let kept: Meeds['kept'] | null = null;
  for (const e of events) {
    // A closed day already has its count.
    if (m.folded && e.day <= m.folded.until) continue;
    if ((kept ?? m.kept)[e.key]) continue;
    kept ??= { ...m.kept };
    kept[e.key] = e.day;
  }
  return kept ? { ...m, kept } : m;
}

const countsOf = (kept: Meeds['kept']) => {
  const days: Record<string, Counts> = {};
  for (const [key, day] of Object.entries(kept)) {
    const i = KIND_ORDER.indexOf(key[0] as Kind);
    const n = (days[day] ??= [0, 0, 0, 0]);
    if (n[i] < KINDS[KIND_ORDER[i]].cap) n[i] += 1;
  }
  return days;
};

/** Closes the days up to `until`. A day known twice (two devices) keeps the higher count of each kind, so doing it again changes nothing. */
function closeUntil(m: Meeds, until: string): Meeds {
  const old = Object.entries(m.kept).filter(([, day]) => day <= until);
  if (!old.length && m.folded && m.folded.until >= until) return m;
  const days = { ...m.folded?.days };
  for (const [day, n] of Object.entries(countsOf(Object.fromEntries(old)))) days[day] = higher(days[day], n);
  return { ...m, kept: Object.fromEntries(Object.entries(m.kept).filter(([, day]) => day > until)), folded: { until: m.folded && m.folded.until > until ? m.folded.until : until, days } };
}
const higher = (a: Counts | undefined, b: Counts): Counts => (a ? (a.map((n, i) => Math.max(n, b[i])) as Counts) : b);

/** Closes the days older than KEEP_DAYS; the same object when there is nothing to close. */
export function fold(m: Meeds, now: number): Meeds {
  const until = addDays(now, -KEEP_DAYS - 1);
  return Object.values(m.kept).some((day) => day <= until) ? closeUntil(m, until) : m;
}

/** A valid record from whatever was saved or synced. */
export function cleanMeeds(raw: unknown): Meeds {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Meeds>;
  const spent = (Array.isArray(r.spent) ? r.spent : []).filter(
    (s): s is Spend => !!s && typeof s.at === 'string' && UNLOCKABLE.includes(s.what) && Number.isFinite(s.cost) && s.cost >= 0 && !Number.isNaN(Date.parse(s.until)),
  );
  const kept: Meeds['kept'] = {};
  if (r.kept && typeof r.kept === 'object') {
    for (const [k, day] of Object.entries(r.kept)) if (k[0] in KINDS && k[1] === ':' && isDay(day)) kept[k] = day;
  }
  const f = r.folded as Partial<NonNullable<Meeds['folded']>> | undefined;
  if (!f || !isDay(f.until) || !f.days || typeof f.days !== 'object') return { spent, kept };
  const days: Record<string, Counts> = {};
  for (const [day, n] of Object.entries(f.days)) {
    if (isDay(day) && Array.isArray(n) && n.length === 4 && n.every((x) => Number.isInteger(x) && x >= 0)) days[day] = n.map((x, i) => Math.min(x, KINDS[KIND_ORDER[i]].cap)) as Counts;
  }
  return { spent, kept, folded: { until: f.until, days } };
}

/** Two devices' records put together: nothing earned or spent is lost, nothing counts twice. */
export function merge(a: Meeds, b: Meeds): Meeds {
  const spent = new Map([...a.spent, ...b.spent].map((s) => [`${s.at} ${s.what}`, s]));
  const kept = { ...a.kept };
  // The same step seen on two days counts once, on the first.
  for (const [k, day] of Object.entries(b.kept)) if (!kept[k] || day < kept[k]) kept[k] = day;
  const out: Meeds = { spent: [...spent.values()].sort((x, y) => x.at.localeCompare(y.at) || x.what.localeCompare(y.what)), kept };
  if (!a.folded && !b.folded) return out;
  const days = { ...a.folded?.days };
  for (const [day, n] of Object.entries(b.folded?.days ?? {})) days[day] = higher(days[day], n);
  const until = [a.folded?.until ?? '', b.folded?.until ?? ''].sort()[1];
  // What one device still kept one by one and the other had closed.
  return closeUntil({ ...out, folded: { until, days } }, until);
}

export type DayEarned = { day: string; total: number } & Record<Kind, number>;

/** What each day brought (within the daily caps), newest first. */
export function byDay(m: Meeds): DayEarned[] {
  const days = { ...m.folded?.days };
  for (const [day, n] of Object.entries(countsOf(m.kept))) days[day] = higher(days[day], n);
  return Object.entries(days)
    .map(([day, [r, s, c, d]]) => ({ day, r, s, c, d, total: r * KINDS.r.each + s * KINDS.s.each + c * KINDS.c.each + d * KINDS.d.each }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

export const earned = (m: Meeds) => byDay(m).reduce((n, d) => n + d.total, 0);
/** Never below zero, even if two offline devices spent the same meeds. */
export const balance = (m: Meeds) => Math.max(0, earned(m) - m.spent.reduce((n, s) => n + s.cost, 0));

/** Until when this colour set is open, or null. */
export function unlockedUntil(m: Meeds, what: Color, now: number): string | null {
  const until = m.spent.filter((s) => s.what === what && Date.parse(s.until) > now).map((s) => s.until);
  return until.length ? until.sort()[until.length - 1] : null;
}

/** Opens a colour set for 30 days; null when it is already open or there aren't enough meeds. */
export function unlock(m: Meeds, what: Color, now: number): Meeds | null {
  if (!UNLOCKABLE.includes(what) || unlockedUntil(m, what, now) || balance(m) < COST) return null;
  const until = new Date(now);
  until.setDate(until.getDate() + UNLOCK_DAYS);
  return { ...m, spent: [...m.spent, { at: new Date(now).toISOString(), what, cost: COST, until: until.toISOString() }] };
}
