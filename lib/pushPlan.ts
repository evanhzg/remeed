// Which notifications are due now, for one account. Pure: the push function
// (supabase/functions/push) runs it every 5 minutes on the synced records.
// It must run where the process time zone is UTC: every timestamp is shifted
// to the phone's wall clock first, so the shared reminder logic, which reads
// local hours, sees the phone's local time.

import { unitWord } from './units';
import { named, reminderTag } from './tagName';
import { DEFAULT_SETTINGS, type Entry, formatGlucose, type Settings } from './diabetes';
import type { Item, StockMove } from './predict';
import { dayKey } from './diabetes';
import { isLow } from './medSafety';
import { type Goal, type Step, stepsToRemind } from './goals';
import { typeOf } from './itemTypes';
import { listKindFor } from './lists';
import { usesPump } from './pump';
import { alerting, answered, canAlert, type Occurrence, ringing, scopeOf, waiting } from './insist';
import { type AlertPrefs, quietAt } from './quiet';
import { CHECK_IN, hasAt, isOnce, isRoutine, type Reminder, resolveAll, shiftReminder } from './reminders';
import { lowStock, openDue, rxDue } from './upcoming';

/** What a push is about: a member of the owner's circle gets it only if this is shared with them and chosen. */
export type PushCategory = 'diabetes' | 'reminders' | 'stock' | 'lists';
/**
 * A ring that can be answered from the notification ("Fait", "Plus tard"): the reminder, the ring
 * (wall-clock day and occurrence, real time), and what "Fait" does: done by the reminder-action
 * function ('server'), or an app page to open (logging a dose is done in the app).
 */
export type RingAction = { reminder: string; day: string; occurrence: string; at: number; done: 'server' | string; due: string };
export type Push = { key: string; title: string; body: string; url: string; category?: PushCategory; act?: RingAction };
export type PushInput = {
  now: number;
  tz: string;
  lang: 'fr' | 'en';
  reminders: Reminder[];
  entries: Entry[];
  items: Item[];
  /** Stock moves: what is left is estimated from them, and a restock starts a new low-stock episode. */
  moves?: StockMove[];
  /** Restocks only, read apart where `moves` is capped: they reach further back. */
  restocks?: StockMove[];
  settings?: Partial<Settings>;
  /** The sensor/pump status record (settings/carelink). */
  carelink?: { provider?: string } | null;
  /** Goals and their steps: a step with its reminder on rings on its due day. */
  goals?: Goal[];
  steps?: Step[];
  /** The account's own quiet hours (settings/alerts). What can wait is left out until they end. */
  alerts?: AlertPrefs | null;
};

const HOUR = 3_600_000;
const BASE = '/';
const pad2 = (n: number) => String(n).padStart(2, '0');

/** The buttons of a ring, in the phone's language (Android and desktop Chrome show them; iOS doesn't). */
export const ringButtons = (lang: 'fr' | 'en') => (lang === 'en' ? { done: 'Done', later: 'Later' } : { done: 'Fait', later: 'Plus tard' });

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
  'Insulin pen': "Stylo d’insuline",
  'Pen needles': 'Aiguilles stylo',
  'Test strips': 'Bandelettes',
  Pills: 'Comprimés',
};

