// The pharmacy trip's push: on its day, between 9:00 and 21:00, once. Pure: the push function
// (supabase/functions/push) runs it every minute, in UTC, after moving "now" to the phone's clock.

import type { Entry } from './diabetes';
import type { Item, StockMove } from './predict';
import { dayOf } from './itemTypes';
import { isLastFill, type Rx, tripToday } from './prescriptions';
import { offsetMs, type Push } from './pushPlan';
import { type AlertPrefs, quietAt } from './quiet';

const TEXT = {
  fr: {
    title: 'Passage à la pharmacie',
    one: (name: string, n: number, of: number, when: string) => `${name} : délivrance ${n} sur ${of} possible dès ${when}.`,
    many: (names: string, when?: string) => `À récupérer en un seul passage${when ? `, dès ${when}` : ''} : ${names}.`,
    today: "aujourd'hui",
    day: (d: string, m: string) => `le ${d}/${m}`,
    last: " C'est la dernière : pensez au prochain rendez-vous.",
  },
  en: {
    title: 'Pharmacy trip',
    one: (name: string, n: number, of: number, when: string) => `${name}: pick-up ${n} of ${of} possible from ${when}.`,
    many: (names: string, when?: string) => `To pick up in one trip${when ? `, from ${when}` : ''}: ${names}.`,
    today: 'today',
    day: (d: string, m: string) => `${d}/${m}`,
    last: ' It is the last one: think about your next appointment.',
  },
};

export type RxPushInput = { now: number; tz: string; lang: 'fr' | 'en'; list: Rx[] | null; items: Item[]; entries: Entry[]; moves?: StockMove[]; alerts?: AlertPrefs | null };

export function planRxPushes({ now: utc, tz, lang, list, items, entries, moves = [], alerts }: RxPushInput): Push[] {
  if (!list?.length) return [];
  const now = utc + offsetMs(tz, utc);
  const hour = new Date(now).getHours();
  if (hour < 9 || hour >= 21 || quietAt(alerts, now)?.on) return [];
  // Everything on the phone's clock, the counts as the moves.
  const shift = (at: number) => at + offsetMs(tz, at);
  const local = items.map((i) => ({ ...i, createdAt: i.createdAt === undefined ? i.createdAt : shift(i.createdAt), countedAt: i.countedAt === undefined ? undefined : shift(i.countedAt) }));
  const due = tripToday(list, local, entries, moves.map((m) => ({ ...m, at: shift(m.at) })), now);
  if (!due) return [];
  const tx = TEXT[lang] ?? TEXT.fr;
  const { fills } = due.trip;
  const { rx } = fills[0];
  const [, m, d] = due.trip.day.split('-');
  const when = due.ahead ? tx.day(d, m) : tx.today;
  const body = fills.length === 1 ? tx.one(rx.name, rx.done + 1, rx.fills, when) : tx.many(fills.map((f) => f.rx.name).join(', '), due.ahead ? when : undefined);
  const last = fills.some((f) => isLastFill(f.rx, dayOf(now)));
  return [{ key: due.key, title: tx.title, body: last ? body + tx.last : body, url: '/prescriptions' }];
}
