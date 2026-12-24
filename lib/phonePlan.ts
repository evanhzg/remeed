// What the iPhone or Android app will ring by itself, with nothing but the phone. Pure and unit-tested.
// The words, the times and the rules are those of the push function: this asks the same planners
// (pushPlan.ts, dayPush.ts, rxPush.ts) what they would send at each coming moment that matters.
// lib/push.native.ts hands the result to the phone, again after each change and each opening.

import { DEFAULT_DAY_PUSH, planDayPushes, WEEK_HOUR } from './dayPush';
import type { DayPush } from './dayPush';
import type { Days } from './days';
import { dayKey, type Entry } from './diabetes';
import { FOLLOW_UPS, laterUntil } from './insist';
import type { Rx } from './prescriptions';
import { usesPump } from './pump';
import { planPushes, type Push, type PushInput } from './pushPlan';
import { changeDue, hasAt, isOnce, isRoutine, nextRoutine, parseTime, type Reminder, startOfDay } from './reminders';
import { planRxPushes } from './rxPush';

/** An iPhone keeps the 64 soonest notifications of an app and drops the others without a word. */
export const MAX_RINGS = 60;
/** What repeats is laid out this many days ahead; opening the app moves it on. */
export const DAYS_AHEAD = 14;
const MIN = 60_000;
const DAY = 86_400_000;

/** `firm`: can't be missed (the reminder insists), so the phone may not put it off to save battery. */
export type Ring = { key: string; at: number; title: string; body: string; url: string; firm: boolean };
export type PhoneInput = Omit<PushInput, 'tz'> & { days: Days | null; dayPush: DayPush | null; prescriptions: Rx[] | null };

const LAST = {
  fr: 'Ouvrez remeed : les rappels suivants ne sonneront qu’après.',
  en: 'Open remeed: the next reminders only ring once you have.',
};

/** That day at this time, by the phone's clock (right on the days the clocks change). */
function clock(day: number, [h, m]: readonly [number, number], add = 0): number {
  const d = new Date(day);
  d.setDate(d.getDate() + add);
  return d.setHours(h, m, 0, 0);
}

/** What the planners read of the log: two days, and the insulin of the last two weeks (stock counts on it). As the server loads it. */
const recent = (entries: Entry[], now: number) => entries.filter((e) => Date.parse(e.at) >= now - (e.kind === 'insulin' ? 15 : 2) * DAY);