const TEXT = {
  fr: {
    basal: (pump: boolean) => (pump ? 'Insuline basale' : 'Insuline lente'),
    basalBody: (time: string) => `Pas encore notée aujourd’hui (${time}).`,
    again: (time: string) => `Toujours pas noté (prévu à ${time}).`,
    late: (name: string) => `${name} : toujours pas noté`,
    lateBody: (title: string, time: string) => `${title}, prévu à ${time}. Un message ou un appel ?`,
    settled: (name: string) => `${name} : c’est fait`,
    settledBody: (title: string, time: string) => `${title}, prévu à ${time} : noté depuis.`,
    check: 'Pensez à mesurer votre glycémie.',
    dated: "Prévu aujourd’hui. Rappel, pas un avis médical.",
    change: (name: string) => `Changer : ${NAMES_FR[name] ?? name}`,
    changeNow: "C’est le moment.",
    changeTomorrow: 'Demain. Préparez-le ce soir.',
    tomorrow: 'Demain',
    in2h: 'Dans 2 h',
    inMin: (n: number) => `Dans ${n} min`,
    apptBody: 'Rappel, pas un avis médical.',
    low: 'Glycémie basse',
    lowBody: (min: number, value: string) => `Il y a ${min} min : ${value}. Recontrôlez maintenant.`,
    name: (name: string) => NAMES_FR[name] ?? name,
    stock: (name: string) => `Bientôt à court : ${name}`,
    stockDays: (name: string, n: number) => `Plus que ~${n} jour${n > 1 ? 's' : ''} de ${name}.`,
    stockQty: (name: string, qty: number, unit: string) => `Stock bas : ${qty} ${unitWord(qty, unit, true)} de ${name}.`,
    stockOut: (name: string) => `Plus de ${name} en stock.`,
    stockAction: "Pensez à l’ordonnance / la pharmacie.",
    rx: (name: string) => `Fin d’ordonnance : ${name}`,
    rxBody: (y: string, m: string, d: string) => `Valable jusqu’au ${d}/${m}/${y}. Pensez à la renouveler. Rappel, pas un avis médical.`,
    open: (name: string) => `À jeter aujourd’hui : ${name}`,
    openBody: (days: number) => `Ouvert depuis ${days} jours. Rappel, pas un avis médical.`,
    step: (goal: string) => `Étape prévue aujourd’hui · ${goal}`,
  },
  en: {
    basal: (_pump: boolean) => 'Basal insulin',
    basalBody: (time: string) => `Not logged yet today (${time}).`,
    again: (time: string) => `Still not marked done (due at ${time}).`,
    late: (name: string) => `${name}: still not marked done`,
    lateBody: (title: string, time: string) => `${title}, due at ${time}. A message or a call?`,
    settled: (name: string) => `${name}: done now`,
    settledBody: (title: string, time: string) => `${title}, due at ${time}: marked done since.`,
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
    name: (name: string) => name,
    stock: (name: string) => `Running low: ${name}`,
    stockDays: (name: string, n: number) => `Only ~${n} day${n > 1 ? 's' : ''} of ${name} left.`,
    stockQty: (name: string, qty: number, unit: string) => `Low stock: ${qty} ${unitWord(qty, unit, false)} of ${name}.`,
    stockOut: (name: string) => `No ${name} left.`,
    stockAction: 'Think about your prescription / the pharmacy.',
    rx: (name: string) => `Prescription ending: ${name}`,
    rxBody: (y: string, m: string, d: string) => `Valid until ${d}/${m}/${y}. Think about renewing it. Reminder, not medical advice.`,
    open: (name: string) => `Discard today: ${name}`,
    openBody: (days: number) => `Opened ${days} days ago. Reminder, not medical advice.`,
    step: (goal: string) => `Step due today · ${goal}`,
  },
};

/** Timestamps moved to the wall clock of `tz`, where the shared reminder logic reads its hours. */
const wallClock = (tz: string) => {
  const shift = (t: number) => t + offsetMs(tz, t);
  const shiftIso = (iso?: string) => (iso ? new Date(shift(Date.parse(iso))).toISOString() : iso);
  const reminder = (r: Reminder): Reminder => shiftReminder(r, shiftIso);
  return { shift, shiftIso, reminder };
};

