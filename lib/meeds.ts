// Meeds: the small reward for taking care of oneself (remeed = re + remedy + meed).
// Earned from what really happened, never stored as a running total: each thing
// done has one key, so seeing it twice (sync, reopening) never counts it twice.
// The keys already seen are kept, so a meed is never taken back when its source
// changes (a reminder only remembers its last time, a step can be deleted).
// After a month a day is closed for good: its keys give way to four small numbers, or the
// synced record would outgrow its 64 KB within months.
// Meeds come with remeed design, and the account's own count is the server's (`Account`,
// supabase/migrations/20270107000000_meeds.sql): it only gets numbers per day, never what was done.
// Without the plan nothing is shown, and what was done is still remembered here.
// Pure: no React Native here.

import { dayKey, type Entry } from './diabetes';
import { addDays } from './reminders';
import { isStepDone, type Step } from './goals';
import type { Track } from './care';
import { type Reminder, resolve } from './reminders';
import { COLORS, type Look } from './look';
import { cleanOpened, isOpened, mergeOpened, type Opened, PIECE_COST, PIECE_KINDS, PIECES, spentOn } from './pieces';

/** What one of each brings, and how many count in a day ('r' reminder, 's' step, 'c' check-in, 'd' closed day). */
export const KINDS = {
  r: { each: 1, cap: 5 },
  s: { each: 1, cap: 5 },
  c: { each: 1, cap: 3 },
  d: { each: 3, cap: 1 },
} as const;
export type Kind = keyof typeof KINDS;

export type Color = Look['colors'];
/** The colour sets meeds could open for 30 days, before they came with remeed design: all but the app's own. */
export const UNLOCKABLE: readonly Color[] = COLORS.filter((c) => c !== 'encre');

export type Spend = { at: string; what: Color; cost: number; until: string };
/** How many of each kind a closed day had, within the caps, in the order of KIND_ORDER. */
export type Counts = [number, number, number, number];
const KIND_ORDER: readonly Kind[] = ['r', 's', 'c', 'd'];
/** The synced record settings/meeds. `kept`: key of each thing done → its local day. `folded`: the days up to `until`, closed for good;
 * `done` says, month by month ('YYYY-MM'), on how many of them each reminder was done, for the look back (lib/wrapped.ts). */
export type Meeds = { spent: Spend[]; kept: Record<string, string>; folded?: Folded };
export type Folded = { until: string; /** 'YYYY-MM' → four digits per day of the month (Counts), from the 1st on. */ days: Record<string, string>; done?: Done };
export type Done = Record<string, Record<string, number>>;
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

/** Closes the days up to `until`. */
function closeUntil(m: Meeds, until: string): Meeds {
  const was = m.folded?.until ?? '';
  if (was > until) until = was;
  const old = Object.entries(m.kept).filter(([, day]) => day <= until);
  if (!old.length && was === until) return m;
  const days = closedCounts(m.folded);
  for (const [day, n] of Object.entries(countsOf(Object.fromEntries(old)))) days[day] = higher(days[day], n);
  const done: Done = Object.fromEntries(Object.entries(m.folded?.done ?? {}).map(([month, by]) => [month, { ...by }]));
  for (const [key, day] of old) {
    // One key per reminder and day; a day closed before is in its month's number already.
    if (!key.startsWith('r:') || day <= was) continue;
    const by = (done[day.slice(0, 7)] ??= {});
    const id = key.slice(2, key.lastIndexOf(':'));
    by[id] = (by[id] ?? 0) + 1;
  }
  return { ...m, kept: Object.fromEntries(Object.entries(m.kept).filter(([, day]) => day > until)), folded: { until, days: pack(days), ...(Object.keys(done).length ? { done } : {}) } };
}
/** The closed days, one by one. */
export function closedCounts(f: Folded | undefined): Record<string, Counts> {
  const out: Record<string, Counts> = {};
  for (const [month, digits] of Object.entries(f?.days ?? {})) {
    for (let i = 0; i + 4 <= digits.length; i += 4) {
      const n = [...digits.slice(i, i + 4)].map(Number) as Counts;
      if (n.some((x) => x > 0)) out[`${month}-${String(i / 4 + 1).padStart(2, '0')}`] = n;
    }
  }
  return out;
}
function pack(days: Record<string, Counts>): Folded['days'] {
  const out: Folded['days'] = {};
  for (const day of Object.keys(days).sort()) {
    const month = day.slice(0, 7);
    out[month] = (out[month] ?? '').padEnd((+day.slice(8) - 1) * 4, '0') + days[day].join('');
  }
  return out;
}
/** The higher number of each, so that putting together again changes nothing. */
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
  const days: Folded['days'] = {};
  for (const [month, digits] of Object.entries(f.days)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || typeof digits !== 'string' || !/^(\d{4}){1,31}$/.test(digits)) continue;
    days[month] = [...digits].map((x, i) => Math.min(+x, KINDS[KIND_ORDER[i % 4]].cap)).join('');
  }
  const done: Done = {};
  for (const [month, by] of Object.entries(f.done && typeof f.done === 'object' ? f.done : {})) {
    if (!/^\d{4}-\d{2}$/.test(month) || !by || typeof by !== 'object') continue;
    const good = Object.entries(by).filter(([, n]) => Number.isInteger(n) && n > 0 && n <= 31);
    if (good.length) done[month] = Object.fromEntries(good);
  }
  return { spent, kept, folded: { until: f.until, days, ...(Object.keys(done).length ? { done } : {}) } };
}