/** `rung`: the keys this phone already rang. Each rings once, as with the server's log. */
export function planPhone(input: PhoneInput, rung: ReadonlySet<string>): Ring[] {
  const { now, lang, reminders, alerts } = input;
  // The planners move times to a zone's clock; the phone's own functions already read the phone's.
  const tz = 'UTC';
  const today = startOfDay(now);
  const quietEnd = parseTime(alerts?.quiet?.to);
  const found = new Map<string, Ring & { again: boolean; repeats: boolean }>();
  const take = (at: number, pushes: Push[], r?: Reminder) => {
    for (const { key, title, body, url } of pushes) {
      if (rung.has(key) || found.has(key)) continue;
      const again = !!r && (isRoutine(r) || isOnce(r)) && /:\d{1,2}$/.test(key);
      found.set(key, { key, at, title, body, url, firm: !!r?.insist, again, repeats: !r || isRoutine(r) });
    }
  };

  // Each reminder alone, at its own moments. The pump is read once: it only changes the name of the basal one.
  const entries = recent(input.entries, now);
  const doses = entries.filter((e) => e.kind === 'insulin');
  const readings = entries.filter((e) => e.kind === 'glucose');
  const settings = { ...input.settings, therapy: usesPump(input) ? ('pump' as const) : ('pens' as const) };
  for (const r of reminders) {
    if (!r.enabled) continue;
    const item = r.kind === 'change' ? input.items.find((i) => i.id === r.itemId) : undefined;
    const at = new Set<number>();
    // Until noon the day after at the latest: past that, the ring is dropped anyway.
    const quiet = (t: number) => quietEnd && [0, 1].forEach((n) => at.add(clock(t, quietEnd, n)));
    const rings = (t: number) => {
      const from = Math.max(t, laterUntil(r, dayKey(new Date(t))) ?? 0);
      for (const start of new Set([t, from])) [0, ...(r.insist ? FOLLOW_UPS : [])].forEach((m) => at.add(start + m * MIN));
    };
    if (isRoutine(r)) {
      // From yesterday: a ring of 23:30 has its follow-ups after midnight. Always the next one, even far away.
      const end = clock(today, [0, 0], DAYS_AHEAD);
      for (let t = nextRoutine(r, clock(today, [0, 0], -1)), some = false; t !== null && (t < end || !some); t = nextRoutine(r, clock(t, [0, 0], 1))) {
        rings(t);
        some ||= t > now;
      }
    } else if (isOnce(r)) rings(Date.parse(r.at!));
    else if (hasAt(r)) {
      const t = Date.parse(r.at!);
      at.add(clock(t, [18, 0], -1)).add(t - 120 * MIN);
    } else if (r.kind === 'change') {
      const due = changeDue(item);
      if (due === null) continue;
      at.add(due).add(clock(due, [20, 0], -1));
      quiet(due);
    } else if (r.nextDue) {
      const day = startOfDay(r.nextDue);
      at.add(clock(day, [9, 0]));
      if (quietEnd) at.add(clock(day, quietEnd));
    }
    for (const t of [...at].filter((x) => x > now).sort((a, b) => a - b)) {
      const due = planPushes({ now: t, tz, lang, reminders: [r], entries: r.kind === 'basal' ? doses : r.kind === 'check' ? readings : [], items: item ? [item] : [], settings, alerts });
      take(t, due.filter((p) => p.key.startsWith(`${r.id}:`)), r);
    }
  }

  // A low reading to check again.
  const glucose = readings.reduce((last, e) => Math.max(last, Date.parse(e.at)), 0);
  const recheck = glucose + 15 * MIN;
  if (recheck > now) take(recheck, planPushes({ ...input, now: recheck, tz, reminders: [], items: [], steps: [], entries, settings }).filter((p) => p.key.startsWith('recheck:')));

  // Stock, prescriptions and goals come when the day starts, or when the quiet hours end; the day's own two in the evening.
  const evening = parseTime((input.dayPush ?? DEFAULT_DAY_PUSH).time);
  for (let n = 0; n < DAYS_AHEAD; n++) {
    const day = clock(today, [0, 0], n);
    const next = (...times: (readonly [number, number] | null)[]) => [...new Set(times.flatMap((x) => (x ? [clock(day, x)] : [])))].filter((x) => x > now).sort((a, b) => a - b);
    for (const t of next([9, 0], quietEnd)) {
      take(t, planPushes({ ...input, now: t, tz, reminders: [], entries: doses, settings }));
      take(t, planRxPushes({ now: t, tz, lang, list: input.prescriptions, items: input.items, entries: doses, alerts }));
    }
    for (const t of next(evening, [WEEK_HOUR, 0], quietEnd)) take(t, planDayPushes({ now: t, tz, lang, prefs: input.dayPush, days: input.days, reminders, entries, alerts }));
  }

  let list = [...found.values()].sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1));
  // Too many: those that ring again go first, except for the next two days.
  if (list.length > MAX_RINGS) list = list.filter((x) => !x.again || x.at < now + 2 * DAY);
  const cut = list.length > MAX_RINGS;
  const kept = list.slice(0, MAX_RINGS);
  // The last one before silence says so. Nothing to say when all that was to ring is there.
  const last = cut ? kept.length - 1 : kept.findLastIndex((x) => x.repeats && reminders.some((r) => isRoutine(r) && x.key.startsWith(`${r.id}:`)));
  return kept.map(({ again: _again, repeats: _repeats, ...x }, i) => (i === last ? { ...x, body: LAST[lang] ?? LAST.fr } : x));
}
