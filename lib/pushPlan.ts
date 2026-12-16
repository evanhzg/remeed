// Which notifications are due now, for one account. Pure: the push function
// (supabase/functions/push) runs it every 5 minutes on the synced records.
// It must run where the process time zone is UTC: every timestamp is shifted
// to the phone's wall clock first, so the shared reminder logic, which reads
// local hours, sees the phone's local time.

import { classify, DEFAULT_SETTINGS, type Entry, formatGlucose, type Settings } from './diabetes';
import type { Item } from './predict';
import { dayKey } from './diabetes';
import { hasAt, isRoutine, type Reminder, resolveAll } from './reminders';

export type Push = { key: string; title: string; body: string; url: string };
export type PushInput = {
  now: number;
  tz: string;
  lang: 'fr' | 'en';
  reminders: Reminder[];
  entries: Entry[];
  items: Item[];
  settings?: Partial<Settings>;
};

const HOUR = 3_600_000;
const BASE = '/remeed/';

/** How far the wall clock in `tz` is ahead of UTC at `at` (ms). */
export function offsetMs(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return wall - Math.floor(at / 1000) * 1000;
}

const NAMES_FR: Record<string, string> = {
  'CGM sensor': 'Capteur CGM',
  'Pump site': 'Cathéter pompe',
  'Insulin pen': "Stylo d'insuline",
  'Pen needles': 'Aiguilles stylo',
  'Test strips': 'Bandelettes',
  Pills: 'Comprimés',
};

const TEXT = {
  fr: {
    basal: 'Insuline lente',
    basalBody: (time: string) => `Pas encore notée aujourd'hui (${time}).`,
    check: 'Pensez à mesurer votre glycémie.',
    dated: "Prévu aujourd'hui. Rappel, pas un avis médical.",
    change: (name: string) => `Changer : ${NAMES_FR[name] ?? name}`,
    changeNow: "C'est le moment.",
    changeTomorrow: 'Demain. Préparez-le ce soir.',
    tomorrow: 'Demain',
    in2h: 'Dans 2 h',
    inMin: (n: number) => `Dans ${n} min`,
    apptBody: 'Rappel, pas un avis médical.',
    low: 'Glycémie basse',
    lowBody: (min: number, value: string) => `Il y a ${min} min : ${value}. Recontrôlez maintenant.`,
  },
  en: {
    basal: 'Basal insulin',
    basalBody: (time: string) => `Not logged yet today (${time}).`,
    check: 'Time to check your glucose.',
    dated: 'Due today. Reminder, not medical advice.',
    change: (name: string) => `Change: ${name}`,
    changeNow: "It's time.",
    changeTomorrow: 'Tomorrow. Get it ready tonight.',
    tomorrow: 'Tomorrow',
    in2h: 'In 2 h',
    inMin: (n: number) => `In ${n} min`,
    apptBody: 'Reminder, not medical advice.',
    low: 'Low glucose',
    lowBody: (min: number, value: string) => `${min} min ago: ${value}. Check again now.`,
  },
};

export function planPushes(input: PushInput): Push[] {
  const { tz } = input;
  const tx = TEXT[input.lang] ?? TEXT.fr;
  const shift = (t: number) => t + offsetMs(tz, t);
  const shiftIso = (iso?: string) => (iso ? new Date(shift(Date.parse(iso))).toISOString() : iso);
  const now = shift(input.now);

  const entries = input.entries.map((e) => ({ ...e, at: shiftIso(e.at)! }));
  const items = input.items.map((i) => ({
    ...i,
    lastChangedAt: i.lastChangedAt === undefined ? undefined : shift(i.lastChangedAt),
    expiresAt: i.expiresAt === undefined ? undefined : shift(i.expiresAt),
  }));
  const reminders = input.reminders
    .filter((r) => r.kind !== 'change' || items.some((i) => i.id === r.itemId))
    .map((r) => ({ ...r, lastDone: shiftIso(r.lastDone), at: shiftIso(r.at) }));
  const rawAt = new Map(input.reminders.map((r) => [r.id, r.at ?? '']));

  const out: Push[] = [];
  const hour = new Date(now).getHours();

  for (const r of resolveAll(reminders, { now, items, entries })) {
    if (r.dueAt === null) continue;
    if (isRoutine(r)) {
      // Rings once its time has passed and it isn't done; a late cron run still sends within 3 h.
      if (r.state !== 'overdue' || now - r.dueAt > 3 * HOUR) continue;
      const key = `${r.id}:${dayKey(new Date(r.dueAt))}`;
      if (r.kind === 'basal') out.push({ key, title: tx.basal, body: tx.basalBody(r.time!), url: `${BASE}log?insulin=basal` });
      else out.push({ key, title: r.title, body: r.kind === 'check' ? tx.check : r.time!, url: `${BASE}log` });
    } else if (r.kind === 'change') {
      const title = tx.change(r.title);
      if (r.state === 'overdue' && now - r.dueAt <= 12 * HOUR) out.push({ key: `${r.id}:${r.dueAt}`, title, body: tx.changeNow, url: `${BASE}stock` });
      else if (r.state === 'soon' && hour >= 20) out.push({ key: `${r.id}:eve:${r.dueAt}`, title, body: tx.changeTomorrow, url: `${BASE}stock` });
    } else if (hasAt(r)) {
      // A timed appointment: the evening before (from 18:00), then 2 h ahead. Once each.
      const d = new Date(r.dueAt);
      const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const who = r.practitioner ? `${r.title} — ${r.practitioner}` : r.title;
      const body = r.place || tx.apptBody;
      const url = `${BASE}plan`;
      const left = Date.parse(rawAt.get(r.id) ?? '') - input.now; // real time left, DST-proof
      if (r.state === 'soon' && hour >= 18) out.push({ key: `${r.id}:eve:${rawAt.get(r.id)}`, title: `${tx.tomorrow} ${clock} · ${who}`, body, url });
      else if (left > 0 && left <= 2 * HOUR) {
        const lead = left >= 105 * 60_000 ? tx.in2h : tx.inMin(Math.max(1, Math.round(left / 60_000)));
        out.push({ key: `${r.id}:2h:${rawAt.get(r.id)}`, title: `${lead} · ${who}`, body, url });
      }
    } else if (r.state === 'today' && hour >= 9) {
      // Dated reminders (follow-ups, custom dates): once, in the morning of the day.
      out.push({ key: `${r.id}:${r.nextDue}`, title: r.title, body: tx.dated, url: `${BASE}plan` });
    }
  }

  // A low reading with no newer one after 15 minutes: recheck (until an hour later).
  const settings = { ...DEFAULT_SETTINGS, ...input.settings };
  const glucose = input.entries
    .filter((e) => e.kind === 'glucose')
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (glucose) {
    const age = input.now - Date.parse(glucose.at);
    const range = classify(glucose.value, settings);
    if ((range === 'low' || range === 'veryLow') && age >= 15 * 60_000 && age <= HOUR) {
      const value = `${formatGlucose(glucose.value, settings.unit)} ${settings.unit}`;
      out.push({ key: `recheck:${glucose.id}`, title: tx.low, body: tx.lowBody(Math.round(age / 60_000), value), url: `${BASE}log` });
    }
  }
  return out;
}