/** Two devices' records put together: nothing earned or spent is lost, nothing counts twice. */
export function merge(a: Meeds, b: Meeds): Meeds {
  const until = [a.folded?.until ?? '', b.folded?.until ?? ''].sort()[1];
  // The same days closed on both sides first: only then can their numbers be compared.
  if (until) [a, b] = [closeUntil(a, until), closeUntil(b, until)];
  const spent = new Map([...a.spent, ...b.spent].map((s) => [`${s.at} ${s.what}`, s]));
  const kept = { ...a.kept };
  // The same step seen on two days counts once, on the first.
  for (const [k, day] of Object.entries(b.kept)) if (!kept[k] || day < kept[k]) kept[k] = day;
  const out: Meeds = { spent: [...spent.values()].sort((x, y) => x.at.localeCompare(y.at) || x.what.localeCompare(y.what)), kept };
  if (!until) return out;
  const days = closedCounts(a.folded);
  for (const [day, n] of Object.entries(closedCounts(b.folded))) days[day] = higher(days[day], n);
  const done: Done = { ...a.folded?.done };
  for (const [month, by] of Object.entries(b.folded?.done ?? {})) {
    done[month] = { ...done[month] };
    for (const [id, n] of Object.entries(by)) done[month][id] = Math.max(done[month][id] ?? 0, n);
  }
  return { ...out, folded: { until, days: pack(days), ...(Object.keys(done).length ? { done } : {}) } };
}

/** What the server keeps for the account, as last heard (`meeds_state`). */
export type Account = {
  user: string;
  /** False: what is noted stays on the device, and so does the count of the days. */
  stored: boolean;
  /** Day → four digits (Counts). */
  days: Record<string, string>;
  /** Given, less what colour sets cost before. */
  extra: number;
  opened: Opened[];
};

/** What the server answered or the device had saved; null when it isn't one. */
export function cleanAccount(raw: unknown, user?: string): Account | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Account>;
  const who = user ?? r.user;
  if (typeof who !== 'string' || !who || typeof r.stored !== 'boolean' || !Number.isFinite(r.extra)) return null;
  const days = Object.fromEntries(Object.entries(r.days && typeof r.days === 'object' ? r.days : {}).filter(([day, n]) => isDay(day) && typeof n === 'string' && /^\d{4}$/.test(n)));
  return { user: who, stored: r.stored, days, extra: r.extra!, opened: cleanOpened(r.opened) };
}

const allCounts = (m: Meeds): Record<string, Counts> => {
  const days = closedCounts(m.folded);
  for (const [day, n] of Object.entries(countsOf(m.kept))) days[day] = higher(days[day], n);
  return days;
};

/** How far back a day may still be sent (the server's own limit is the same). */
const SEND_DAYS = 399;
/** The days this device knows more of than the server. */
export function unsent(m: Meeds, a: Account | null, now: number): Record<string, string> {
  const from = addDays(now, -SEND_DAYS);
  const out: Record<string, string> = {};
  for (const [day, n] of Object.entries(allCounts(m))) {
    if (day >= from && n.some((x, i) => x > +(a?.days[day]?.[i] ?? 0))) out[day] = n.join('');
  }
  return out;
}

export type DayEarned = { day: string; total: number } & Record<Kind, number>;

/** What each day brought (within the daily caps), newest first: here and on the account. */
export function byDay(m: Meeds, a: Account | null = null): DayEarned[] {
  const days = allCounts(m);
  for (const [day, n] of Object.entries(a?.days ?? {})) days[day] = higher(days[day], [...n].map(Number) as Counts);
  return Object.entries(days)
    .map(([day, [r, s, c, d]]) => ({ day, r, s, c, d, total: r * KINDS.r.each + s * KINDS.s.each + c * KINDS.c.each + d * KINDS.d.each }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

export const earned = (m: Meeds, a: Account | null = null) => byDay(m, a).reduce((n, d) => n + d.total, 0);
/** The pieces opened, here and on the account. */
export const allOpened = (opened: Opened[], a: Account | null): Opened[] => (a ? mergeOpened(opened, a.opened) : opened);
/** What is left once everything opened is paid for: the account's sum, and what it hasn't been told yet. Never below zero. */
export function balance(m: Meeds, opened: Opened[], a: Account | null = null): number {
  // The account's `extra` holds the colour sets already, unless the days are counted here.
  const looks = a?.stored ? 0 : m.spent.reduce((n, s) => n + s.cost, 0);
  return Math.max(0, earned(m, a) + (a?.extra ?? 0) - looks - spentOn(allOpened(opened, a)));
}

/** Until when this colour set is open, or null. */
export function unlockedUntil(m: Meeds, what: Color, now: number): string | null {
  const until = m.spent.filter((s) => s.what === what && Date.parse(s.until) > now).map((s) => s.until);
  return until.length ? until.sort()[until.length - 1] : null;
}

/** Is there a piece left that these meeds can open? */
export function canSpend(m: Meeds, opened: Opened[], a: Account | null = null): boolean {
  const have = balance(m, opened, a);
  const mine = allOpened(opened, a);
  return PIECE_KINDS.some((k) => have >= PIECE_COST[k] && PIECES[k].some((id) => !isOpened(mine, id)));
}