type AlertInput = Pick<PushInput, 'now' | 'tz' | 'reminders' | 'entries' | 'carelink'> & { items?: PushInput['items'] };
export type Alert = { to: string[]; scope: PushCategory; reminder: Reminder; key: string; time: string };
const alertOf = (raw: Reminder, r: Reminder, o: Occurrence, items: PushInput['items'] = []): Alert => {
  const d = new Date(o.at);
  // Whom it is for travels with it: a relative is told "Doliprane · Mamie".
  const tag = reminderTag(raw, items);
  return { to: [...new Set(r.alert)], scope: scopeOf(r), reminder: tag ? { ...raw, for: tag } : raw, key: `undone:${r.id}:${o.day}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
};

/**
 * Who to tell that a reminder stays undone, and of which one: the relatives chosen on it, once the
 * follow-ups went unanswered. Once per ring. The push function checks that each is still in the
 * circle and that this is shared with them (`scope`).
 */
export function planAlerts(input: AlertInput): Alert[] {
  const { shift, shiftIso, reminder } = wallClock(input.tz);
  const now = shift(input.now);
  const entries = input.entries.map((e) => ({ ...e, at: shiftIso(e.at)! }));
  const out: Alert[] = [];
  for (const raw of input.reminders) {
    const r = reminder(raw);
    const o = waiting(r, now, entries);
    if (o && alerting(r, o, now)) out.push(alertOf(raw, r, o, input.items));
  }
  return out;
}

/** The same rings, marked done since. For those who were told only: the push function checks `key` against what it sent. */
export function planSettled(input: AlertInput): Alert[] {
  const { shift, shiftIso, reminder } = wallClock(input.tz);
  const now = shift(input.now);
  const entries = input.entries.map((e) => ({ ...e, at: shiftIso(e.at)! }));
  const out: Alert[] = [];
  for (const raw of input.reminders) {
    if (!raw.insist || !raw.alert?.length || !canAlert(raw)) continue;
    const r = reminder(raw);
    const o = answered(r, now, entries);
    if (o) out.push(alertOf(raw, r, o, input.items));
  }
  return out;
}

/** The alert as a relative reads it. */
export function alertPush(a: Alert, owner: { id: string; name: string }, lang: 'fr' | 'en', pump: boolean): Push {
  const tx = TEXT[lang] ?? TEXT.fr;
  const title = named(a.reminder.kind === 'basal' ? tx.basal(pump) : a.reminder.title, a.reminder.for);
  return { key: `circle:${owner.id}:${a.key}`, title: tx.late(owner.name), body: tx.lateBody(title, a.time), url: `${BASE}circle/${owner.id}` };
}

/** "It's done", for a relative who got `alertPush`. */
export function settledPush(a: Alert, owner: { id: string; name: string }, lang: 'fr' | 'en', pump: boolean): Push {
  const tx = TEXT[lang] ?? TEXT.fr;
  const title = named(a.reminder.kind === 'basal' ? tx.basal(pump) : a.reminder.title, a.reminder.for);
  return { key: `circle:${owner.id}:settled:${a.key.slice('undone:'.length)}`, title: tx.settled(owner.name), body: tx.settledBody(title, a.time), url: `${BASE}circle/${owner.id}` };
}

export function planPushes(input: PushInput): Push[] {
  const { tz } = input;
  const tx = TEXT[input.lang] ?? TEXT.fr;
  const { shift, shiftIso, reminder } = wallClock(tz);
  const now = shift(input.now);

  const entries = input.entries.map((e) => ({ ...e, at: shiftIso(e.at)! }));
  const items = input.items.map((i) => ({
    ...i,
    lastChangedAt: i.lastChangedAt === undefined ? undefined : shift(i.lastChangedAt),
    expiresAt: i.expiresAt === undefined ? undefined : shift(i.expiresAt),
    createdAt: i.createdAt === undefined ? i.createdAt : shift(i.createdAt),
    countedAt: i.countedAt === undefined ? undefined : shift(i.countedAt),
  }));
  const moves = (input.moves ?? []).map((m) => ({ ...m, at: shift(m.at) }));
  const reminders = input.reminders
    .filter((r) => r.kind !== 'change' || items.some((i) => i.id === r.itemId))
    .map(reminder);
  const rawAt = new Map(input.reminders.map((r) => [r.id, r.at ?? '']));

  const out: Push[] = [];
  const hour = new Date(now).getHours();
  const calm = !!quietAt(input.alerts, now)?.on;

  for (const r of resolveAll(reminders, { now, items, entries })) {
    if (r.dueAt === null) continue;
    if (isRoutine(r) || isOnce(r)) {
      // Rings once its time has passed and it isn't done (a late cron run still sends within 3 h),
      // then again if it insists or was put off.
      const o = waiting(r, now, entries);
      const ring = o && ringing(r, o, now);
      if (!ring) continue;
      const { key, again } = ring;
      const time = r.time ?? `${String(new Date(o.at).getHours()).padStart(2, '0')}:${String(new Date(o.at).getMinutes()).padStart(2, '0')}`;
      // Everyone's reminders ring here: whom one is for is said after its title.
      const title = named(r.kind === 'basal' ? tx.basal(usesPump(input)) : r.title, reminderTag(r, items));
      // The question "done, or later?" comes with the reminders that insist.
      const due = `${BASE}?due=${encodeURIComponent(r.id)}&day=${o.day}`;
      const ask = (url: string) => (r.insist || again ? due : url);
      // "Fait" and "Plus tard" from the notification. Not the check-in: it is answered by writing it.
      const w = new Date(o.at);
      const act: RingAction | undefined =
        r.preset === CHECK_IN
          ? undefined
          : {
              reminder: r.id,
              day: o.day,
              occurrence: `${o.day} ${pad2(w.getHours())}:${pad2(w.getMinutes())}`,
              at: input.now - (now - o.at),
              done: r.kind === 'basal' ? `${BASE}log?insulin=basal` : r.kind === 'check' ? `${BASE}log` : 'server',
              due,
            };
      const withAct = (p: Push): Push => (act ? { ...p, act } : p);
      // Asking again is between the app and the person: no category, so the circle never gets it.
      if (again) out.push(withAct({ key, title, body: tx.again(time), url: r.preset === CHECK_IN ? `${BASE}check` : ask('') }));
      else if (r.kind === 'basal') out.push(withAct({ key, title, body: tx.basalBody(time), url: ask(`${BASE}log?insulin=basal`), category: 'diabetes' }));
      else if (r.kind === 'check') out.push(withAct({ key, title, body: tx.check, url: ask(`${BASE}log`), category: 'diabetes' }));
      // The check-in is the person's own affair: no category either.
      else if (r.preset === CHECK_IN) out.push({ key, title, body: time, url: `${BASE}check` });
      else out.push(withAct({ key, title, body: time, url: ask(BASE), category: 'reminders' }));
    } else if (r.kind === 'change') {
      const title = named(tx.change(r.title), reminderTag(r, items));
      if (r.state === 'overdue' && now - r.dueAt <= 12 * HOUR && !calm) out.push({ key: `${r.id}:${r.dueAt}`, title, body: tx.changeNow, url: `${BASE}stock`, category: 'reminders' });
      else if (r.state === 'soon' && hour >= 20) out.push({ key: `${r.id}:eve:${r.dueAt}`, title, body: tx.changeTomorrow, url: `${BASE}stock`, category: 'reminders' });
    } else if (hasAt(r)) {
      // A timed appointment: the evening before (from 18:00), then 2 h ahead. Once each.
      const d = new Date(r.dueAt);
      const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const who = named(r.practitioner ? `${r.title} — ${r.practitioner}` : r.title, r.for);
      const body = r.place || tx.apptBody;
      const url = `${BASE}plan`;
      const left = Date.parse(rawAt.get(r.id) ?? '') - input.now; // real time left, DST-proof
      if (r.state === 'soon' && hour >= 18) out.push({ key: `${r.id}:eve:${rawAt.get(r.id)}`, title: `${tx.tomorrow} ${clock} · ${who}`, body, url, category: 'reminders' });
      else if (left > 0 && left <= 2 * HOUR) {
        const lead = left >= 105 * 60_000 ? tx.in2h : tx.inMin(Math.max(1, Math.round(left / 60_000)));
        out.push({ key: `${r.id}:2h:${rawAt.get(r.id)}`, title: `${lead} · ${who}`, body, url, category: 'reminders' });
      }
    } else if (r.state === 'today' && hour >= 9 && !calm) {
      // Dated reminders (follow-ups, custom dates): once, in the morning of the day.
      out.push({ key: `${r.id}:${r.nextDue}`, title: named(r.title, reminderTag(r, items)), body: tx.dated, url: `${BASE}plan`, category: 'reminders' });
    }
  }

  // Stock, prescriptions and open insulin: daytime only, one push per episode.
  if (hour >= 9 && hour < 21 && !calm) {
    for (const raw of input.items) {
      const item = { ...raw, createdAt: raw.createdAt === undefined ? raw.createdAt : shift(raw.createdAt), countedAt: raw.countedAt === undefined ? undefined : shift(raw.countedAt), details: raw.details?.openedAt ? { ...raw.details, openedAt: shift(raw.details.openedAt) } : raw.details };
      const name = tx.name(item.name);
      // Whom it is for, after the title only.
      const titled = (t: string) => named(t, item.for);
      const url = `${BASE}item/${item.id}`;

      const low = lowStock(item, entries, moves, now);
      if (low) {
        // A new episode once bought or counted again.
        const again = [...(input.restocks ?? input.moves ?? []).filter((m) => m.reason === 'restock'), ...(input.moves ?? []).filter((m) => m.reason === 'correct')];
        const since = Math.max(0, raw.countedAt ?? 0, ...again.filter((m) => m.itemId === item.id).map((m) => m.at));
        const n = low.daysLeft === null ? 0 : Math.floor(low.daysLeft);
        const left = low.qty <= 0 ? tx.stockOut(name) : n >= 1 ? tx.stockDays(name, n) : tx.stockQty(name, low.qty, item.unit);
        out.push({ key: `${item.id}:low:${since}`, title: titled(tx.stock(name)), body: `${left} ${tx.stockAction}`, url: listKindFor(typeOf(item), item.name) === 'pharmacy' ? `${BASE}lists/pharmacy` : url, category: 'stock' });
      }

      // An already-ended prescription is not announced: the window is what matters.
      const rx = rxDue(item, now);
      if (rx?.level === 'soon') {
        const [y, m, d] = rx.rxEnd.split('-');
        out.push({ key: `${item.id}:rx:${rx.rxEnd}`, title: titled(tx.rx(name)), body: tx.rxBody(y, m, d), url, category: 'stock' });
      }

      const open = openDue(item, now);
      if (open?.daysLeft === 0) out.push({ key: `${item.id}:open:${raw.details!.openedAt}`, title: titled(tx.open(name)), body: tx.openBody(open.openDays), url, category: 'stock' });
    }
  }

  // Goal steps due today with their reminder on: once, between 9:00 and 21:00
  // (never at night). Private to the account: no category, so the circle
  // never gets them.
  if (hour >= 9 && hour < 21 && !calm && input.steps?.length) {
    const today = dayKey(new Date(now));
    const goals = input.goals ?? [];
    for (const st of stepsToRemind(goals, input.steps, today)) {
      const goal = goals.find((g) => g.id === st.goalId)!;
      out.push({ key: `step:${st.id}:${st.due}`, title: st.title, body: tx.step(goal.title), url: `${BASE}goals/${goal.id}` });
    }
  }

  // A low reading with no newer one after 15 minutes: recheck (until an hour later).
  const settings = { ...DEFAULT_SETTINGS, ...input.settings };
  const glucose = input.entries
    .filter((e) => e.kind === 'glucose')
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (glucose) {
    const age = input.now - Date.parse(glucose.at);
    if (isLow(glucose.value, settings) && age >= 15 * 60_000 && age <= HOUR) {
      const value = `${formatGlucose(glucose.value, settings.unit)} ${settings.unit}`;
      out.push({ key: `recheck:${glucose.id}`, title: tx.low, body: tx.lowBody(Math.round(age / 60_000), value), url: `${BASE}log`, category: 'diabetes' });
    }
  }
  return out;
}
